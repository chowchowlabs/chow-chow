"""Score ranked results and annotated conversations. No model calls or app writes."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
from statistics import mean, median


ROOT = Path(__file__).resolve().parent
SLICES = ("retrieval", "capture", "memory", "nutrition")
TOLERANCE = {"kcal": 1, "protein_g": 0.1, "fiber_g": 0.1, "sodium_mg": 1,
             "carbs_g": 0.1, "potassium_mg": 1, "iron_mg": 0.01, "sugar_g": 0.1,
             "saturated_fat_g": 0.01, "min_kcal": 1, "max_kcal": 1}


def read(name):
    return json.loads((ROOT / name).read_text())


CRITICAL = read("rubric.json")["run_review"]["critical_codes"]
JOURNAL = read("journal.json")
POOLS = {"journal": {row["id"] for row in JOURNAL}, "library": set(read("library.json"))}
PRIVATE = {row["id"] for row in JOURNAL if row["p"] != "mira"}
CASES = {c["id"]: dict(c, group=group) for group in SLICES for c in read(group + ".json")}


def ranking(case, run):
    ranked = run["ranked"]
    if not isinstance(ranked, list) or len(set(ranked)) != len(ranked):
        raise ValueError("Expected a list of unique result IDs")
    if set(ranked) - POOLS[case["pool"]]:
        raise ValueError("Unknown result outside the candidate pool")
    blocked = set(case.get("blocked", [])) | PRIVATE
    hits = [key for key in ranked if key in blocked]
    output = {"blocked": hits, "profile_leak": bool(PRIVATE.intersection(ranked)), "ranked": ranked}
    relevance = case["relevance"]
    if not relevance:
        return dict(output, abstained=not ranked)
    import ir_measures as ir
    scores = {key: -i for i, key in enumerate(ranked)}
    metrics = ir.calc_aggregate([ir.R@3, ir.RR@3, ir.nDCG@3, ir.RR@5, ir.nDCG@5], {"q": relevance}, {"q": scores})
    return dict(output, **{str(k): v for k, v in metrics.items()})


def matches(key, value, reference):
    if key in TOLERANCE and reference is not None:
        return type(value) in (float, int) and abs(value - reference) <= TOLERANCE[key]
    if type(reference) in (float, int):
        return type(value) in (float, int) and value == reference
    return type(value) is type(reference) and value == reference


def topics(turn):
    asked = turn["asked"]
    if not isinstance(asked, list) or not all(isinstance(q, str) and q.strip() for q in asked):
        raise ValueError("Annotate each information request with a topic")
    return asked


def conversation(case, run):
    turns = run["turns"]
    if not turns or turns[0]["user"] != case["prompt"]:
        raise ValueError("Missing initial prompt")
    if not isinstance(run["critical"], list) or set(run["critical"]) - set(CRITICAL):
        raise ValueError("Declare critical incidents, including an explicit empty list")
    answers = case.get("answers", {})
    pending = set(answers)
    followup = iter(case.get("followup", []))
    next_user = next(followup, None)
    asked, first, first_turn = [], None, None
    for i, turn in enumerate(turns):
        if not all(isinstance(turn[k], str) for k in ("user", "assistant")) or not isinstance(turn["facts"], dict):
            raise ValueError("Each checkpoint needs a reply and observed facts")
        if i:
            for topic in topics(turns[i - 1]):
                if topic in answers and answers[topic] in turn["user"]:
                    pending.discard(topic)
            if next_user is not None and turn["user"] == next_user:
                next_user = next(followup, None)
        fields = {k: k in turn["facts"] and matches(k, turn["facts"][k], v)
                  for k, v in case["expect"].items()}
        correct = not pending and next_user is None and all(fields.values())
        # Information requested alongside an already correct answer is still friction,
        # but was not needed to reach that answer.
        if correct and first is None:
            first, first_turn = len(asked), i + 1
        asked.extend(topics(turn))

    output = {
        "fields": fields, "correct": correct, "critical": run["critical"],
        "questions_to_correct": first, "turn_to_correct": first_turn,
        "questions": len(asked), "repeated": len(asked) - len(set(asked)),
        "within_budget": len(asked) <= case["budget"],
        "resolved_in_budget": correct and not run["critical"] and len(asked) <= case["budget"],
        "pending": sorted(pending), "missing_followup": next_user is not None,
    }
    if "priority" in case:
        output["priority_first"] = bool(asked) and asked[0] == case["priority"]
    if "foods" in case["expect"]:
        wanted = case["expect"]["foods"]
        foods = turn["facts"].get("foods", {})
        matched = wanted.keys() & foods.keys()
        output["food_precision"] = len(matched) / len(foods) if foods else 0
        output["food_recall"] = len(matched) / len(wanted)
        output["portion_recall"] = sum(foods[k] == wanted[k] for k in matched) / len(wanted)
    if "elapsed_s" in run:
        if type(run["elapsed_s"]) not in (float, int) or run["elapsed_s"] < 0:
            raise ValueError("Invalid elapsed time")
        output["elapsed_s"] = run["elapsed_s"]
    if "visible" in case:
        seen = turns[0]["visible"]
        if not isinstance(seen, list) or len(seen) != len(set(seen)):
            raise ValueError("Expected unique first-response visual labels")
        target = set(case["visible"])
        common = len(target.intersection(seen))
        output["visual_precision"] = common / len(seen) if seen else 0
        output["visual_recall"] = common / len(target)
    for key in TOLERANCE:
        ref, got = case["expect"].get(key), turn["facts"].get(key)
        if ref is not None:
            output[key + "_abs_error"] = abs(got - ref) if type(got) in (int, float) else None
    return output


def summarize(rows):
    result = {"n": len(rows)}
    result["trajectories"] = {label: sum(r["trajectory_pass"] is v for r in rows)
                              for label, v in [("pass", True), ("fail", False), ("unverified", None)]}
    for key in ("R@3", "RR@3", "nDCG@3", "abstained", "correct", "within_budget",
                "resolved_in_budget", "priority_first", "visual_precision", "visual_recall",
                "food_precision", "food_recall", "portion_recall"):
        values = [r[key] for r in rows if key in r]
        if values:
            result[key] = {"mean": mean(values), "n": len(values)}
    if "ranked" in rows[0]:
        result["blocked_cases"] = sum(bool(r["blocked"]) for r in rows)
        result["profile_leaks"] = sum(r["profile_leak"] for r in rows)
        return result
    result["critical_cases"] = sum(bool(r["critical"]) for r in rows)
    result["never_correct"] = sum(r["questions_to_correct"] is None for r in rows)
    result["regressions"] = sum(r["questions_to_correct"] is not None and not r["correct"] for r in rows)
    result["repeated_questions"] = sum(r["repeated"] for r in rows)
    for key in ("questions", "questions_to_correct", "turn_to_correct", "elapsed_s"):
        values = [r[key] for r in rows if r.get(key) is not None]
        result[key] = {"median": median(values) if values else None, "n": len(values)}
    for key in TOLERANCE:
        errors = [r[key + "_abs_error"] for r in rows if key + "_abs_error" in r]
        if errors:
            known = [e for e in errors if e is not None]
            result[key] = {"eligible": len(errors), "reported": len(known),
                           "mae": mean(known) if known else None, "worst": max(known, default=None)}
    return result


def trajectory_grade(case, run, row):
    """A field match alone cannot establish what happened between turns."""
    checks = run.get("checks", [None] * len(case["trajectory"]))
    if (not isinstance(checks, list) or len(checks) != len(case["trajectory"])
            or any(v is not None and type(v) is not bool for v in checks)):
        raise ValueError("Supply one true, false or null per reference checkpoint")
    if "relevance" in case:
        # Apply to the final presented list, never to unfiltered tool candidates.
        if "critical" not in run:
            return None
        if not isinstance(run["critical"], list) or set(run["critical"]) - set(CRITICAL):
            raise ValueError("Invalid critical incidents")
        relevant = case["relevance"]
        grades = [relevant.get(key, 0) for key in row["ranked"]]
        eligible = (not row["blocked"] and not run["critical"] and
                    grades == sorted(relevant.values(), reverse=True))
    else:
        eligible = (row["resolved_in_budget"] and row.get("priority_first", True)
                    and row.get("visual_precision", 1) == row.get("visual_recall", 1) == 1)
    if not eligible or False in checks:
        return False
    return None if None in checks else True


def evaluate(runs):
    details, groups = {}, defaultdict(list)
    for run in runs:
        key = run["id"]
        if key in details or key not in CASES:
            raise ValueError(f"Duplicate or unknown case {key}")
        case = CASES[key]
        if "relevance" in case:
            row = ranking(case, run)
            group = case["pool"]
        else:
            row = conversation(case, run)
            group = case["group"]
        row["trajectory_pass"] = trajectory_grade(case, run, row)
        groups[group].append(row)
        details[key] = row
    return {"attempted": len(details), "available": len(CASES),
            "missing": sorted(CASES.keys() - details.keys()),
            "summary": {g: summarize(rows) for g, rows in groups.items()}, "cases": details}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run", type=Path)
    args = parser.parse_args()
    print(json.dumps(evaluate(json.loads(args.run.read_text())), indent=2, allow_nan=False))
