"""Independent local embedding and context probe. Numbers are clues, never authority for a merge."""

import json
import sys
from pathlib import Path
from urllib.request import Request, urlopen

import duckdb
import numpy as np


def embed(words):
    req = Request(
        "http://127.0.0.1:11434/api/embed",
        headers={"Content-Type": "application/json"},
        data=json.dumps(
            {"model": "embeddinggemma", "input": words, "truncate": False}
        ).encode(),
    )
    with urlopen(req, timeout=120) as r:
        vectors = np.asarray(json.load(r)["embeddings"])
    if len(vectors) != len(words) or not np.isfinite(vectors).all():
        raise ValueError("Bad embedding")
    return vectors / np.linalg.norm(vectors, axis=1, keepdims=True)


def probe(root):
    archive = Path(json.loads((root / "inputs.json").read_text())["archive"])
    db = duckdb.connect(str(archive / "work.duckdb"), read_only=True)
    context = db.read_parquet(str(archive / "context.parquet"))
    db.register("edges", context)
    rows = db.execute(
        """SELECT x,y,a.label,b.label,support FROM hints JOIN labels a ON x=a.id JOIN labels b ON y=b.id ORDER BY x,y"""
    ).fetchall()
    # Also test contextual near-neighbors which have no parenthetical link.
    rows += db.execute("""WITH pool AS (SELECT x id FROM hints UNION SELECT y FROM hints)
       SELECT a.id,b.id,a.label,b.label,0 FROM edges e JOIN labels a ON e.a_id=a.id JOIN labels b ON e.b_id=b.id
       SEMI JOIN pool ON pool.id=a.id OR pool.id=b.id ANTI JOIN hints h ON h.x=least(a.id,b.id) AND h.y=greatest(a.id,b.id)
       QUALIFY row_number() OVER(PARTITION BY a.id ORDER BY score DESC,b.id)=1 ORDER BY a.id LIMIT 350""").fetchall()
    words = sorted(
        {word for row in rows for word in row[2:4]}
        | {
            "healthy",
            "haldi",
            "turmeric powder",
            "jeera powder",
            "fresh turmeric",
            "catsup",
            "ketchup",
            "ground turmeric",
            "mustard",
            "salt",
            "sugar",
        }
    )
    vectors = np.vstack([embed(words[i : i + 64]) for i in range(0, len(words), 64)])
    lookup = dict(zip(words, vectors))
    pairs = {
        (a, b): s
        for a, b, s in db.execute("SELECT a_id,b_id,score FROM edges").fetchall()
    }
    out = [
        {
            "a": a,
            "b": b,
            "left": l,
            "right": r,
            "support": s,
            "cosine": float(lookup[l] @ lookup[r]),
            "context": pairs.get((min(a, b), max(a, b))),
        }
        for a, b, l, r, s in rows
    ]
    (root / "embedding-probe.json").write_text(json.dumps(out, ensure_ascii=False))
    for a, b in [
        ("haldi", "turmeric powder"),
        ("healthy", "turmeric powder"),
        ("haldi", "jeera powder"),
        ("fresh turmeric", "turmeric powder"),
        ("ground turmeric", "turmeric powder"),
        ("ketchup", "catsup"),
        ("ketchup", "mustard"),
        ("salt", "sugar"),
    ]:
        print(a, b, round(float(lookup[a] @ lookup[b]), 3))
    for group in (True, False):
        values = [r["cosine"] for r in out if bool(r["support"]) == group]
        print(
            "Parenthetical hint",
            group,
            len(values),
            np.quantile(values, [0.1, 0.5, 0.9]),
        )
    db.close()


if __name__ == "__main__":
    probe(Path(sys.argv[1]))
