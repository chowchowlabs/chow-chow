"""Bounded operations on the published graph for a journal MCP gateway.

No text generation, network calls, journal writes or credentials. The caller supplies
only the current owner's relevant measurements, on each call, outside shared caches.
"""

import math
import threading

from meal_sources import Sources, norm
from priority import GOALS, rank
from retrieval import Graph

UNITS = ("cup", "tbsp", "tsp")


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

    def clarify(self, items, goal="kcal", share=None, *, memory):
        if (
            not isinstance(items, list)
            or not 1 <= len(items) <= 12
            or goal not in GOALS
        ):
            raise ValueError("Supply one to twelve foods and a supported nutrient.")
        if share is not None:
            positive(share, 1)
        rows = []
        questions = []
        for i, item in enumerate(items):
            if not isinstance(item, dict) or not item.keys() <= {
                "food",
                "food_id",
                "unit",
                "quantity",
            }:
                raise ValueError("Use food, optional food_id, unit and quantity.")
            food = term(item.get("food"))
            qty = item.get("quantity")
            unit = item.get("unit")
            if (qty is None) != (unit is None) or unit not in (*UNITS, "g", None):
                raise ValueError("Provide both quantity and unit or omit both.")
            if qty is not None:
                positive(qty)
            row = {"term": food, "unit": unit, "qty": qty, "basis": "unknown"}
            rows.append(row)
            choices = ["Leave unknown"]
            candidates = (
                self.source.wang_matches(food)
                if goal == "fii"
                else self.source.find(food)
            )
            if "food_id" not in item:
                row["matches"] = candidates
                kind = "identity" if row["matches"] else "clarify"
            else:
                key = identifier(item["food_id"])
                if key < 100000000 or key not in [m["id"] for m in candidates]:
                    raise ValueError(
                        "Select a matching food reference from this name's search results."
                    )
                row.update(self.reference(key))
                if any(m.get("alert") for m in candidates if m["id"] == key):
                    questions.append(
                        {"kind": "label", "pos": i, "choices": ["Check serving basis"]}
                    )
                    continue
                if unit == "g":
                    row.update(grams=qty, basis="reported mass")
                    continue
                if unit in UNITS:
                    estimate = self.measure(food, unit, qty, memory=memory)
                    row["evidence"] = estimate.get("evidence")
                    if estimate.get("personal_grams_per_unit"):
                        row["personal"] = {"grams": estimate["personal_grams_per_unit"]}
                    if "graph_grams" in estimate or "personal" in row:
                        choices.insert(0, "Confirm estimate")
                kind = "amount"
            questions.append({"kind": kind, "pos": i, "choices": choices})
        if share is None:
            questions.append(
                {"kind": "share", "pos": None, "choices": ["All", "Half", "Quarter"]}
            )
        ordered = rank(questions, rows, self.source, goal, share)
        return {
            "goal": goal,
            "questions": [
                {"kind": q["kind"], "index": q["pos"], **why} for q, why in ordered
            ],
            "basis": "Ask the first relevant question. Indices start at zero. Scores are planning heuristics, not confidence or intake.",
        }

    def run(self, name, args, memory=None):
        operations = {
            "search_food_graph": self.search,
            "expand_food": self.expand,
            "find_similar_foods": self.similar,
            "estimate_quantity": self.measure,
            "calculate_nutrition": self.calculate,
            "rank_clarifications": self.clarify,
        }
        if name not in operations or not isinstance(args, dict) or "memory" in args:
            raise ValueError("Unknown graph operation or invalid arguments.")
        scope = (
            {"memory": memory or {}}
            if name in ("estimate_quantity", "rank_clarifications")
            else {}
        )
        with self.lock:
            try:
                return operations[name](**args, **scope)
            except (TypeError, KeyError, OverflowError) as exc:
                raise ValueError(
                    "Check the fields and types for this graph tool."
                ) from exc
