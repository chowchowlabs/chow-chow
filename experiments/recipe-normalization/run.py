"""CPU-only normalization against the frozen food evidence snapshot."""

import argparse
import hashlib
import json
import time
from pathlib import Path

import duckdb

HERE = Path(__file__).resolve().parent
STAGES = [
    "Source-coded or approved",
    "+ Literal reference name",
    "+ Normalized names and source aliases",
    "+ Multilingual seed vocabulary",
    "+ Cleaned qualifiers and unit remnants",
    "+ Reference families (search only)",
    "+ Multilingual concept links (search only)",
    "One direct candidate or approved",
    "Explicit mass and wording check",
    "+ Unambiguous reference portions",
    "+ Screened recipe weight estimates",
    "All six nutrients and usable mass",
]


def check(db, query, message):
    if db.execute(query).fetchone()[0]:
        raise ValueError(message)


def build(db, snapshot, vocabulary):
    db.execute("ATTACH '" + str(snapshot).replace("'", "''") + "' AS src (READ_ONLY)")
    db.execute("SET enable_external_access=false")
    db.execute("CREATE TEMP TABLE seeds(fdc_id BIGINT, aliases VARCHAR)")
    db.executemany("INSERT INTO seeds VALUES (?,?)", vocabulary)
    check(
        db,
        """SELECT count(*) FROM seeds ANTI JOIN src.listings
          ON id=400000000+fdc_id AND kind='fdc'""",
        "Missing FDC vocabulary reference",
    )
    check(
        db,
        """SELECT count(*) FROM src.accepted a LEFT JOIN src.interpreted i USING(parent,pos)
        WHERE a.raw IS DISTINCT FROM i.raw OR a.grams IS NULL OR NOT isfinite(a.grams)
        OR a.grams<=0 OR a.target IS NULL OR i.parent IS NULL""",
        "Invalid source decision",
    )
    check(
        db,
        """SELECT count(*) FROM
          (SELECT parent,pos FROM src.interpreted GROUP BY ALL HAVING count(*)<>1 OR parent IS NULL OR pos IS NULL)""",
        "Non-unique or empty recipe position",
    )
    for name in ["catalog", "lines", "coverage"]:
        start = time.monotonic()
        print(f"Starting {name}", flush=True)
        db.execute((HERE / f"{name}.sql").read_text())
        if name == "catalog":
            check(
                db,
                """SELECT count(*) FROM metric_codes m LEFT JOIN src.dictionary d USING(nid)
                  WHERE d.unit IS DISTINCT FROM m.u""",
                "Missing or inconsistent nutrient units",
            )
        print(f"{name} {time.monotonic() - start:.1f}s", flush=True)
    check(
        db,
        """SELECT (SELECT count(*) FROM src.interpreted)<>(SELECT count(*) FROM lines)
          OR (SELECT count(*) FROM src.recipes)<>(SELECT count(*) FROM recipes)
          OR (SELECT sum(n) FROM recipes)<>(SELECT count(*) FROM lines)
          OR (SELECT count(*) FROM experimental_batches)+(SELECT count(*) FROM batch_flags)<>(SELECT count(*) FROM recipes WHERE six_count=n)
          OR (SELECT sum(occurrences) FROM review_queue)<>(SELECT count(*) FROM lines WHERE NOT six)
          OR (SELECT count(*) FROM lines WHERE first_pass>=5 AND target IS NOT NULL)>0
          OR (SELECT count(*) FROM lines WHERE mass_g IS NOT NULL AND (mass_g<=0 OR NOT isfinite(mass_g)))>0""",
        "Coverage reconciliation failed",
    )
    db.execute("CREATE TABLE sources AS FROM src.datasets")
    db.execute("CREATE TABLE passes(stage INTEGER, name VARCHAR)")
    db.executemany("INSERT INTO passes VALUES (?,?)", list(enumerate(STAGES, 1)))
    db.execute("DETACH src")


def report(db):
    rows = db.execute("SELECT * FROM coverage ORDER BY cohort,stage").fetchall()
    out = [
        "# Offline recipe normalization",
        "",
        "Counts include every original position. A whole recipe must pass on every line. The first seven rows measure candidate coverage. The next rows narrow to one candidate, add weight sources, then require all six nutrients. All matches and amounts are experimental.",
        "",
    ]
    assigned, labels, normalized, simplified = db.execute(
        "SELECT * FROM reduction"
    ).fetchone()
    out += [
        "## Distinct ingredient labels",
        "",
        f"The input assigns labels to {assigned:,} positions. There are {labels:,} distinct input labels, {normalized:,} nonempty normalized forms and {simplified:,} nonempty simplified forms. Matching uses both forms and preserves the originals.",
        "",
    ]
    for key in ["ALL", "web"]:
        group = [r for r in rows if r[0] == key]
        if not group:
            continue
        out += [
            "## All sources" if key == "ALL" else "## Web recipes only",
            "",
            f"{group[0][2]:,} lines in {group[0][3]:,} recipes",
            "",
            "| Pass | Lines | % | Whole recipes | % |",
            "|---|---:|---:|---:|---:|",
        ]
        for _, step, lines, recipes, n, r in group:
            out.append(
                f"| {STAGES[step - 1]} | {n:,} | {100 * n / lines:.2f} | {r:,} | {100 * r / recipes:.3f} |"
            )
        out.append("")
    batches, flagged = db.execute(
        "SELECT (SELECT count(*) FROM experimental_batches),(SELECT count(*) FROM batch_flags)"
    ).fetchone()
    out += [
        "## Batch screening",
        "",
        f"Of the complete six-nutrient recipes, {flagged:,} have repeated ingredient text or an ingredient above 10 kg. That leaves {batches:,} experimental batch totals across all sources.",
        "",
    ]
    out += ["## Remaining gaps", "", "| Reason | Lines |", "|---|---:|"]
    for reason, n in db.execute(
        "SELECT reason,sum(occurrences) FROM review_queue GROUP BY reason ORDER BY 2 DESC,1"
    ).fetchall():
        out.append(f"| {reason} | {n:,} |")
    out += [
        "",
        "## Recipe length",
        "",
        "| Ingredient positions | Recipes | All six nutrients and mass on every line |",
        "|---|---:|---:|",
    ]
    for (
        size,
        total,
        count,
    ) in db.execute("""SELECT least(n,5) AS size_band,count(*),countif(six_count=n)
           FROM recipes GROUP BY size_band ORDER BY size_band""").fetchall():
        out.append(f"| {size}{'+' if size == 5 else ''} | {total:,} | {count:,} |")
    out += [
        "",
        "Counts measure coverage, not correctness. A batch can still contain duplicated source lines, a wrong food match or an unreliable serving assumption. No recipe is certified by this run.",
        "",
    ]
    return "\n".join(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--threads", type=int, default=6)
    parser.add_argument("--memory", default="8GB")
    args = parser.parse_args()
    source = args.snapshot.resolve(strict=True)
    args.output.mkdir(parents=True, exist_ok=False)
    dest = args.output / "normalization.duckdb"
    with duckdb.connect(
        str(dest),
        config={
            "threads": args.threads,
            "memory_limit": args.memory,
            "preserve_insertion_order": False,
            "autoinstall_known_extensions": False,
            "autoload_known_extensions": False,
        },
    ) as db:
        seed = (HERE / "vocabulary.tsv").read_text().splitlines()[1:]
        build(db, source, [line.split("\t") for line in seed])
        result = report(db)
        print(result)
        (args.output / "coverage.md").write_text(result)
        with source.open("rb") as handle:
            snapshot_sha = hashlib.file_digest(handle, "sha256").hexdigest()
        meta = {
            "snapshot_sha256": snapshot_sha,
            "threads": args.threads,
            "memory": args.memory,
            "count_columns": [
                "cohort",
                "stage",
                "line_total",
                "recipe_total",
                "line_count",
                "recipe_count",
            ],
            "duckdb": duckdb.__version__,
            "passes": STAGES,
            "inputs": db.execute(
                "SELECT src,sha256 FROM sources ORDER BY src"
            ).fetchall(),
            "code": {
                f.name: hashlib.sha256(f.read_bytes()).hexdigest()
                for f in [
                    HERE / "run.py",
                    HERE / "vocabulary.tsv",
                    *sorted(HERE.glob("*.sql")),
                ]
            },
            "counts": db.execute(
                "SELECT * FROM coverage ORDER BY cohort,stage"
            ).fetchall(),
        }
        (args.output / "manifest.json").write_text(json.dumps(meta, indent=2) + "\n")


if __name__ == "__main__":
    main()
