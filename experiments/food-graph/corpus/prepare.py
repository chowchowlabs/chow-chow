"""Bulk preparation. The original USDA copy stays beside the graph for nutrient lookups."""

import os
import sys
import time
from pathlib import Path

import duckdb
import pyarrow as pa
from extract import FDC, INPUT, LABEL, SURVEY, source


def connect():
    db = duckdb.connect("work.duckdb")
    db.execute(
        "SET threads=8; SET memory_limit='9GB'; SET preserve_insertion_order=false"
    )
    return db


def prepare():
    start = time.monotonic()
    db = connect()
    with source(Path("usda.sqlite")) as usda:
        for table in (
            "foods",
            "ingredients",
            "fdc_foods",
            "components",
            "ingredient_nutrients",
        ):
            cursor = usda.execute(f"SELECT * FROM {table}")
            rows = pa.table(dict(zip([c[0] for c in cursor.description], zip(*cursor))))
            db.register("rows", rows)
            db.execute(f"CREATE OR REPLACE TABLE {table} AS FROM rows")
            db.unregister("rows")
    db.execute(f"""
        CREATE OR REPLACE TABLE labels AS
        SELECT {LABEL}+row_number() OVER (ORDER BY label) AS id, label, freq
        FROM (SELECT label,count(*) freq FROM 'lines-*.parquet' GROUP BY label);
        CREATE OR REPLACE TABLE nodes AS
        SELECT id,title AS name,'web' AS kind,ref,url,0::BIGINT freq,eligible,servings,servings_max
        FROM 'recipes-*.parquet'
        UNION ALL SELECT id,label,'label',NULL,NULL,freq,NULL,NULL,NULL FROM labels
        UNION ALL SELECT {SURVEY}+food_code,name,'survey',food_code::VARCHAR,NULL,0,NULL,NULL,NULL FROM foods
        UNION ALL SELECT {INPUT}+ingredient_code,name,'input',ingredient_code::VARCHAR,NULL,0,NULL,NULL,NULL FROM ingredients
        UNION ALL SELECT {FDC}+fdc_id,description,'fdc',fdc_id::VARCHAR,NULL,0,NULL,NULL,NULL FROM fdc_foods;
        COPY (SELECT * FROM nodes ORDER BY id) TO 'nodes.parquet' (FORMAT PARQUET);
        CREATE OR REPLACE TABLE occurrences AS
        SELECT parent,id AS child,pos,raw,qty,qty_max,unit,grams,grams_max
        FROM 'lines-*.parquet' JOIN labels USING(label);
        COPY (SELECT parent,child,pos,raw,qty,qty_max,unit,grams,grams_max,
                     NULL::INT AS retention, NULL::DOUBLE AS moisture FROM occurrences
              UNION ALL SELECT {SURVEY}+food_code,
                (CASE WHEN child_kind='food' THEN {SURVEY} ELSE {INPUT} END)+child_code,
                seq,source_name,recipe_input_g,recipe_input_g,'g',recipe_input_g,
                recipe_input_g,retention_code,moisture_change_pct FROM components)
        TO 'composition.parquet' (FORMAT PARQUET);
        COPY (SELECT {INPUT}+ingredient_code AS parent,{FDC}+f.fdc_id AS child,
                     count(*) AS nutrient_count FROM ingredient_nutrients i
              JOIN fdc_foods f ON i.fdc_id=f.fdc_id GROUP BY ALL)
        TO 'citations.parquet' (FORMAT PARQUET);
    """)
    print(
        db.sql("select kind,count(*) from nodes group by kind").fetchall(),
        db.execute("select count(*) from occurrences").fetchone(),
        round(time.monotonic() - start, 1),
    )


if __name__ == "__main__":
    os.chdir(sys.argv[1])
    prepare()
