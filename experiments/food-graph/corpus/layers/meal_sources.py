"""L5 evidence adapters. The model never generates a nutrient or a gram conversion."""

import math
import re
from functools import lru_cache

METRICS = {
    "kcal": ("1008", "208"),
    "protein": ("1003", "203"),
    "fat": ("1004", "204"),
    "carbs": ("1005", "205"),
    "fiber": ("1079", "291"),
    "sodium": ("1093", "307"),
}
CODES = {
    prefix + pair[i]: k
    for k, pair in METRICS.items()
    for i, prefix in enumerate(["fdc:", "survey:"])
}


def norm(text):
    return re.sub(r"[\s,.;:‐‑–—-]+", " ", text.casefold()).strip()


class Sources:
    def __init__(self, graph):
        self.g = graph
        self.find = lru_cache(maxsize=180)(self.find)
        self.measure = lru_cache(maxsize=180)(self.measure)
        self.nutrients = lru_cache(maxsize=180)(self.nutrients)
        self.portions = lru_cache(maxsize=180)(self.portions)

    def types(self, term, unit):
        if (
            unit not in ("cup", "tsp", "tbsp")
            or " " in term
            or not re.fullmatch("[a-z]+", term)
        ):
            return []
        return [
            t
            for (t,) in self.g.sql(
                """SELECT t.term FROM learned l JOIN terms t ON t.id=l.food
            WHERE l.unit=? AND ends_with(t.term,' '||?) AND l.hosts>=10 AND length(t.term)<40 ORDER BY l.hosts DESC,t.term LIMIT 5""",
                unit,
                term,
            )
        ]

    def suggestions(self, term):
        title = re.sub("^(homemade|my|restaurant) ", "", term)
        if len(title) < 4:
            return []
        return self.g.sql(
            """WITH dishes AS (SELECT id,host FROM recipes WHERE norm(name)=? AND host<>'' ORDER BY id LIMIT 1000)
          SELECT t.term,count(DISTINCT host) n FROM dishes d JOIN interpreted i ON d.id=i.parent JOIN terms t ON t.id=i.food
          WHERE length(t.term) BETWEEN 3 AND 35 GROUP BY t.term HAVING count(DISTINCT host)>=5 ORDER BY n DESC,t.term LIMIT 5""",
            title,
        )

    def find(self, term):
        if re.fullmatch(r"\d{8}|\d{12,14}", term):
            rows = self.g.sql(
                """SELECT l.id,l.name,p.src,p.observed,p.package,p.serving,p.unit,
              exists(SELECT 1 FROM basis_alerts a WHERE a.gtin=p.gtin)
              FROM products p JOIN listings l ON p.id=l.id
              WHERE p.gtin=gtin14(?) AND p.src='branded' AND p.retired IS NULL
              ORDER BY observed DESC NULLS LAST,p.id DESC LIMIT 5""",
                term,
            )
            return [
                {
                    "id": i,
                    "name": n,
                    "kind": src,
                    "details": f"{date} · {pack or 'size unspecified'}",
                    "serving": g if u == "g" else None,
                    "alert": alert,
                }
                for i, n, src, date, pack, g, u, alert in rows
            ]
        words = re.findall(r"[^\W_]+", norm(term))
        if not words or len(words) > 14:
            return []
        recipes = self.g.sql(
            """SELECT id,name,kind FROM recipes WHERE kind IN ('starter','Avocado kitchen') AND norm(name)=?""",
            norm(term),
        )
        if recipes:
            return [{"id": i, "name": n, "kind": k} for i, n, k in recipes]
        # Rank candidates using whole words. Every model-selected profile is visible for confirmation.
        patterns = [
            r"\b"
            + re.escape(w.removesuffix("s") if len(w) > 4 and w.endswith("s") else w)
            + r"s?\b"
            for w in words
        ]
        where = " AND ".join("regexp_matches(term,?)" for _ in patterns)
        rows = self.g.sql(
            """WITH pool AS (SELECT id,name,kind,term FROM listings WHERE kind IN ('survey','fdc')
            AND """
            + where
            + """ UNION ALL SELECT l.id,l.name,l.kind,l.term FROM proxies p JOIN listings l ON l.id=400000000+p.fdc WHERE norm(p.term)=?)
            SELECT DISTINCT id,name,kind,term FROM pool ORDER BY (term=?) DESC,
              (norm(split_part(name,',',1))=?) DESC,
              regexp_matches(term,'(no added fat|raw|hard boiled)') DESC,
              regexp_matches(term,'(self rising|fortified|unspecified|nfs|ns as to|as ingredient|distribution program)') ASC,
              length(name),id LIMIT 8""",
            *patterns,
            norm(term),
            norm(term),
            words[-1],
        )

        # An exact food name outranks compounds such as honey mustard and banana peppers.
        def tokens(name):
            return sorted(
                w.removesuffix("s") if len(w) > 4 else w for w in norm(name).split()
            )

        exact = [r for r in rows if tokens(r[1]) == tokens(term)]
        return [{"id": i, "name": n, "kind": k} for i, n, k, _ in exact or rows]

    def wang_matches(self, term):
        # Include a distinct historical source. Never copy an index to a modern food.
        words = re.findall(r"[^\W_]+", norm(term))
        if not words or len(words) > 14 or term.isdigit():
            return []
        conditions = " AND ".join("regexp_matches(norm(description),?)" for _ in words)
        rows = self.g.sql(
            """SELECT code,description FROM wang WHERE status='reproduced'
          AND norm(description)=norm(survey_name) AND isfinite(fii) AND """
            + conditions
            + """
          ORDER BY (norm(description)=?) DESC,length(description),code LIMIT 5""",
            *(r"\b" + re.escape(w) + r"\b" for w in words),
            norm(term),
        )
        return [
            {
                "id": 600000000 + c,
                "name": n,
                "kind": "USDA 2017–18",
                "details": "USDA 2017–18 · Wang S1",
            }
            for c, n in rows
        ]

    def measure(self, term, unit):
        matches = self.g.sql(
            """SELECT l.food FROM learned l JOIN terms t ON t.id=l.food WHERE t.term=? AND l.unit=?""",
            norm(term),
            unit,
        )
        if len(matches) != 1:
            return None
        key = matches[0][0]
        weights = self.g.paths(
            """MATCH (a:Food)-[r:LEARNED_MASS]->(u:Unit) WHERE a.id=$id
          RETURN u.id,r.grams,r.p10,r.p90,r.hosts,r.lines,r.exampleId""",
            key,
        )
        for label, median, low, high, websites, lines, example in weights:
            if label == unit and 0 < low <= median <= high:
                return {
                    "id": key,
                    "median": median,
                    "low": low,
                    "high": high,
                    "sites": websites,
                    "lines": lines,
                    "example": example,
                }
        return None

    def portions(self, key):
        return [
            (d, g)
            for d, g in self.g.sql(
                """SELECT DISTINCT description,grams FROM portions WHERE food=? AND grams>0 AND isfinite(grams)
            AND description IS NOT NULL AND lower(description) NOT LIKE '%not specified%' ORDER BY length(description),description LIMIT 24""",
                key,
            )
        ]

    def nutrients(self, key):
        if key < 100000000:
            rows = self.g.paths(
                """MATCH (a:Food)-[r:BATCH_NUTRIENT]->(n:Nutrient) WHERE a.id=$id RETURN n.id,r.perServing""",
                key,
            )
        else:
            rows = self.g.paths(
                """MATCH (a:Food)-[r:HAS_NUTRIENT]->(n:Nutrient) WHERE a.id=$id RETURN n.id,r.per100g""",
                key,
            )
        # FDC Foundation also uses separate general/specific Atwater energy fields.
        for field in ("fdc:2048", "fdc:2047"):
            if not any(nid == "fdc:1008" for nid, _ in rows):
                rows = rows + [("fdc:1008", v) for k, v in rows if k == field]
        values = {}
        for nid, value in rows:
            if nid in CODES:
                values.setdefault(CODES[nid], set()).add(value)
        result = {
            k: next(iter(v))
            for k, v in values.items()
            if len(v) == 1
            and None not in v
            and all(math.isfinite(x) and x >= 0 for x in v)
        }

        if 600000000 <= key < 700000000:
            scores = self.g.sql(
                """SELECT fii FROM wang WHERE code=? AND status='reproduced'
                AND norm(description)=norm(survey_name) AND isfinite(fii)""",
                key - 600000000,
            )
            if len(scores) == 1:
                result["fii"] = scores[0][0]
        return result

    def composition(self, key):
        if key < 100000000:
            return [
                {"raw": raw, "id": i}
                for raw, i in self.g.sql(
                    """SELECT i.raw,a.target FROM interpreted i
               LEFT JOIN accepted a USING(parent,pos) WHERE i.parent=? ORDER BY i.pos""",
                    key,
                )
            ]
        if 200000000 <= key < 300000000:
            return [
                {"raw": f"{g:g} g {n}", "id": i}
                for i, n, g in self.g.paths(
                    """MATCH (a:Food)-[r:CONTAINS]->(b:Food) WHERE a.id=$id RETURN b.id,b.name,r.grams ORDER BY r.pos LIMIT 30""",
                    key,
                )
                if g is not None
            ]
        return []
