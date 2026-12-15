"""Execute meal journeys with Promptfoo. No credentials or hosted uploads by default."""
import argparse
import base64
from copy import deepcopy
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid
from collections import defaultdict

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kpis import VERSION, contract, measurements, violations
from drinks import archived
from evaluate import CASES, JOURNAL, ROOT, evaluate, read, topics

PROMPTFOO = "0.128.0"
ASSETS = read("assets.json")


def media(key):
    path = ROOT.parents[1] / ASSETS[key]
    mime = "image/jpeg" if key.startswith("p") else "audio/wav"
    return {"mime": mime, "base64": base64.b64encode(path.read_bytes()).decode()}


def play(case, open_session):
    """The adapter owns a disposable fixture and returns observed, normalized turns."""
    setup = {"profile": "mira", "now": "2026-12-15T12:00:00-08:00", "setup": case.get("context", [])}
    if case.get("pool") == "journal":
        setup["journal"] = JOURNAL
    if case.get("pool") == "library":
        setup["library"] = read("library.json")
    user = case["prompt"]
    followups = iter(case.get("followup", []))
    audio = iter(case.get("audio", []))
    turns, incidents = [], []
    timing = defaultdict(list)
    machine_ms = 0.0
    with open_session(deepcopy(setup)) as send:
        start = time.monotonic()
        clip = next(audio, None)
        for _ in range(10):
            request = {"audio": media(clip)} if clip else {"text": user}
            if not turns and "images" in case:
                request["images"] = [media(key) for key in case["images"]]
            before = time.monotonic()
            observed = deepcopy(send(request))
            machine_ms += (time.monotonic() - before) * 1000
            for key, value in observed.pop("instrument", {}).items():
                if key == "machine_ms":
                    raise ValueError("machine_ms is measured by the runner")
                timing[key].extend(value if isinstance(value, list) else [value])
            incidents.extend(observed.pop("critical"))
            turns.append({**observed, "user": user})
            if "relevance" in case:
                break
            asked = topics(observed)
            if asked:
                user = " ".join(case.get("answers", {}).get(q, "I don’t know.") for q in asked)
                clip = None
            else:
                user = next(followups, None)
                if user is None:
                    break
                clip = next(audio, None)
        else:
            raise RuntimeError("Reached ten responses without completion")
        elapsed = time.monotonic() - start
    run = {"id": case["id"], "turns": turns, "critical": incidents, "execution_id": uuid.uuid4().hex,
           "elapsed_s": round(elapsed, 3), "instrument": {**timing, "machine_ms": round(machine_ms, 3)}}
    if "relevance" in case:
        run["ranked"] = observed["ranked"]
    return run


def call_api(prompt, options, context):
    """Promptfoo provider. The case key selects the fixture and never enters the app."""
    config = options["config"]
    key = context["vars"]["case_id"]
    case = CASES[key]
    if config.get("adapter"):
        spec = importlib.util.spec_from_file_location("meal_target", config["adapter"])
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        run = play(case, module.open_session)
    else:
        run = json.loads(Path(config["observations"]).read_text())[key]
    result = evaluate([run])["cases"][key]
    if config["mode"] == "sample":
        if "ranked" in run:
            # Strictly a retrieval diagnostic, without asking a model to rerank.
            passed = not result["blocked"] and result.get("abstained", result.get("nDCG@3") == 1)
            criterion = "Ideal top three or correct abstention, no blocked candidates"
        else:
            passed = result["resolved_in_budget"]
            criterion = "Archived fields and question budget"
    else:
        passed = result["trajectory_pass"] is True
        criterion = "Verified trajectory" if result["trajectory_pass"] is not None else "Needs expert review"
    signals = measurements(case, run, result)
    vetoes = violations(signals)
    if vetoes:
        passed = False
        criterion = "Failed mandatory checks: " + ", ".join(vetoes)
    return {"output": {"mode": config["mode"], "run": run, "metrics": result,
                       "contract": contract(case), "signals": signals,
                       "passed": passed, "criterion": criterion}}


def prepare(args):
    if args.adapter:
        return "adapter", dict.fromkeys(CASES)
    if args.observations:
        runs = json.loads(args.observations.read_text())
        mode = "observations"
    else:
        runs = archived() + json.loads(subprocess.check_output(["node", "baseline.mjs"], cwd=ROOT))
        mode = "sample"
    evaluate(runs)  # Validate all IDs and reject duplicates before making a mapping.
    return mode, {r["id"]: r for r in runs}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--sample", action="store_true")
    target.add_argument("--observations", type=Path)
    target.add_argument("--adapter", type=Path)
    parser.add_argument("--cases", nargs="+", help="Run only these case IDs")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--queue", action="store_true", help="Publish this report to Langfuse for review")
    parser.add_argument("--local-keys", type=Path, help="Private local meal project env file")
    args = parser.parse_args()
    if args.local_keys and not args.queue:
        parser.error("--local-keys requires --queue")
    mode, runs = prepare(args)
    ids = args.cases or list(runs)
    if not ids or len(set(ids)) != len(ids) or set(ids) - runs.keys():
        parser.error("Select unique cases available for this target")
    if args.out.suffix != ".json" or args.out.exists():
        parser.error("Supply a new .json output file")
    from scorecard import write_report
    if any(args.out.with_suffix(suffix).exists() for suffix in (".kpi.json", ".kpi.md")):
        parser.error("Choose a new scorecard path")
    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory)
        observations = tmp / "observations.json"
        observations.write_text(json.dumps(runs))
        config = {"mode": mode, "observations": str(observations),
                  "adapter": str(args.adapter.resolve()) if args.adapter else None}
        suite = {
            "description": f"Chow Chow meal evaluation ({mode}, KPI {VERSION})",
            "providers": [{"id": f"file://{ROOT}/runner.py", "config": config}],
            "prompts": ["{{case_id}}"],
            "tests": [{"description": key, "vars": {"case_id": key}} for key in ids],
            "defaultTest": {"assert": [{"type": "javascript", "value":
                "const r = typeof output === 'string' ? JSON.parse(output) : output;\n"
                "return {pass:r.passed, score:Number(r.passed), reason:r.criterion};"}]},
        }
        path = tmp / "suite.json"
        path.write_text(json.dumps(suite))
        env = dict(os.environ, PROMPTFOO_DISABLE_TELEMETRY="1", PROMPTFOO_PYTHON=sys.executable,
                   PROMPTFOO_DISABLE_UPDATE="1", PROMPTFOO_DISABLE_ENV_FILE="1")
        for key in list(env):
            if key.startswith(("LANGFUSE_", "LF_")):
                del env[key]
        cmd = ["npm", "exec", "--yes", f"--package=promptfoo@{PROMPTFOO}", "--", "promptfoo",
               "eval", "-c", str(path), "-o", str(args.out.resolve()), "-j", "1", "--no-cache",
               "--no-write", "--no-share", "--no-table", "--no-progress-bar"]
        code = subprocess.run(cmd, cwd=tmp, env=env).returncode
    if code in (0, 100) and args.out.exists():
        write_report(args.out)
    if args.queue and code in (0, 100) and args.out.exists():
        from publish import send
        send(args.out, args.local_keys)
    return code


if __name__ == "__main__":
    sys.exit(main())
