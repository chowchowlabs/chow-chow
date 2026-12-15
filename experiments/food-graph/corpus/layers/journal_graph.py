"""Bounded operations on the published graph for a journal MCP gateway.

No text generation, network calls, journal writes or credentials. The caller supplies
only the current owner's relevant measurements, on each call, outside shared caches.
"""

import math
import re
import threading

from meal_sources import Sources, norm
from priority import GOALS, rank, within_budget
from retrieval import Graph

UNITS = ("cup", "tbsp", "tsp")


PORTIONS = {
    "cup": "cups?",
    "tsp": r"tsp[s.]?|teaspoons?",
    "tbsp": r"tbsp[s.]?|tablespoons?",
}


def estimate_text(grams):
    return str(round(grams)) if grams >= 10 else f"{grams:.2g}"


def portion_text(qty, unit):
    # Keep common household measures readable in short spoken questions.
    whole = int(qty)
    fraction = {0.25: "¼", 0.5: "½", 0.75: "¾"}.get(qty - whole)
    amount = (str(whole) if whole else "") + fraction if fraction else f"{qty:g}"
    return f"{amount} {unit}"


def prompt(q, rows):
    if q["kind"] == "share":
        return "About how much of the whole batch did you eat, for example a quarter, half, or all of it?"
    row = rows[q["pos"]]
    food = row["term"]
    if q["kind"] == "label":
        return f"What serving size does the package for {food} list?"
    if row.get("unclear"):
        return f"What ingredient did you mean by “{food}”?"
    if q["kind"] in ("identity", "clarify"):
        return f"What kind of {food} was it?"
    if q.get("form") == "usual":
        habit = row["usual"]
        portion = portion_text(habit["quantity"], habit["unit"])
        if "with_food" in habit:
            return f"Was it {portion} of {food} with {habit['with_food']} again, or was today different?"
        return f"Was it {portion} of {food} like the last three times, or a different amount?"
    if q.get("form") == "estimate":
        grams = row["qty"] * row["evidence"]["median"]
        return f"Should I estimate about {estimate_text(grams)} g for the {food}, or leave the weight open?"
    if "personal" in row:
        grams = row["qty"] * row["personal"]["grams"]
        return f"Was this your usual amount of {food}, about {grams:g} g for {portion_text(row['qty'], row['unit'])}?"
    if len(q["choices"]) > 1:
        grams = row["qty"] * row["evidence"]["median"]
        return f"Did you weigh the {food}, or should I estimate about {estimate_text(grams)} g for {portion_text(row['qty'], row['unit'])}?"
    if row["unit"]:
        return f"Do you know the weight of the {portion_text(row['qty'], row['unit'])} of {food}?"
    if q.get("direct"):
        return f"What portion of {food} did you have?"
    return f"About how much {food} was there?"


def positive(x, limit=100000):
    if type(x) not in (float, int) or not 0 < x <= limit or not math.isfinite(x):
        raise ValueError(
            "Supply a finite positive quantity within the supported range."
        )
    return x


def identifier(key):
    if type(key) is not int or not 0 < key < 2**53:
        raise ValueError("Use a numeric graph ID from search_food_graph.")
    return key


def sourcing(row):
    # Only the FDC and branded partitions encode a FoodData Central identifier.
    # Survey codes, aliases, published scores and recipe IDs are separate namespaces.
    key = row["id"]
    if row["kind"] == "fdc" and 400000000 < key < 500000000:
        return {**row, "source_fdc_id": key - 400000000}
    if row["kind"] == "branded" and 800000000 < key < 900000000:
        return {**row, "source_fdc_id": key - 800000000}
    return row


def term(text):
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= 120 or not norm(text):
        raise ValueError("Use a short food name or barcode.")
    return norm(text)


class JournalGraph:
    def __init__(self, root):
        self.graph = Graph(root)
        self.source = Sources(self.graph)
        self.lock = threading.Lock()

    def close(self):
        self.graph.close()

    def reference(self, key):
        hit = self.graph.sql(
            "SELECT name,kind FROM listings WHERE id=?", identifier(key)
        )
        if not hit:
            raise ValueError("Unknown graph ID. Search again.")
        name, kind = hit[0]
        return sourcing({"id": key, "name": name[:180], "kind": kind})

    def search(self, query, scope="food"):
        text = term(query)
        if scope == "food":
            hits = self.source.find(text)
            if not hits:
                hits = [
                    {"id": i, "name": n, "kind": k}
                    for i, n, k in self.graph.search(text)
                ]
        elif scope == "wang":
            hits = self.source.wang_matches(text)
        elif scope in ("aliases", "recipe", "measure", "neighbors", "variants"):
            hits = [
                {"id": i, "name": n, "kind": k}
                for i, n, k in self.graph.search(text, scope)
            ]
        else:
            raise ValueError("Unsupported graph search scope.")
        return {
            "matches": [sourcing({**r, "name": r["name"][:180]}) for r in hits[:8]],
            "basis": "Candidate graph IDs only. Verify identity, preparation and serving basis. Graph IDs are not journal FDC IDs.",
        }

    def expand(self, food_id, depth=2):
        if type(depth) is not int or not 1 <= depth <= 3:
            raise ValueError("Choose depth 1 to 3.")
        root = self.reference(food_id)
        todo = [(food_id, 0)]
        seen = set()
        edges = []
        truncated = False
        while todo:
            key, level = todo.pop(0)
            if key in seen or level >= depth:
                continue
            seen.add(key)
            if key < 100000000:
                rows = self.graph.sql(
                    """SELECT i.raw,a.target FROM interpreted i LEFT JOIN accepted a USING(parent,pos)
                   WHERE i.parent=? ORDER BY i.pos LIMIT 33""",
                    key,
                )
                children = [{"line": line[:220], "id": child} for line, child in rows]
            else:
                children = [
                    {"id": i, "name": name[:180], "grams": g}
                    for i, name, g in self.graph.paths(
                        """MATCH (a:Food)-[r:CONTAINS]->(b:Food) WHERE a.id=$id
                    RETURN b.id,b.name,r.grams ORDER BY r.pos LIMIT 33""",
                        key,
                    )
                ]
            for child in children:
                if len(edges) >= 32:
                    truncated = True
                    break
                edges.append({"parent": key, **child})
                if child["id"] is not None:
                    todo.append((child["id"], level + 1))
            if truncated:
                break
        return {
            "food": root,
            "edges": edges,
            "truncated": truncated,
            "depth": depth,
            "basis": "Reference composition. Null IDs are unresolved. Edge amounts use the parent's own source basis. Never sum parent and child profiles.",
        }

    def similar(self, food_id, method="neighbors"):
        if method not in ("neighbors", "variants", "aliases"):
            raise ValueError("Choose neighbors, variants or aliases.")
        food = self.reference(food_id)
        facts = self.graph.inspect(food_id, method)[1:7]
        return {
            "food": food,
            "method": method,
            "evidence": [{**r, "text": r["text"][:400]} for r in facts],
            "basis": "Similarity, possible aliases and recipe variants do not establish equivalence or allergy safety.",
        }

    def measure(self, food, unit, quantity=1, *, memory):
        key = term(food)
        if unit not in UNITS:
            raise ValueError("Choose cup, tbsp or tsp.")
        qty = positive(quantity, 1000)
        evidence = self.source.measure(key, unit)
        personal = memory.get((key, unit))
        result = {
            "term": key,
            "quantity": qty,
            "unit": unit,
            "evidence": evidence,
            "personal_grams_per_unit": personal,
            "requires_confirmation": True,
        }
        if (
            evidence
            and evidence["sites"] >= 10
            and evidence["high"] <= 2 * evidence["low"]
        ):
            result["graph_grams"] = {
                k: round(qty * evidence[k], 5) for k in ("median", "low", "high")
            }
        if personal is not None:
            result["usual_grams"] = qty * personal
        if not evidence:
            result["types"] = self.source.types(key, unit)
        return result

    def calculate(self, items, share=1):
        share = positive(share, 1)
        if not isinstance(items, list) or not 1 <= len(items) <= 12:
            raise ValueError("Supply one to twelve foods.")
        rows = []
        for item in items:
            if not isinstance(item, dict) or "food_id" not in item:
                raise ValueError(
                    "Specify a graph reference and grams or recipe servings."
                )
            key = identifier(item["food_id"])
            row = self.reference(key)
            basis = "servings" if key < 100000000 else "grams"
            if item.keys() != {"food_id", basis}:
                raise ValueError(
                    "Use servings only for recipe nodes and grams for other references."
                )
            if row["kind"] == "branded" and self.graph.sql(
                "SELECT 1 FROM products p JOIN basis_alerts b USING(gtin) WHERE p.id=? LIMIT 1",
                key,
            ):
                raise ValueError(
                    "Conflicting serving bases. Verify the package label first."
                )
            qty = positive(item[basis]) * share
            factor = qty if basis == "servings" else qty / 100
            values = self.source.nutrients(key)
            rows.append(
                {
                    **row,
                    basis: qty,
                    "values": {k: v * factor for k, v in values.items()},
                }
            )
        totals = {
            k: sum(r["values"][k] for r in rows)
            for k in GOALS
            if all(k in r["values"] for r in rows)
        }
        return {
            "items": rows,
            "totals": totals,
            "unavailable": sorted(set(GOALS) - totals.keys()),
            "basis": "Reference estimates only. Energy in kcal, sodium in mg, other nutrients in g. FII is a weight-scaled raw Wang research value, not an individual prediction. No journal write.",
        }

    def clarify(
        self,
        items,
        goal="kcal",
        share=None,
        *,
        memory,
        profile=None,
        direct=False,
        share_deferred=False,
        allow_estimates=False,
    ):
        if (
            not isinstance(items, list)
            or not 1 <= len(items) <= 12
            or goal not in GOALS
        ):
            raise ValueError("Supply one to twelve foods and a supported nutrient.")
        if type(share_deferred) is not bool or type(allow_estimates) is not bool:
            raise ValueError("Use boolean planning options.")
        if share is not None:
            positive(share, 1)
            if share_deferred:
                raise ValueError("A known fraction cannot also be deferred.")
        if type(direct) is not bool or (direct and share != 1):
            raise ValueError("Use direct only for a personal serving with share 1.")
        profile = profile or {}
        answers = profile.get("answers", {})
        rows = []
        questions = []
        deferred = []
        for i, item in enumerate(items):
            if not isinstance(item, dict) or not item.keys() <= {
                "food",
                "food_id",
                "unit",
                "quantity",
                "unclear",
                "deferred",
                "identified",
            }:
                raise ValueError("Check the food and planning fields.")
            food = term(item.get("food"))
            qty = item.get("quantity")
            unit = item.get("unit")
            if (qty is None) != (unit is None) or unit not in (*UNITS, "g", None):
                raise ValueError("Provide both quantity and unit or omit both.")
            if qty is not None:
                positive(qty)
            if any(
                type(item.get(k, False)) is not bool
                for k in ("deferred", "identified", "unclear")
            ):
                raise ValueError("Use boolean item flags.")
            row = {"term": food, "unit": unit, "qty": qty, "basis": "unknown"}
            rows.append(row)
            choices = ["Leave unknown"]
            # A possible transcription is a question only. Neither the noisy
            # words nor their proposed correction supply a nutritional profile.
            if item.get("unclear"):
                if "food_id" in item or item.get("identified"):
                    raise ValueError(
                        "Keep an unconfirmed interpretation separate from a selected food."
                    )
                row.update(unclear=True, basis="unresolved")
                kind = "clarify"
            else:
                kind = self._item_question(item, row, goal, memory, choices)
            if kind is None:
                continue
            if item.get("deferred"):
                deferred.append(i)
            else:
                form = kind
                if kind == "amount":
                    if "personal" in row:
                        form = "measurement"
                    elif unit:
                        form = "weight"
                    elif direct and "id" in row and not row.get("coverage_gap"):
                        usual = profile.get("habits", {}).get(food)
                        if usual and (
                            usual["fdc"] is None
                            or usual["fdc"] == row.get("source_fdc_id")
                        ):
                            row["usual"] = {
                                k: usual[k] for k in ("quantity", "unit", "count")
                            }
                            if "with_food" in usual:
                                row["usual"]["with_food"] = usual["with_food"]
                            form = "usual"
                            choices.insert(0, "Confirm previous portion")
                questions.append(
                    {
                        "kind": kind,
                        "pos": i,
                        "choices": choices,
                        "form": form,
                        "direct": direct,
                    }
                )
        if share is None and not share_deferred:
            questions.append(
                {"kind": "share", "pos": None, "choices": ["All", "Half", "Quarter"]}
            )
        estimates = []
        if share_deferred:
            questions = []  # No serving total can be established on this turn.
        elif (
            allow_estimates
            and not deferred
            and within_budget(questions, rows, self.source, goal, share)
        ):
            for q in questions:
                i = q["pos"]
                row = rows[i]
                estimates.append(
                    {
                        "index": i,
                        "food_id": row["id"],
                        "sites": row["evidence"]["sites"],
                        "batch_grams": {
                            k: row["qty"] * row["evidence"][k]
                            for k in ("low", "median", "high")
                        },
                    }
                )
            questions = []
        if len(questions) == 1 and questions[0].get("form") == "weight":
            q = questions[0]
            row = rows[q["pos"]]
            ok, seen = answers.get((row["term"], "weight"), (0, 0))
            if seen >= 2 and ok * 2 < seen and len(q["choices"]) > 1:
                q["form"] = "estimate"
        ordered = rank(questions, rows, self.source, goal, share, answers=answers)
        result = []
        for q, why in ordered:
            pos = q["pos"]
            entry = {"kind": q["kind"], "index": pos, **why}
            if q["kind"] == "amount":
                entry["form"] = q["form"]
                if q["form"] == "usual":
                    entry["usual"] = rows[pos]["usual"]
                    entry["reason"] = (
                        "Confirm a recurring logged portion before using it."
                    )
                if q["form"] == "estimate":
                    entry["reason"] = (
                        "Recent weight questions often went unanswered. Offer an optional estimate."
                    )
            result.append(entry)
        return {
            "goal": goal,
            "next_question": prompt(ordered[0][0], rows) if ordered else None,
            "questions": result,
            "unavailable": [i for i, row in enumerate(rows) if row.get("coverage_gap")],
            "deferred": deferred,
            "share_deferred": share_deferred,
            "estimates": estimates,
            "basis": "Ask only the next question. Replan after an answer. Null means stop. Zero-based indices. Scores compare scenarios only. Deferred details remain unknown. Unavailable means missing reference evidence for this goal. Estimate ranges are for review only.",
        }

    def _item_question(self, item, row, goal, memory, choices):
        food, unit, qty = row["term"], row["unit"], row["qty"]
        candidates = (
            self.source.wang_matches(food) if goal == "fii" else self.source.find(food)
        )
        if item.get("identified") and "food_id" not in item and not candidates:
            # Missing coverage is not a request to identify the same food again.
            row.update(basis="unresolved", coverage_gap=True)
            return "amount" if qty is None else None
        if any(m.get("alert") for m in candidates) and "food_id" not in item:
            row["basis"] = "unresolved"
            return "label"
        if "food_id" in item:
            key = identifier(item["food_id"])
            if key < 100000000 or key not in [m["id"] for m in candidates]:
                raise ValueError(
                    "Select a matching food reference from this name's search results."
                )
        elif (
            item.get("identified")
            and len(candidates) == 1
            and candidates[0]["id"] >= 100000000
        ):
            # A single planning profile for an already identified food. Never
            # choose a profile for ambiguous text or resolve a journal entry.
            key = candidates[0]["id"]
        else:
            row["matches"] = candidates
            return "identity" if candidates else "clarify"
        row.update(self.reference(key))
        if any(m.get("alert") for m in candidates if m["id"] == key):
            row["basis"] = "unresolved"
            return "label"
        if goal not in self.source.nutrients(key):
            row.update(basis="unresolved", coverage_gap=True)
            return "amount" if qty is None else None
        if unit == "g":
            row.update(grams=qty, low=qty, high=qty, basis="reported mass")
            return None
        if unit in UNITS:
            estimate = self.measure(food, unit, qty, memory=memory)
            row["evidence"] = estimate.get("evidence")
            if estimate.get("personal_grams_per_unit"):
                row["personal"] = {"grams": estimate["personal_grams_per_unit"]}
            if "graph_grams" in estimate or "personal" in row:
                choices.insert(0, "Confirm estimate")
            # Only an unambiguous, exact one-unit reference is comparable.
            weights = {
                g
                for label, g in self.source.portions(key)
                if re.fullmatch(
                    rf"1(?:\.0+)?\s+(?:{PORTIONS[unit]})", label.strip(), re.IGNORECASE
                )
            }
            if len(weights) == 1:
                row["standard"] = weights.pop()
                if not row["evidence"] and "personal" not in row:
                    row.update(grams=qty * row["standard"], basis="reference estimate")
                    return None
        return "amount"

    def run(self, name, args, memory=None, *, profile=None):
        operations = {
            "search_food_graph": self.search,
            "expand_food": self.expand,
            "find_similar_foods": self.similar,
            "estimate_quantity": self.measure,
            "calculate_nutrition": self.calculate,
            "rank_clarifications": self.clarify,
        }
        if (
            name not in operations
            or not isinstance(args, dict)
            or "memory" in args
            or "profile" in args
        ):
            raise ValueError("Unknown graph operation or invalid arguments.")
        scope = (
            {"memory": memory or {}}
            if name in ("estimate_quantity", "rank_clarifications")
            else {}
        )
        if name == "rank_clarifications":
            scope["profile"] = profile
        with self.lock:
            try:
                return operations[name](**args, **scope)
            except (TypeError, KeyError, OverflowError) as exc:
                raise ValueError(
                    "Check the fields and types for this graph tool."
                ) from exc
