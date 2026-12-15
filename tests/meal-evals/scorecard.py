"""Pool Promptfoo reports or de-identified measurements and evaluate the release criteria."""
import argparse
import json
from pathlib import Path

from evaluate import CASES, evaluate
from kpis import METRICS, SPEC, VERSION, aggregate, contract, evidence, measurements, violations, weighed


def load_report(path):
    report = json.loads(path.read_text())
    rows = report["results"]["results"]
    if not rows or report["results"]["stats"]["errors"]:
        raise ValueError("Resolve provider errors before publishing a report")
    outputs = {}
    for row in rows:
        output = row["response"]["output"]
        key = row["vars"]["case_id"]
        if (key in outputs or key not in CASES or key != output["run"]["id"]
                or row["success"] != output["passed"]):
            raise ValueError(f"Inconsistent result for {key}")
        outputs[key] = output
    mode, = {o["mode"] for o in outputs.values()}
    return mode, outputs, report["evalId"]


def from_reports(paths, approvals=None):
    records, failures, pending, counts, runs, seen = [], [], [], {}, [], set()
    kind = None
    for path in paths:
        mode, outputs, run_id = load_report(path)
        if run_id in runs or (kind and mode != kind):
            raise ValueError("Use distinct reports for one evaluation mode")
        kind = mode
        runs.append(run_id)
        for key, out in outputs.items():
            case, run = CASES[key], out["run"]
            if out.get("contract") != contract(case):
                raise ValueError(f"Missing or incompatible KPI contract for {key}")
            # Recompute against the current answer key, never trust a saved verdict.
            row = evaluate([run])["cases"][key]
            signals = measurements(case, run, row)
            label = f"{run_id}/{key}"
            records.append((label, signals))
            counts[key] = counts.get(key, 0) + 1
            execution = run.get("execution_id")
            if approvals is not None and (not isinstance(execution, str) or not execution or execution in seen):
                raise ValueError(f"Missing or repeated execution_id for {label}")
            seen.add(execution)
            if violations(signals) or (not out["passed"] and mode == "sample"):
                failures.append(label)
            if any(METRICS[k]["gate"] == "block" and (v is None or isinstance(v, list) and None in v)
                   for k, v in signals.items()):
                pending.append(label)
    extra = {"runs": runs, "missing_cases": sorted(CASES.keys() - counts.keys()),
             "failures": failures, "unverified": pending, "gate": "not evaluated"}
    if approvals is not None:
        accepted = {r["case_id"] for r in approvals if r.get("decision") == "accept"
                    and r.get("version") == SPEC["reference_version"] and r.get("reviewer_id")
                    and r.get("evidence") and r.get("reason") and r.get("independent_answer")}
        if len(approvals) != len(CASES) or accepted != CASES.keys():
            raise ValueError("Supply one independent acceptance record for every case in this version")
        complete = (kind == "observations" and len(runs) >= SPEC["required_gold_runs"]
                    and not extra["missing_cases"] and all(n == len(runs) for n in counts.values()))
        extra["gate"] = "fail" if failures else "incomplete" if pending or not complete else "pass"
    return build(kind, records, extra)


def from_events(path, stage):
    """One homogeneous cohort and measurement stage per invocation."""
    records = []
    seen = set()
    for row in json.loads(path.read_text()):
        key = row["id"]
        if key in seen or not key or row["stage"] != stage:
            raise ValueError("Use distinct event IDs and a single stage")
        seen.add(key)
        signals = {}
        for source in ("instrument", "review", "study", "trace"):
            signals.update(evidence(source, row.get(source, {})))
        if "reference" in row:
            derived = weighed(row["observed"], row["reference"])
            if signals.keys() & derived.keys():
                raise ValueError("Do not submit both computed and manual error values")
            signals.update(derived)
        if not signals:
            raise ValueError("Event has no measurable fields")
        records.append((key, signals))
    if not records:
        raise ValueError("No measurements")
    return build(stage, records, {"failures": [k for k, s in records if violations(s)]})


def build(kind, records, extra):
    stats = aggregate(records)
    return {"version": VERSION, "mode": kind, "attempts": len(records), **extra, "metrics": stats,
            "unmeasured": sorted(METRICS.keys() - stats.keys()),
            "cases": dict(records)}


def number(v):
    return "—" if v is None else f"{v:.4g}"


def markdown(card, links=None):
    lines = [f"# Chow Chow · KPI {VERSION} · {card['mode']}", "",
             f"{card['attempts']} attempts · {len(card['metrics'])} measured metrics · "
             f"{len(card['unmeasured'])} without observations", ""]
    if "gate" in card:
        lines.extend([f"**Golden suite** {card['gate']} · {len(card['missing_cases'])} missing cases · "
                      f"{len(card['unverified'])} unverified trajectories", ""])
    lines.extend(["Proposed targets. Small samples are descriptive only. Counts show observed / eligible.",
                  "", "| Metric | Unit | Count | Result | Target | Assessment |",
                  "|---|---|---:|---|---|---|"])
    for key, row in card["metrics"].items():
        m = METRICS[key]
        values = row["values"]
        if m["stat"] == "percentiles":
            result = " · ".join(f"P{p} {number(v)}" for p, v in values.items())
            target = " · ".join(f"P{p} ≤{n}" for p, n in (m["target"] or {}).items())
        else:
            result = number(next(iter(values.values())))
            op = {"mean": "≥", "mean_lt": "<", "sum": "≤", "bias": "±"}[m["stat"]]
            target = "" if m["target"] is None else op + str(m["target"])
        statuses = row["status"]
        status = (next(iter(statuses.values())) if len(set(statuses.values())) == 1
                  else " · ".join(f"P{p} {v}" for p, v in statuses.items()))
        lines.append(f"| {key} | {m['unit']} | {row['n']} / {row['eligible']} | {result} | {target or '—'} | {status} |")
    lines.extend(["", "## Cases to inspect", ""])
    for name, signals in card["cases"].items():
        issues = violations(signals)
        for key, raw in signals.items():
            m = METRICS[key]
            if m["gate"] != "target":
                continue
            for v in raw if isinstance(raw, list) else [raw]:
                if v is None:
                    continue
                if ((m["stat"] == "percentiles" and v > m["target"]["95"])
                        or (m["stat"] == "mean" and v < m["target"])
                        or (m["stat"] == "mean_lt" and v >= m["target"])):
                    issues.append(key)
                    break
        if not issues and name not in card["failures"]:
            continue
        key = name.split("/")[-1]
        label = f"[{key}]({links[key]})" if links and key in links else name
        lines.append(f"- {label} — {', '.join(issues) or 'diagnostic mismatch'}")
    return "\n".join(lines) + "\n"


def save(card, path, links=None):
    path.with_suffix(".kpi.json").write_text(json.dumps(card, indent=2, allow_nan=False) + "\n")
    output = path.with_suffix(".kpi.md")
    output.write_text(markdown(card, links))
    print(f"KPI {VERSION} · {output}")


def write_report(path, links=None):
    save(from_reports([path]), path, links)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reports", nargs="*", type=Path)
    parser.add_argument("--gate", type=Path, help="Adjudicated reference acceptances, JSON array")
    parser.add_argument("--events", type=Path)
    parser.add_argument("--stage")
    parser.add_argument("--out", type=Path, required=True, help="Prefix for .kpi.json and .kpi.md")
    parser.add_argument("--require", nargs="+", choices=sorted(METRICS), default=[])
    args = parser.parse_args()
    if args.events:
        if not args.stage or args.reports or args.gate:
            parser.error("--events needs --stage and cannot be mixed with a golden suite")
        card = from_events(args.events, args.stage)
    elif args.reports and not args.stage:
        card = from_reports(args.reports, json.loads(args.gate.read_text()) if args.gate else None)
    else:
        parser.error("Supply reports or --events with --stage")
    save(card, args.out)
    for key in args.require:
        statuses = card["metrics"].get(key, {}).get("status", {})
        if not statuses or set(statuses.values()) != {"pass"}:
            raise SystemExit(f"{key} missing, insufficient or outside target")
    if args.gate and card["gate"] != "pass":
        raise SystemExit("Golden suite " + card["gate"])
    if (args.events or args.require) and card["failures"]:
        raise SystemExit("Blocking incidents")


if __name__ == "__main__":
    main()
