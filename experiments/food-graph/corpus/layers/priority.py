"""One-step question planning. Hypothetical answers never become food records."""

from statistics import fmean, pvariance

from amounts import MASS

# Display unit and optional maximum combined width for remaining graph estimates.
GOALS = {
    "kcal": ("kcal", 20),
    "protein": ("g", 1),
    "carbs": ("g", 2),
    "fat": ("g", 1),
    "fiber": ("g", 0.5),
    "sodium": ("mg", 50),
    "fii": ("FII", None),
}
# Illustrative chance of a useful reply, effort. Neither is fitted to user data.
COST = {
    "share": (0.9, 1),
    "identity": (0.8, 1.25),
    "servings": (0.8, 1),
    "amount": (0.5, 2),
}
SHARES = (0.25, 0.5, 1.0)


def scenarios(row, sources, goal):
    """Possible contributions to a whole batch. Return [] for insufficient support."""
    if row.get("basis") == "unresolved":
        return []
    qty, unit = row.get("qty"), row.get("unit")
    if "id" not in row:
        # Compare profiles at a common known amount. Never conflate g and servings.
        matches = row.get("matches", [])
        if not matches or any(m.get("alert") for m in matches):
            return []
        if unit in MASS:
            factor = qty * MASS[unit] / 100
        elif unit in ("cup", "tbsp", "tsp") and (
            e := sources.measure(row["term"], unit)
        ):
            factor = qty * e["median"] / 100
        elif unit == "serving" and all(m["id"] < 100000000 for m in matches):
            factor = qty
        else:
            return []
        if unit != "serving" and any(m["id"] < 100000000 for m in matches):
            return []
        values = [sources.nutrients(m["id"]).get(goal) for m in matches]
        return [] if None in values else [v * factor for v in values]
    v = sources.nutrients(row["id"]).get(goal)
    if v is None:
        return []
    if row["id"] < 100000000:
        return [v * row["servings"]] if "servings" in row else [v * 0.5, v]
    if "grams" in row:
        return [v * row["grams"] / 100]
    masses = []
    if e := row.get("evidence"):
        masses = [qty * e[k] for k in ("low", "median", "high")]
    if p := row.get("personal"):
        masses.append(qty * p["grams"])
    if row.get("standard"):
        masses.append(qty * row["standard"])
    if not masses:
        masses = [o["grams"] for o in row.get("options", [])]
    return [v * m / 100 for m in masses]


def rank(questions, rows, sources, goal, share, *, answers=None):
    """Score by Var(E[total | answer]) under independent, equiprobable scenarios."""
    if not questions:
        return []
    inputs = [scenarios(row, sources, goal) for row in rows]
    mean_share = share if share is not None else fmean(SHARES)
    # The share affects every food together. Use the supported subtotal as a
    # lower bound on the share effect for nonnegative nutrients only. A signed
    # missing contribution could cancel the entire subtotal.
    supported = [x for x in inputs if x]
    partial = len(supported) != len(inputs)
    batch = sum(fmean(x) for x in supported)
    portions = (
        [s * batch for s in SHARES]
        if supported and (not partial or goal != "fii")
        else []
    )
    ranked = []
    for q in questions:
        kind, pos = q["kind"], q["pos"]
        row = rows[pos] if pos is not None else {}
        label = "Batch fraction" if pos is None else row["term"] + " · " + kind
        values = portions if pos is None else [x * mean_share for x in inputs[pos]]
        chance, effort = COST.get(kind, (None, None))
        if kind == "amount" and len(q["choices"]) > 1:
            chance, effort = 0.85, 1
        if (
            kind == "identity"
            and row.get("matches")
            and q["choices"][0].startswith("Your saved")
        ):
            chance, effort = 0.95, 1
        # Three prior observations keep one response from dominating a decision.
        # The caller supplies only recent, classified replies to delivered questions.
        history = (answers or {}).get((row.get("term", ""), q.get("form", kind)))
        if history and chance is not None:
            success, attempts = history
            chance = (3 * chance + success) / (3 + attempts)
        priority = None
        if kind == "label":
            reason = "Check a possible serving mismatch before estimating."
        elif kind in ("type", "clarify"):
            reason = "Identify the food before estimating its contribution."
        elif len(values) < 2:
            reason = "Insufficient comparable evidence. A direct answer is needed."
        else:
            variance = pvariance(values)
            priority = variance * chance / effort
            reason = f"Possible contribution {min(values):.3g} to {max(values):.3g} {GOALS[goal][0]} across {len(values)} scenarios."
        if kind == "share" and partial and values:
            reason = (
                f"Portion scales the entire batch. Only {len(supported)} of "
                f"{len(inputs)} foods support this comparison. " + reason
            )
        # Keep label conflicts first. Even with missing profiles a meaningful
        # share can unlock more than resolving an individual ingredient.
        if kind == "label":
            tier = 4
        elif (
            kind == "share"
            and partial
            and (
                (values and max(values) - min(values) > GOALS[goal][1])
                or any(r.get("coverage_gap") for r in rows)
            )
        ):
            # A catalog gap has no numeric upper bound. The portion is still
            # required for intake, even when the subtotal cannot be scored.
            tier = 3
            if any(r.get("coverage_gap") for r in rows):
                reason = "The fraction eaten is needed for intake. Missing reference data limits the comparison."
        elif kind in ("type", "clarify"):
            tier = 2
        elif priority is None and kind != "share":
            tier = 1
        else:
            tier = 0
        learned = {}
        if history and chance is not None:
            learned["replies"] = {"answered": success, "observed": attempts}
            reason += (
                f" Answered {success} of {attempts} recent questions of this kind."
            )
        ranked.append(
            (
                tier,
                priority if priority is not None else -1,
                q,
                {
                    **learned,
                    "label": label,
                    "reason": reason,
                    "priority": priority,
                    "chance": chance,
                    "effort": effort,
                },
            )
        )
    ranked.sort(key=lambda r: (r[0], r[1]), reverse=True)
    return [(q, info) for _, _, q, info in ranked]


def within_budget(questions, rows, sources, goal, share):
    """Only skip remaining graph mass prompts on explicit opt-in and complete evidence."""
    limit = GOALS[goal][1]
    if (
        not share
        or limit is None
        or not questions
        or any(q["kind"] != "amount" for q in questions)
    ):
        return False
    width = energy_width = 0
    for row in rows:
        if row["basis"] == "unresolved" or row.get("alert") or row.get("approx"):
            return False
        values = sources.nutrients(row["id"])
        if goal not in values or "kcal" not in values:
            return False
        if row["basis"] == "unknown":
            e = row.get("evidence")
            if (
                not e
                or e["sites"] < 10
                or e["high"] > 2 * e["low"]
                or row.get("personal")
            ):
                return False
            lo, hi = e["low"], e["high"]
            if row.get("standard") and not lo <= row["standard"] <= hi:
                return False
            span = row["qty"] * (hi - lo)
        elif row["basis"] in ("weighed", "reported mass", "graph estimate"):
            span = row["high"] - row["low"]
        else:
            return False
        width += span * share * values[goal] / 100
        energy_width += span * share * values["kcal"] / 100
    return width <= limit and energy_width <= GOALS["kcal"][1]
