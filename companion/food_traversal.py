"""Read-only, bounded food investigations for the Chow Chow journal gateway."""

import json
import threading
import unicodedata
from pathlib import Path
from time import perf_counter

import ladybug

METRICS = {
    "protein": "1003",
    "fiber": "1079",
    "sodium": "1093",
    "sugar": "2000",
    "fat": "1004",
    "carbs": "1005",
    "calories": "1008",
}


def key(text):
    return "".join(
        c
        for c in unicodedata.normalize("NFD", text.casefold())
        if not unicodedata.combining(c)
    )


class FoodTraversal:
    def __init__(self, root):
        root = Path(root)
        meta = json.loads((root / "manifest.json").read_text())
        catalog = meta["catalog"]
        self.db = ladybug.Database(
            root / "food.lbug",
            read_only=True,
            buffer_pool_size=2 * 1024**3,
            max_num_threads=4,
        )
        self.c = ladybug.Connection(self.db)
        self.c.set_query_timeout(1500)
        self.lock = threading.Lock()
        if self.query("MATCH (g:Catalog) RETURN g.id") != [[catalog]]:
            self.close()
            raise ValueError("Food snapshot mismatch")

    def query(self, query, **args):
        return self.c.execute(query, args).get_all()

    def close(self):
        self.c.close()
        self.db.close()

    def lookup(self, food, intent="identify", dish="", other="", nutrient=""):
        if intent not in {"identify", "replace", "pair", "compare"}:
            raise ValueError("Choose identify, replace, pair or compare.")
        if (
            any(
                not isinstance(s, str) or len(s) > 100 or not s.isprintable()
                for s in (food, dish, other, nutrient)
            )
            or not food.strip()
        ):
            raise ValueError("Use short, plain food names.")
        if intent == "compare" and (not other.strip() or nutrient not in METRICS):
            raise ValueError("Supply the second food and a supported nutrient.")
        start = perf_counter()
        if not self.lock.acquire(timeout=0.5):
            raise TimeoutError()
        try:
            data = self._lookup(
                food.strip(), intent, dish.strip().lower(), other.strip(), nutrient
            )
            return {**data, "elapsed_ms": round((perf_counter() - start) * 1000, 1)}
        finally:
            self.lock.release()

    def concept(self, food):
        return self.query(
            """MATCH (s:Spelling {id:$term})-[d:DENOTES]->(a:Concept)
              RETURN DISTINCT a.id,a.name,a.recipes,a.generic,a.origin ORDER BY a.recipes DESC LIMIT 5""",
            term=key(food),
        )

    def _lookup(self, food, intent, dish, other, nutrient):
        trail = []

        def step(label, detail):
            trail.append({"label": label, "detail": detail})

        out = {
            "intent": intent,
            "food": food,
            "dish": dish,
            "status": "found",
            "trail": trail,
            "evidence": [],
        }
        concepts = self.concept(food)
        if not concepts:
            step("Checked ingredient names", "No matching food concept")
            terms = self.query(
                """MATCH (t:Term) WHERE t.text=$term RETURN t.id,t.frequency LIMIT 1""",
                term=food.lower(),
            )
            if not terms:
                step("Checked recipe terms", "No matching phrase")
                return {**out, "status": "unknown"}
            tid, _ = terms[0]
            counts = self.query(
                """MATCH (r:Recipe)-[:TRAINING_TERM]->(t:Term {id:$tid})
              WHERE $dish='' OR lower(r.name) CONTAINS $dish RETURN count(distinct r.id)""",
                tid=tid,
                dish=dish,
            )[0][0]
            step(
                "Found the original phrase",
                f"{counts:,} recipe records" + (f" matching “{dish}”" if dish else ""),
            )
            examples = self.query(
                """MATCH (r:Recipe)-[:TRAINING_TERM]->(t:Term {id:$tid})
              WHERE $dish='' OR lower(r.name) CONTAINS $dish RETURN DISTINCT r.name LIMIT 3""",
                tid=tid,
                dish=dish,
            )
            return {
                **out,
                "status": "phrase_only",
                "recipe_count": counts,
                "contexts": [(s or "")[:90] for (s,) in examples],
                "limit": "Phrase evidence only. Identity, substitutes and nutrition remain unknown.",
            }
        if len(concepts) > 1:
            step("Several possible meanings", ", ".join(a[1] for a in concepts))
            return {**out, "status": "ambiguous", "choices": [x[1] for x in concepts]}
        uid, name, reach, generic, origin = concepts[0]
        out.update(concept=name, origin=origin, recipes=reach, generic=generic)
        step(
            "Matched a food" if name == food.lower() else "Followed an ingredient name",
            (f"{food} → " if name != food.lower() else "")
            + name
            + f" · {reach:,} recipes",
        )
        if intent == "compare":
            for term, candidates in [(food, concepts), (other, self.concept(other))]:
                if len(candidates) != 1:
                    step("Could not compare", f"Unclear food · {term}")
                    return {**out, "status": "ambiguous", "evidence": []}
                ident, title, _, _, _ = candidates[0]
                rows = self.query(
                    """MATCH (a:Concept {id:$id})-[s:PROFILE_CANDIDATE]->(p:FoodProfile)
                     -[e:MEASURED]->(n:Nutrient {id:$nid})
                     WHERE p.namespace STARTS WITH 'us.' AND e.per100g IS NOT NULL
                     RETURN p.name,p.namespace,p.nativeId,n.name,n.unit,e.per100g LIMIT 2""",
                    id=ident,
                    nid="fdc:" + METRICS[nutrient],
                )
                if len(rows) != 1:
                    step("Missing comparable data", f"{title} · {nutrient} unknown")
                    return {**out, "status": "incomplete", "evidence": []}
                profile, source, code, metric, unit, value = rows[0]
                out["evidence"].append(
                    {
                        "food": title,
                        "profile": profile,
                        "dataset": source,
                        "code": code,
                        "metric": metric,
                        "unit": unit,
                        "per_100g": value,
                    }
                )
                step(
                    f"{title} · proposed USDA match",
                    f"{profile} · {value:g} {unit} {nutrient} per 100 g",
                )
            if out["evidence"][0]["unit"] != out["evidence"][1]["unit"]:
                return {**out, "status": "incomplete", "evidence": []}
            out["limit"] = (
                "Reference comparison per 100 g. Proposed identities, no serving or personal health claims."
            )
        elif intent == "replace":
            rows = self.query(
                """MATCH (a:Concept {id:$id})<-[e:ALTERNATIVE]-(r:Recipe)-[f:ALTERNATIVE]->(b:Concept)
                WHERE e.position=f.position AND a.id<>b.id AND ($dish='' OR lower(r.name) CONTAINS $dish)
                AND NOT (b.origin IN ['corpus draft','model draft'])
                RETURN b.name,count(distinct r.id) AS n ORDER BY n DESC,b.name LIMIT 6""",
                id=uid,
                dish=dish,
            )
            step(
                "Checked alternatives on the same line",
                f"Recipe titles containing “{dish}”"
                if dish
                else "Across recipe titles",
            )
            out["limit"] = (
                "Explicit recipe alternatives only. Counts measure mentions, not equivalence, ratios or dietary safety."
            )
        elif intent == "pair":
            if not dish and reach > 30000:
                rows = self.query(
                    """MATCH (a:Concept {id:$id})-[e:COOKED_WITH]->(b:Concept)
                    WHERE NOT (b.origin IN ['corpus draft','model draft'])
                    RETURN b.name,e.recipes ORDER BY e.association DESC LIMIT 6""",
                    id=uid,
                )
                step("Checked saved pairings", "Ranked by association across recipes")
            else:
                rows = self.query(
                    """MATCH (a:Concept {id:$id})<-[:MENTIONS]-(r:Recipe)-[:MENTIONS]->(b:Concept)
                  WHERE a.id<>b.id AND ($dish='' OR lower(r.name) CONTAINS $dish)
                  AND NOT (b.origin IN ['corpus draft','model draft'])
                  RETURN b.name,count(distinct r.id) AS n ORDER BY n DESC,b.name LIMIT 6""",
                    id=uid,
                    dish=dish,
                )
                step(
                    "Checked ingredients used together",
                    f"Recipe titles containing “{dish}”" if dish else "Across recipes",
                )
            out["limit"] = "Co-occurrence only. No substitution or health evidence."
        else:
            step(
                "Checked the form",
                "General or ambiguous ingredient"
                if generic
                else f"Name source · {origin}",
            )
            out["limit"] = (
                "Name clue only. Confirm preparation before logging. No nutrition inferred."
            )
        if intent in ("replace", "pair"):
            out["evidence"] = [{"food": n, "recipes": v} for n, v in rows]
            if not rows:
                step("No matching examples", "No supported suggestion for this request")
                out["status"] = "no_evidence"
            else:
                step("Recipe evidence", " · ".join(f"{n} ({v:,})" for n, v in rows[:3]))
        return out
