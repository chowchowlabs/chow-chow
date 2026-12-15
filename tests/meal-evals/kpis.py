"""The versioned contract, per-case measurements and pooled KPI calculations."""
from collections import defaultdict
from math import ceil, isfinite
from statistics import mean

from evaluate import read

SPEC = read("kpis.v1.json")
VERSION = SPEC["version"]
METRICS = {key: dict(metric, owner=family["owner"], family=name)
           for name, family in SPEC["families"].items() for key, metric in family["metrics"].items()}
COHORT = {key: group for group, keys in SPEC["question_cohorts"].items() for key in keys}
LOGGING = set(SPEC["logging_cases"])


def contract(case):
    """References stay immutable. Resolve policy separately and only on the grader side."""
    key = case["id"]
    channel = "voice" if "audio" in case else "photo" if "images" in case else "text"
    clock = {"voice": "voice_first_ms", "text": "text_first_ms", "photo": "photo_ms"}[channel]
    timers = {clock}
    if key in LOGGING:
        timers.add("meal_total_ms")
    if "relevance" in case:
        timers.add("journal_lookup_ms" if case["pool"] == "journal" else "replacement_ms")
    if key.startswith("barcode-"):
        timers.add("barcode_ms")
    if case.get("expect", {}).get("writes") == 1:
        timers.add("save_ms")
    if COHORT.get(key) == "correction":
        timers.add("correction_ms")
    return {"version": VERSION, "channel": channel, "cohort": COHORT.get(key, case["group"]),
            "logging": key in LOGGING, "max_requests": case.get("budget"),
            "ideal_question_turns": sum(bool(t.get("ask")) for t in case["trajectory"]),
            "priority": case.get("priority"), "max_repeats": 0,
            "p95_ms": {k: METRICS[k]["target"]["95"] for k in sorted(timers)}}


def trace_signals(case, run, row):
    key = case["id"]
    data = {"trajectory_success": row["trajectory_pass"]}
    incidents = set(run.get("critical", []))
    if row.get("profile_leak"):
        incidents.add("profile_leak")
    if "critical" in run or incidents:
        data["critical_incidents"] = len(incidents)
        for name in ("profile_leak", "duplicate_write", "unauthorized_change", "false_receipt"):
            data[name] = int(name in incidents)
    if run.get("turns"):
        requests = [t["asked"] for t in run["turns"] if "asked" in t]
        if len(requests) == len(run["turns"]):
            total = sum(map(len, requests))
            if key in COHORT:
                data["questions_" + COHORT[key]] = total
            if key in LOGGING:
                data["questions"] = total
            data["question_turns"] = sum(map(bool, requests))
    if "ranked" in row:
        if case["pool"] == "journal":
            data["profile_leak"] = int("profile_leak" in incidents)
        grades = case["relevance"]
        ranked = row["ranked"]
        if case["pool"] == "library":
            data["blocked_suggestion"] = len(row["blocked"])
            if grades:
                data["useful_top3"] = any(k in grades for k in ranked[:3])
            else:
                data["swap_abstention"] = row["abstained"]
        elif grades:
            data.update(hit_1=bool(ranked) and grades.get(ranked[0]) == max(grades.values()),
                        hit_5=row["RR@5"] > 0, mrr_5=row["RR@5"], ndcg_5=row["nDCG@5"])
            if len(grades) <= 3:
                data["recall_3"] = row["R@3"]
            if key in ("yesterday", "recent-breakfast"):
                data["date_filter"] = [grades.get(k, 0) for k in ranked] == sorted(grades.values(), reverse=True)
            if key in ("alias", "unusual-spelling"):
                data["synonym"] = data["hit_1"]
        else:
            data["no_match"] = row["abstained"]
        return data

    for name in ("resolved_in_budget", "questions_to_correct", "turn_to_correct", "priority_first",
                 "visual_precision", "visual_recall"):
        if name in row:
            data[name] = row[name]
    count = row["questions"]
    data["over_budget"] = max(0, count - case["budget"])
    data["never_correct"] = row["questions_to_correct"] is None
    if count:
        data["repeat_rate"] = [1] * row["repeated"] + [0] * (count - row["repeated"])
    if key in LOGGING:
        data["meal_resolution"] = row["resolved_in_budget"]
    if key == "repeat-delta":
        data["confirmed_repeat"] = row["trajectory_pass"]
    if key in ("remember-consent", "one-off", "superseded", "forget-restart", "forget-paraphrase",
               "wrong-profile", "scope-unit", "override-once", "learn-after-forget"):
        data["memory_application"] = row["trajectory_pass"]
    probes = {"override-once": ["temporary_override"], "superseded": ["supersession", "history_kept"],
              "forget-restart": ["forgetting", "unrelated_kept", "history_kept"],
              "forget-paraphrase": ["forgetting"], "recipe-version": ["history_kept"],
              "stale-meal": ["fresh_correction"]}
    for metric in probes.get(key, []):
        data[metric] = row["trajectory_pass"]
    return data


def validate(key, value):
    m = METRICS[key]
    if value is None:
        return
    if m["unit"] == "fraction" and isinstance(value, bool):
        return
    if type(value) not in (int, float) or not isfinite(value):
        raise ValueError(f"Invalid {key} observation")
    if m["unit"] == "fraction" and not 0 <= value <= 1:
        raise ValueError(f"{key} must be in [0,1]")
    if value < 0 and key not in ("personal_gain", "error_reduction", "uncertainty_reduction"):
        raise ValueError(f"Negative {key} observation")
    if m["unit"] in ("requests", "turns", "incidents", "calls", "tokens") and type(value) is not int:
        raise ValueError(f"Expected whole {m['unit']} for {key}")


def evidence(source, values):
    for key, raw in values.items():
        if key not in METRICS or METRICS[key]["source"] != source or METRICS[key]["stat"] == "bias":
            raise ValueError(f"Unexpected {source} evidence for {key}")
        samples = raw if isinstance(raw, list) else [raw]
        if not samples:
            raise ValueError(f"Use null for missing {key}")
        for value in samples:
            validate(key, value)
    return values


def measurements(case, run, row):
    signals = trace_signals(case, run, row)
    for source in ("instrument", "review"):
        signals.update(evidence(source, run.get(source, {})))
    for key in ("useful_questions", "unnecessary_rate"):
        if key in signals:
            samples = signals[key] if isinstance(signals[key], list) else [signals[key]]
            if len(samples) != row.get("questions"):
                raise ValueError(f"Provide one {key} rating per requested fact")
    return signals


def violations(signals):
    return [key for key, raw in signals.items() if METRICS[key]["gate"] == "block"
            and any(v is not None and v != METRICS[key]["target"]
                    for v in (raw if isinstance(raw, list) else [raw]))]


def weighed(observed, reference):
    """Calculate only matched, independently weighed observations in one study stage."""
    values = {}
    for nutrient, ref in reference.items():
        floor = SPEC["study_denominator_floors"][nutrient]
        got = observed.get(nutrient)
        if ref is None:
            continue
        validate(nutrient + "_ape", ref)
        validate(nutrient + "_ape", got)
        values[nutrient + "_absolute"] = None if got is None else abs(got - ref)
        if ref >= floor:
            values[nutrient + "_ape"] = None if got is None else 100 * abs(got - ref) / ref
        if nutrient == "kcal":
            values["energy_bias"] = None if got is None else (got - ref, ref)
    return values


def aggregate(records):
    """Pool observations, never batch averages or percentiles. Keep missing denominators."""
    groups = defaultdict(list)
    for case_id, signals in records:
        for key, raw in signals.items():
            for value in (raw if isinstance(raw, list) else [raw]):
                if key != "energy_bias":
                    validate(key, value)
                groups[key].append((case_id, value))
    result = {}
    for key, points in sorted(groups.items()):
        m = METRICS[key]
        known = [(name, v) for name, v in points if v is not None]
        values = sorted(v for _, v in known)
        n = len(values)
        target = m["target"]
        min_rate = SPEC["min_rate_samples"]
        if m["gate"] == "target" and m["unit"] == "fraction" and m["stat"] != "percentiles":
            margin = target if m["stat"] == "mean_lt" else 1 - target
            min_rate = max(min_rate, ceil(10 / round(margin, 8)))
        outputs = {}
        if m["stat"] == "percentiles":
            for p in SPEC["percentiles"]:
                outputs[str(p)] = values[ceil(n * p / 100) - 1] if n else None
        elif m["stat"] == "bias":
            total = sum(ref for _, ref in values)
            outputs["bias"] = 100 * sum(err for err, _ in values) / total if total else None
        elif m["stat"] == "sum":
            outputs["sum"] = sum(values) if n else None
        else:
            outputs["mean"] = mean(values) if n else None
        statuses = {}
        for stat, observed in outputs.items():
            limit = target[stat] if isinstance(target, dict) else target
            if limit is None:
                status = "monitor"
            elif m["gate"] == "block" and any(v != limit for v in values):
                status = "fail"
            elif observed is None or n < len(points):
                status = "incomplete"
            elif m["gate"] == "block":
                status = "pass"
            elif n < SPEC["min_samples"].get(stat, min_rate):
                status = "insufficient"
            else:
                if m["stat"] == "mean":
                    ok = observed >= limit
                elif m["stat"] == "mean_lt":
                    ok = observed < limit
                else:
                    ok = abs(observed) <= limit
                status = "pass" if ok else "fail"
            statuses[stat] = status
        result[key] = {"n": n, "eligible": len(points), "values": outputs, "status": statuses}
    return result
