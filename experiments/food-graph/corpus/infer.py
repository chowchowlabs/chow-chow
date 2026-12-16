"""Generate reversible matches. No raw node is rewritten, merged, or assigned nutrients."""

import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
from prepare import SURVEY, connect
from scipy import sparse
from sparse_dot_topn import sp_matmul_topn

MIN_LINES = 50
TOP_K = 8


def context(db):
    # Fit this stage only on distinct recipe/label pairs. No USDA names, text,
    # curated mappings, or parenthetical hints are features of this model.
    ids = db.execute(
        "SELECT id FROM labels WHERE freq>=? ORDER BY id", [MIN_LINES]
    ).fetchnumpy()["id"]
    pairs = db.execute(
        """SELECT DISTINCT parent,child FROM occurrences
        JOIN labels ON child=id WHERE freq>=?""",
        [MIN_LINES],
    ).fetchnumpy()
    parents, row = np.unique(pairs["parent"], return_inverse=True)
    col = np.searchsorted(ids, pairs["child"])
    x = sparse.csr_matrix(
        (np.ones(len(row), dtype=np.float32), (row, col)),
        shape=(len(parents), len(ids)),
    )
    co = (x.T @ x).tocsr()
    df = co.diagonal()
    co.setdiag(0)
    co.data[co.data < 2] = 0
    co.eliminate_zeros()
    co.data *= np.log((1 + len(parents)) / (1 + df[co.indices]))
    norms = np.sqrt(co.multiply(co).sum(axis=1)).A1
    co.data /= np.repeat(np.maximum(norms, 1e-12), np.diff(co.indptr))
    sim = sp_matmul_topn(
        co, co.T.tocsr(), top_n=TOP_K + 1, threshold=0.15, sort=True, n_threads=6
    )
    rows = np.repeat(np.arange(len(ids)), np.diff(sim.indptr))
    valid = rows != sim.indices
    a, b, s = rows[valid], sim.indices[valid], sim.data[valid]
    # Require evidence from several neighbors, not one dominant ingredient.
    flags = co.copy()
    flags.data[:] = 1
    shared = np.empty(len(a), dtype=np.int64)
    for i in range(0, len(a), 1000):
        block = slice(i, i + 1000)
        shared[block] = flags[a[block]].multiply(flags[b[block]]).sum(axis=1).A1
    keep = shared >= 5
    directed = pa.table(
        {
            "a": ids[a[keep]],
            "b": ids[b[keep]],
            "score": s[keep].astype("float64"),
            "shared": shared[keep],
        }
    )
    db.register("directed", directed)
    db.execute("""COPY (SELECT least(a,b) a_id, greatest(a,b) b_id, max(score) AS score,
        max(shared) AS shared FROM directed GROUP BY 1,2)
        TO 'context.parquet' (FORMAT PARQUET)""")
    # Retain top shared features for the viewer to explain each cosine score.
    co.sort_indices()
    sparse.save_npz("features.npz", co, compressed=False)
    np.save("terms.npy", ids)
    print("Context vocabulary", len(ids), "co-occurring pairs", co.nnz, flush=True)


def names(db):
    db.execute(r"""
    CREATE OR REPLACE MACRO clean(s) AS
        trim(regexp_replace(lower(nfc_normalize(s)), '[\s,.;:‐‑–—-]+', ' ', 'g'));
    CREATE OR REPLACE TABLE lookup AS SELECT id,kind,clean(name) term,freq FROM nodes;
    CREATE OR REPLACE TABLE preferred AS
        SELECT term, first(id ORDER BY freq DESC,id) id, max(freq) freq
        FROM lookup WHERE kind='label' AND length(term)>=2 GROUP BY term;
    COPY (SELECT a.id,b.id AS target,'spacing, case or punctuation' AS method
          FROM lookup a JOIN preferred b USING(term)
          WHERE a.kind='label' AND a.id<>b.id)
          TO 'forms.parquet' (FORMAT PARQUET);
    """)
    db.execute(f"""
    CREATE OR REPLACE TABLE alternatives AS
        SELECT DISTINCT {SURVEY}+food_code AS id, clean(alt) AS term
        FROM foods, unnest(string_split(other_names,';')) t(alt)
        WHERE length(clean(alt))>=3;
    COPY (
        SELECT a.id,b.id AS target, 'recipe title' AS method FROM lookup a
        JOIN preferred b USING(term) WHERE a.kind='web'
        UNION ALL SELECT b.id,a.id, 'USDA name' FROM lookup a
        JOIN preferred b USING(term) WHERE a.kind IN ('survey','input','fdc')
        UNION ALL SELECT b.id,a.id, 'USDA alternate description' FROM alternatives a
        JOIN preferred b USING(term) JOIN lookup l ON l.id=a.id WHERE a.term<>l.term
    ) TO 'names.parquet' (FORMAT PARQUET);
    """)
    # Require both A (B) and B (A) plus a similar recipe neighborhood.
    # Even reciprocal parentheticals are hints, not verified synonyms.
    db.execute(r"""
    CREATE OR REPLACE TABLE hints AS
    WITH phrases AS (
      SELECT id,clean(split_part(label,'(',1)) lhs,
             clean(regexp_extract(label,'\(([^()]+)\)$',1)) rhs
      FROM labels WHERE regexp_full_match(label,'[^()]{2,42}\([^()]{2,42}\)')
    ), candidates AS (
      SELECT p.id, a.id lead_id, least(a.id,b.id) x, greatest(a.id,b.id) y
      FROM phrases p JOIN preferred a ON p.lhs=a.term JOIN preferred b ON p.rhs=b.term
      WHERE a.id<>b.id AND least(a.freq,b.freq)>=10
        AND p.rhs NOT IN ('optional','to taste','fresh','chopped','divided','or more','large','small','medium')
    )
    SELECT x,y,count(distinct parent) support,
           first(raw ORDER BY length(raw),raw,parent) AS example,
           first(parent ORDER BY length(raw),raw,parent) AS example_id
    FROM candidates JOIN occurrences ON candidates.id=child
    JOIN 'context.parquet' c ON candidates.x=c.a_id AND candidates.y=c.b_id
    GROUP BY x,y HAVING count(DISTINCT lead_id)=2;
    COPY hints TO 'hints.parquet' (FORMAT PARQUET);
    """)


def report(db):
    stats = json.loads(Path("source.json").read_text())
    for table in [
        "nodes",
        "composition",
        "citations",
        "forms",
        "names",
        "context",
        "hints",
    ]:
        stats[table] = pq.ParquetFile(table + ".parquet").metadata.num_rows
    stats["kinds"] = dict(
        db.execute("SELECT kind,count(*) FROM nodes GROUP BY kind").fetchall()
    )
    stats["methods"] = dict(
        db.execute(
            "SELECT method,count(*) FROM 'names.parquet' GROUP BY method"
        ).fetchall()
    )
    stats["inferred"] = sum(stats[k] for k in ("forms", "names", "context", "hints"))
    stats["vocabulary"] = len(np.load("terms.npy"))
    stats["min_lines"] = MIN_LINES
    stats["top_k"] = TOP_K
    # USDA alternate descriptions are a noisy cross-check, not synonym gold labels.
    db.execute(f"""CREATE OR REPLACE TEMP VIEW checks AS
      SELECT DISTINCT least(x.id,y.id) AS a, greatest(x.id,y.id) AS b
      FROM alternatives alt JOIN lookup m ON m.id=alt.id
      JOIN preferred x ON x.term=alt.term JOIN preferred y ON y.term=m.term
      WHERE x.id<>y.id AND least(x.freq,y.freq)>={MIN_LINES}""")
    stats["crosscheck"] = db.execute("""SELECT count(*),count(score) FROM checks
      LEFT JOIN 'context.parquet' c ON c.a_id=a AND c.b_id=b""").fetchone()
    Path("stats.json").write_text(json.dumps(stats, indent=2))
    print(stats, flush=True)


if __name__ == "__main__":
    os.chdir(sys.argv[1])
    start = time.monotonic()
    db = connect()
    context(db)
    print("Context", time.monotonic() - start, flush=True)
    names(db)
    report(db)
    print("Total seconds", time.monotonic() - start)
