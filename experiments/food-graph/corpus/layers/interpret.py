"""L0 extensions and L1 occurrence-level interpretation with archived source keys."""

import json
from pathlib import Path

import orjson
from amounts import parse_lines
from common import init, insert, provenance, read_sqlite


def interpret(db, root, archive, release):
    manifest = json.loads((release / "manifest.json").read_text())
    if (
        manifest["release"]
        != json.loads((archive / "source.json").read_text())["release"]
    ):
        raise ValueError("Mismatched recipe releases")
    provenance(
        db,
        "recipes",
        "Web Data Commons, open recipes and Food Hero",
        "https://webdatacommons.org/structureddata/2024-12/stats/schema_org_subsets.html",
        release / "manifest.json",
        "Original publisher terms. Local research only.",
    )
    db.execute(
        """CREATE TABLE more_lines(parent BIGINT,pos INTEGER,raw VARCHAR,label VARCHAR,qty DOUBLE,qty_max DOUBLE,unit VARCHAR,grams DOUBLE,grams_max DOUBLE)"""
    )
    for p in sorted(release.glob("shard-*/catalog.sqlite3")):
        with read_sqlite(p) as src:
            shard = int(p.parent.name.split("-")[1])
            records = []
            lines = []
            for rid, kind, ref, name, url, eligible, lo, hi, items in src.execute(
                "SELECT id,source,source_id,title,url,recommendable,servings_min,servings_max,ingredients FROM recipe WHERE source!='web'"
            ):
                parent = shard * 1000000 + rid
                records.append(
                    (parent, name, kind, ref, url, 0, bool(eligible), lo, hi)
                )
                for pos, item in enumerate(orjson.loads(items), 1):
                    raw = item.get("raw") or ""
                    label = (
                        item.get("key")
                        or item.get("name")
                        or raw
                        or f"[unparsed {parent}/{pos}]"
                    )
                    lines.append(
                        (
                            parent,
                            pos,
                            raw,
                            label,
                            *(
                                item.get(k)
                                for k in [
                                    "quantity_min",
                                    "quantity_max",
                                    "unit",
                                    "grams_min",
                                    "grams_max",
                                ]
                            ),
                        )
                    )
                if len(lines) > 50000:
                    insert(db, "more_lines", lines)
                    lines.clear()
            insert(db, "more_lines", lines)
            insert(db, "extra", records)
    db.execute(
        "CREATE TEMP VIEW lines AS SELECT * FROM read_parquet('"
        + str(archive / "lines-*.parquet").replace("'", "''")
        + "') UNION ALL FROM more_lines"
    )
    parse_lines(db, root)
    db.execute(
        "CREATE TABLE parsed AS FROM read_parquet(?)", [str(root / "measures.parquet")]
    )
    # Preserve all source IDs. Only allocate a new ID if no existing label matches.
    db.execute("""
    CREATE TABLE new_labels AS
      WITH candidates AS (SELECT label FROM more_lines UNION ALL SELECT food FROM parsed WHERE food IS NOT NULL)
      SELECT 110000000 + row_number() OVER (ORDER BY label) id,label,count(*) freq
      FROM candidates ANTI JOIN raw.labels USING(label) GROUP BY label;
    INSERT INTO extra (id,name,kind,freq) SELECT id,label,'parsed',freq FROM new_labels;
    CREATE TEMP VIEW pool AS FROM raw.labels UNION ALL FROM new_labels;
    CREATE TABLE additional AS SELECT parent,p.id child,pos,raw,qty,qty_max,unit,grams,grams_max
      FROM more_lines m JOIN pool p USING(label);
    CREATE TABLE interpreted AS
      SELECT o.*,CASE WHEN m.basis='unresolved' THEN NULL ELSE coalesce(l.id,o.child) END food,
        m.container,m.size,m.size_unit,m.basis,m.declared_g
      FROM (FROM raw.occurrences UNION ALL FROM additional) o
      LEFT JOIN parsed m USING(parent,pos) LEFT JOIN pool l ON l.label=m.food;
    CREATE TABLE recipes AS SELECT id,name,ref,url,kind,servings,servings_max,eligible,
        lower(split_part(url,'/',3)) host FROM (
        SELECT * FROM raw.nodes WHERE kind='web' UNION ALL SELECT * FROM extra WHERE id<100000000);
    CREATE TABLE publishers AS SELECT id,host,CASE
      WHEN kind='Food Hero' OR host='foodhero.org' OR ends_with(host,'.foodhero.org') THEN 'Oregon State University · Food Hero'
      WHEN regexp_matches(host,'(^|[.])tamu.edu$') THEN 'Texas A&M University'
      WHEN ends_with(host,'.harvard.edu') THEN 'Harvard University'
      WHEN ends_with(host,'.unl.edu') THEN 'University of Nebraska–Lincoln'
      WHEN ends_with(host,'.illinois.edu') THEN 'University of Illinois'
      ELSE host END publisher FROM recipes WHERE kind='Food Hero' OR host='foodhero.org' OR ends_with(host,'.foodhero.org')
      OR regexp_matches(host,'[.](edu|ac[.]uk|edu[.]au|ac[.]in|edu[.]in|edu[.]ca)$');
    """)
    n = db.execute("select count(*) from interpreted").fetchone()[0]
    if (
        n != manifest["counts"]["ingredient_lines"]
        or db.execute("select count(*) from recipes").fetchone()[0]
        != manifest["counts"]["recipes"]
    ):
        raise ValueError("One-to-one recipe line coverage failed")
    if db.execute(
        "SELECT 1 FROM interpreted GROUP BY parent,pos HAVING count(*)<>1 LIMIT 1"
    ).fetchone():
        raise ValueError("Duplicate position in recipe")
    print(
        n,
        "lines",
        db.execute("select basis,count(*) from parsed group by basis").fetchall(),
        flush=True,
    )


if __name__ == "__main__":
    import sys

    root, archive, release, sources, aliases = (Path(p).resolve() for p in sys.argv[1:])
    interpret(init(root, archive, release, sources, aliases), root, archive, release)
