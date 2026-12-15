"""Bulk publish to a private copy. Verify the graph before exposing it to the read-only viewer."""

import json
import re
import shutil
import tempfile
import time
from pathlib import Path

import ladybug


def build(db, root, archive, **_):
    if (root / "food.lbug").exists():
        raise FileExistsError("Graph already published")
    start = time.monotonic()
    counts = {}
    with tempfile.TemporaryDirectory(dir=root) as temp:
        base = Path(temp)
        path = base / "food.lbug"
        shutil.copyfile(archive / "food.lbug", path)
        with ladybug.Database(
            str(path), buffer_pool_size=10 * 1024**3, max_num_threads=6
        ) as graph:
            c = ladybug.Connection(graph)

            def bulk(name, cols, sql, left="Food", right="Food", append=False):
                if not re.fullmatch("[a-zA-Z_]+", name):
                    raise ValueError(name)
                pattern = f"(:{left})-[r:{name}]->(:{right})" if left else f"(r:{name})"

                def count():
                    return c.execute(
                        "MATCH " + pattern + " RETURN count(*)"
                    ).get_next()[0]

                before = count() if append else 0
                if not append:
                    ddl = (
                        f"REL TABLE {name}(FROM {left} TO {right}, "
                        if left
                        else f"NODE TABLE {name}("
                    )
                    c.execute("CREATE " + ddl + cols + ")")
                f = str(base / "batch.parquet").replace("'", "''")
                expected = db.execute(
                    f"COPY ({sql}) TO '{f}' (FORMAT parquet)"
                ).fetchone()[0]
                if expected:
                    c.execute(f"COPY {name} FROM '{f}'").get_all()
                n = count()
                if n != before + expected:
                    raise ValueError((name, n, before, expected))
                counts[name] = n
                print(name, n, round(time.monotonic() - start, 1), flush=True)
                (base / "batch.parquet").unlink()

            bulk("Food", "", "SELECT * FROM extra", None, append=True)
            bulk(
                "CONTAINS",
                "",
                """SELECT parent,child,pos,raw,qty,qty_max,unit,grams,grams_max,NULL::INTEGER,NULL::DOUBLE FROM additional
                UNION ALL SELECT 600000000::BIGINT+code,id,pos,label,NULL,NULL,'g',grams,grams,retention,moisture
                FROM historical JOIN ingredients17 USING(ndb,label)""",
                append=True,
            )
            for (rel,) in db.execute(
                "SELECT DISTINCT relation FROM links ORDER BY 1"
            ).fetchall():
                if not re.fullmatch("[A-Z_]+", rel):
                    raise ValueError(rel)
                bulk(
                    rel,
                    "method STRING, evidence STRING, support INT64, score DOUBLE",
                    f"SELECT a,b,method,evidence,support,score FROM links WHERE relation='{rel}'",
                )
            bulk(
                "INTERPRETED_AS",
                "pos INT32, raw STRING, container STRING, size DOUBLE, unit STRING, basis STRING, declaredGrams DOUBLE",
                "SELECT parent,food,pos,raw,container,size,size_unit,basis,declared_g FROM package_evidence WHERE food IS NOT NULL",
            )
            bulk(
                "Nutrient",
                "id STRING, name STRING, unit STRING, PRIMARY KEY(id)",
                "SELECT nid,title,unit FROM dictionary",
                None,
            )
            bulk(
                "Factor",
                "id INT64, name STRING, weight DOUBLE, referenceAmount DOUBLE, unit STRING, PRIMARY KEY(id)",
                "SELECT code::BIGINT,title,weight,reference_amount,unit FROM factors",
                None,
            )
            bulk(
                "CONTRIBUTES",
                "amount DOUBLE, term DOUBLE",
                "SELECT 600000000::BIGINT+s.code,f.code::BIGINT,amount,term FROM score_components s JOIN factors f USING(nid)",
                right="Factor",
            )
            bulk(
                "Study",
                "id STRING, name STRING, url STRING, PRIMARY KEY(id)",
                "SELECT 'Wang2025','Wang et al. Food Inflammation Index',origin FROM datasets WHERE src='mmc2.docx'",
                None,
            )
            bulk(
                "PUBLISHED_FII",
                "rawPer100g DOUBLE, ranking DOUBLE, comparison STRING",
                "SELECT 500000000::BIGINT+code,'Wang2025',fii,ranking,status FROM wang",
                right="Study",
            )
            bulk(
                "RECONSTRUCTED_FII",
                "inputBatch DOUBLE, agreements INT64, ingredients INT64",
                "SELECT parent,'Wang2025',reconstructed_batch,agreements::BIGINT,n FROM recipe_scores WHERE reconstructed_batch IS NOT NULL",
                right="Study",
            )
            bulk(
                "RESOLVED_TO",
                "pos INT32, grams DOUBLE, method STRING, raw STRING",
                "SELECT parent,target,pos,grams,method,raw FROM accepted",
            )
            bulk(
                "BATCH_NUTRIENT",
                "amount DOUBLE, perServing DOUBLE",
                "SELECT parent,nid,batch,per_serving FROM totals WHERE batch IS NOT NULL",
                right="Nutrient",
            )
            bulk(
                "ESTIMATED_WITH",
                "pos INT32, grams DOUBLE, low DOUBLE, high DOUBLE, basis STRING",
                "SELECT parent,target,pos,mass,low,high,basis FROM estimates",
            )
            bulk(
                "Unit",
                "id STRING, PRIMARY KEY(id)",
                "SELECT DISTINCT unit FROM learned",
                None,
            )
            bulk(
                "LEARNED_MASS",
                "grams DOUBLE, p10 DOUBLE, p90 DOUBLE, hosts INT64, lines INT64, exampleId INT64",
                "SELECT food,unit,grams,low,high,hosts,lines::BIGINT,example_id FROM learned",
                right="Unit",
            )
            bulk(
                "Publisher",
                "id STRING, PRIMARY KEY(id)",
                "SELECT DISTINCT publisher FROM publishers",
                None,
            )
            bulk(
                "PUBLISHED_BY",
                "host STRING",
                "SELECT id,publisher,host FROM publishers",
                right="Publisher",
            )
            bulk(
                "Name",
                "id STRING, PRIMARY KEY(id)",
                "SELECT DISTINCT term FROM aliases",
                None,
            )
            bulk(
                "ALSO_NAMED",
                "language STRING, source STRING",
                "SELECT food,term,language,source FROM aliases",
                right="Name",
            )
            bulk(
                "Portion",
                "id STRING, PRIMARY KEY(id)",
                "SELECT DISTINCT coalesce(description,'unspecified') FROM portions",
                None,
            )
            bulk(
                "PORTION_MASS",
                "grams DOUBLE, source STRING",
                "SELECT food,coalesce(description,'unspecified'),grams,source FROM portions",
                right="Portion",
            )
            bulk(
                "Barcode",
                "id STRING, versions INT64, PRIMARY KEY(id)",
                "SELECT gtin,versions FROM barcode",
                None,
            )
            bulk(
                "HAS_GTIN",
                "source STRING, market STRING, observed STRING, retired STRING, packageText STRING",
                "SELECT id,gtin,src,market,observed,retired,package FROM products WHERE gtin IS NOT NULL",
                right="Barcode",
            )
            bulk("TAGGED_WITH", "tag STRING", "SELECT id,target,tag FROM off_tags")
            bulk(
                "HAS_NUTRIENT",
                "per100g DOUBLE, source STRING, ref STRING",
                "SELECT food,nid,amount,source,ref FROM measurements",
                right="Nutrient",
            )
            bulk(
                "LabelField",
                "id STRING, PRIMARY KEY(id)",
                "SELECT DISTINCT metric FROM off_values",
                None,
            )
            bulk(
                "REPORTS",
                "per100gOrMl DOUBLE, labelUnit STRING, perServing DOUBLE",
                "SELECT id,metric,CASE WHEN isfinite(per100) THEN per100 END,label_unit,CASE WHEN isfinite(per_serving) THEN per_serving END FROM off_values",
                right="LabelField",
            )
            for rel in ("CITES", "FORM_OF", "NAME_MATCH", "CONTEXT", "ALIAS_HINT"):
                counts[rel] = c.execute(
                    f"MATCH (:Food)-[r:{rel}]->(:Food) RETURN count(*)"
                ).get_next()[0]
            c.execute("CHECKPOINT")
            c.close()
        (root / "counts.json").write_text(json.dumps(counts, indent=2))
        path.replace(root / "food.lbug")
