"""Preserve retail labels by version and market. A valid code is a join key, never proof of nutrient equivalence."""

from common import provenance
from references import extract_csv


def gtin_macro(db):
    positions = "+".join(
        f"(ascii(substr(lpad(x,14,'0'),{i},1))-48)*{3 if i % 2 else 1}"
        for i in range(1, 15)
    )
    db.execute(f"""CREATE OR REPLACE MACRO gtin14(x) AS
    CASE WHEN regexp_full_match(x,'[0-9]{{8}}|[0-9]{{12,14}}') AND NOT regexp_full_match(x,'0+')
      AND ({positions})%10=0 THEN lpad(x,14,'0') END""")


def build(db, root, sources, **_):
    gtin_macro(db)
    provenance(
        db,
        "branded",
        "USDA branded foods 2026-10-29",
        "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_branded_food_csv_2026-10-29.zip",
        sources / "branded.zip",
        "USDA manufacturer data",
    )
    names = ["food", "nutrient", "food_nutrient", "branded_food"]
    extract_csv(sources / "branded.zip", sources / "usda", names)
    for t in names:
        path = str(sources / "usda" / (t + ".csv")).replace("'", "''")
        db.execute(
            f"""CREATE TEMP VIEW b_{t} AS FROM read_csv('{path}',all_varchar=true,header=true)"""
        )
    db.execute("""
      CREATE TABLE products AS SELECT 800000000+b.fdc_id::BIGINT AS id, 'branded' AS src,
          gtin_upc AS code,gtin14(gtin_upc) AS gtin,coalesce(brand_name,brand_owner) AS brand,
          b.market_country AS market,f.publication_date AS observed,discontinued_date retired,ingredients,
          try_cast(serving_size AS DOUBLE) AS serving,lower(serving_size_unit) AS unit,
          household_serving_fulltext AS household,package_weight AS package,branded_food_category AS category
      FROM b_branded_food b JOIN b_food f USING(fdc_id);
      INSERT INTO extra (id,name,kind,ref,url) SELECT 800000000+f.fdc_id::BIGINT,coalesce(nullif(trim(f.description),''),p.brand,p.code,'Unnamed branded product'),
         'branded', f.fdc_id, 'https://fdc.nal.usda.gov/food-details/'||f.fdc_id||'/nutrients'
         FROM b_food f JOIN products p ON 800000000+f.fdc_id::BIGINT=p.id;
      INSERT INTO dictionary SELECT 'fdc:'||id,name,replace(lower(unit_name),'ug','µg') FROM b_nutrient
        ANTI JOIN dictionary d ON d.nid='fdc:'||id;
      INSERT INTO measurements SELECT 800000000+fdc_id::BIGINT,'fdc:'||nutrient_id,amount::DOUBLE,'branded',id
        FROM b_food_nutrient WHERE amount IS NOT NULL;
      INSERT INTO portions SELECT id,coalesce(household,'label serving'),serving,'branded' FROM products
        WHERE unit='g' AND serving>0 AND isfinite(serving);
    """)
    print(
        db.execute(
            "select count(*),count(gtin),count(distinct gtin) from products"
        ).fetchone()
    )
    print(
        db.execute(
            "select count(*) from measurements where source='branded'"
        ).fetchone()
    )
