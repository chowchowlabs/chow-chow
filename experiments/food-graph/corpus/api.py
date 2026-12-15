"""Read-only, bounded neighborhood and name queries for one local release."""

import html
import json
import re
import sqlite3
from functools import lru_cache
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

import duckdb
import ladybug
import numpy as np
from scipy import sparse

KINDS = {
    "web": "Recipe",
    "label": "Ingredient text",
    "survey": "USDA survey",
    "input": "USDA ingredient",
    "fdc": "USDA FDC",
}
FIELDS = "m.id,m.name,m.kind,m.ref,m.freq,m.url"
SEARCH_SIZE = 12
PAGE = 5


def brief(row):
    key, name, kind, ref, freq, url = row[:6]
    try:
        host = urlsplit(url).hostname if url else None
    except ValueError:
        host = None
    return {
        "id": key,
        "name": re.sub(r"<[^>]{1,160}>", "", html.unescape(name)) or name,
        "kind": kind,
        "type": KINDS[kind],
        "ref": ref,
        "freq": freq,
        "host": host,
    }


class Explorer:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.stats = json.loads((self.root / "stats.json").read_text())
        self.lock = Lock()
        self.node = lru_cache(maxsize=512)(self.node)
        self.raw = lru_cache(maxsize=512)(self.raw)
        self.inferred = lru_cache(maxsize=256)(self.inferred)
        self.db = ladybug.Database(
            self.root / "food.lbug",
            read_only=True,
            buffer_pool_size=1024**3,
            max_num_threads=4,
        )
        self.conn = ladybug.Connection(self.db, num_threads=2)
        self.index = duckdb.connect(str(self.root / "work.duckdb"), read_only=True)
        self.index.execute("SET threads=5; SET memory_limit='2GB'")
        self.features = sparse.load_npz(self.root / "features.npz")
        self.vocab = np.load(self.root / "terms.npy")
        self.ids = {int(x): i for i, x in enumerate(self.vocab)}
        self.terms = dict(
            self.index.execute(
                "SELECT id,label FROM labels WHERE freq>=?", [self.stats["min_lines"]]
            ).fetchall()
        )
        self.usda = sqlite3.connect(
            (self.root / "usda.sqlite").as_uri() + "?mode=ro&immutable=1",
            uri=True,
            check_same_thread=False,
        )

    def query(self, path, params):
        with self.lock:
            page = int(params.get("page", 0))
            if not 0 <= page <= self.stats["nodes"]:
                raise ValueError()
            if path == "/api/search":
                return self.search(
                    params.get("q", "").strip(), params.get("scope", "all"), page
                )
            key = int(params["id"])
            if key < 0 or key >= 500_000_000:
                raise ValueError()
            if path == "/api/raw":
                return self.raw(key, page)
            if path != "/api/node":
                raise ValueError()
            center = self.node(key)
            return {
                "center": center,
                "stats": self.stats,
                "inferred": self.inferred(key),
                "raw": self.raw(key, 0),
            }

    def search(self, q, scope, page):
        if not 1 <= len(q) <= 180 or scope not in ("all", "web", "label", "usda"):
            raise ValueError()
        # Match the same normalization used by the import. Bind user input as values.
        rows = self.index.execute(
            """
          WITH found AS (
            SELECT id,kind,term,freq,clean(?) AS needle FROM lookup
            WHERE (length(clean(?))>0 AND contains(term,clean(?)))
              AND (?='all' OR kind=? OR (?='usda' AND kind IN ('input','survey','fdc')))
            ORDER BY term=needle DESC, starts_with(term,needle) DESC,
                     CASE kind WHEN 'label' THEN 0 WHEN 'web' THEN 2 ELSE 1 END,
                     length(term),freq DESC,id LIMIT ? OFFSET ?
          ) SELECT n.id,n.name,n.kind,n.ref,n.freq,n.url FROM found f JOIN nodes n USING(id)
          ORDER BY f.term=f.needle DESC,starts_with(f.term,f.needle) DESC,
                   CASE f.kind WHEN 'label' THEN 0 WHEN 'web' THEN 2 ELSE 1 END,
                   length(f.term),f.freq DESC,n.id
          """,
            [q, q, q, scope, scope, scope, SEARCH_SIZE + 1, SEARCH_SIZE * page],
        ).fetchall()
        return {
            "items": [brief(r) for r in rows[:SEARCH_SIZE]],
            "more": len(rows) > SEARCH_SIZE,
        }

    def cypher(self, query, key):
        return self.conn.execute(query, {"id": key}).get_all()

    def node(self, key):
        rows = self.cypher("MATCH (m:Food) WHERE m.id=$id RETURN " + FIELDS, key)
        if not rows:
            raise KeyError(key)
        return brief(rows[0])

    def raw(self, key, page):
        center = self.node(key)
        # Each occurrence is a distinct assertion. CITES is limited to the
        # USDA snapshot and never links recipe text directly to nutrients.
        rows = []
        incoming = center["kind"] == "label"
        if incoming or center["kind"] == "web":
            pattern = (
                "(n:Food)<-[r:CONTAINS]-(m:Food)"
                if incoming
                else "(n:Food)-[r:CONTAINS]->(m:Food)"
            )
            order = "m.id,r.pos" if incoming else "r.pos"
            rows = self.cypher(
                f"MATCH {pattern} WHERE n.id=$id RETURN {FIELDS},"
                f"r.raw,r.qty,r.qtyMax,r.unit,r.pos ORDER BY {order} "
                f"SKIP {page * PAGE} LIMIT {PAGE + 1}",
                key,
            )
            rows = [r + [incoming, "CONTAINS", None] for r in rows]
        else:
            # Undirected path traversal can reverse the matched relationship.
            # Query both directions explicitly to preserve the source assertion.
            for table in ("CITES", "CONTAINS"):
                fields = (
                    "NULL,NULL,NULL,NULL,NULL,r.nutrientCount"
                    if table == "CITES"
                    else "r.raw,r.qty,r.qtyMax,r.unit,r.pos,NULL"
                )
                for reverse in (False, True):
                    pattern = (
                        f"(n:Food)<-[r:{table}]-(m:Food)"
                        if reverse
                        else f"(n:Food)-[r:{table}]->(m:Food)"
                    )
                    values = self.cypher(
                        f"MATCH {pattern} WHERE n.id=$id RETURN {FIELDS}," + fields, key
                    )
                    rows.extend(r[:11] + [reverse, table, r[11]] for r in values)
            rows.sort(key=lambda r: (r[11], r[10] or 0, r[0]))
            rows = rows[page * PAGE : page * PAGE + PAGE + 1]
        result = []
        for r in rows[:PAGE]:
            item = brief(r)
            raw, qty, high, unit, pos, reverse = r[6:12]
            if r[12] == "CITES":
                reason = f"USDA cites this FoodData Central record for {r[13]} nutrient entries."
                relation = "Cited by" if reverse else "Cites"
            else:
                relation = "Used in" if reverse else "Contains"
                wording = html.unescape(raw or "Unspecified")
                amount = "Amount not reported" if qty is None else f"{qty:g}"
                if qty is not None and high is not None and high != qty:
                    amount += f"–{high:g}"
                if qty is not None and unit:
                    amount += " " + unit
                reason = f"Line {pos} · “{wording}” · {amount}"
            result.append({"node": item, "relation": relation, "why": reason})
        return {"items": result, "more": len(rows) > PAGE}

    def examples(self, key, other):
        weights = (
            self.features[self.ids[key]]
            .multiply(self.features[self.ids[other]])
            .tocsr()
        )
        top = weights.indices[np.argsort(-weights.data)[:4]]
        return ", ".join(self.terms[self.vocab[j]] for j in top)

    def inferred(self, key):
        center = self.node(key)
        groups = {}
        for table, columns in [
            ("ALIAS_HINT", "r.support,r.example,r.exampleId"),
            ("CONTEXT", "r.score,r.shared"),
            ("NAME_MATCH", "r.method"),
            ("FORM_OF", "r.method"),
        ]:
            rows = self.cypher(
                f"MATCH (n:Food)-[r:{table}]-(m:Food) WHERE n.id=$id "
                f"RETURN {FIELDS},{columns}",
                key,
            )
            for row in rows:
                other = brief(row)
                evidence = groups.setdefault(
                    other["id"], {"node": other, "reasons": [], "rank": 0}
                )
                value = row[6]
                if table == "ALIAS_HINT":
                    text = (
                        f"{value:,} recipe records pair these names. Both orders occur in the archive. "
                        f"Example from {self.node(row[8])['name']} · “{html.unescape(row[7])}”"
                    )
                    title = "Paired wording"
                    priority = 5 + value
                elif table == "CONTEXT":
                    similar = self.examples(key, other["id"])
                    text = (
                        f"Cosine similarity {value:.3f}. Both appear alongside {row[7]:,} other "
                        f"ingredient labels. Strongest shared signals include {similar}. "
                        "Similar context alone cannot establish identity or nutrient values."
                    )
                    title = "Similar context"
                    priority = 2 + value
                elif table == "FORM_OF":
                    text = "Names match after normalizing Unicode, letter case, spacing and punctuation."
                    title = "Spelling form"
                    priority = 1.5
                elif value == "recipe title":
                    text = "The recipe title matches this ingredient text after formatting is normalized. The recipe is one possible preparation."
                    title = "Title match"
                    priority = 1
                elif value == "USDA alternate description":
                    usda = other if other["kind"] == "survey" else center
                    alt = self.usda.execute(
                        "SELECT other_names FROM foods WHERE food_code=?",
                        (usda["ref"],),
                    ).fetchone()[0]
                    text = f"USDA survey food {usda['ref']} lists this text among its alternate descriptions · {alt}. This may be a component or a broad category. It does not establish identity."
                    title = "Description match"
                    priority = 1.75
                else:
                    text = "The ingredient text matches a USDA name after formatting is normalized. Preparation, brand and portion are unverified."
                    title = "USDA name"
                    priority = 3
                if priority > evidence["rank"]:
                    evidence.update(rank=priority, relation=title)
                evidence["reasons"].append(
                    {
                        "title": title,
                        "why": text,
                        "source": row[8] if table == "ALIAS_HINT" else None,
                    }
                )
        return sorted(
            groups.values(),
            key=lambda e: (-e["rank"], -e["node"]["freq"], e["node"]["id"]),
        )
