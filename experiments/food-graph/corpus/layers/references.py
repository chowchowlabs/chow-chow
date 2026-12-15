"""Attach complete per-100 g measurement tables with source-specific nutrient IDs."""

import shutil
from pathlib import Path
from zipfile import ZipFile

from common import provenance, read_sqlite


def extract_csv(source, folder, names):
    folder.mkdir(exist_ok=True)
    with ZipFile(source) as z:
        for name in names:
            (member,) = [n for n in z.namelist() if Path(n).name == name + ".csv"]
            dest = folder / (name + ".csv")
            with z.open(member) as f, dest.with_suffix(".tmp").open("wb") as out:
                shutil.copyfileobj(f, out)
            dest.with_suffix(".tmp").replace(dest)


def build(db, root, archive, sources, **_):
    path = archive / "usda.sqlite"
    provenance(
        db,
        "usda",
        "FNDDS 2021–23, SR Legacy and Foundation",
        "https://fdc.nal.usda.gov/download-datasets/",
        path,
        "USDA public data",
    )
    with read_sqlite(path) as usda:
        for table in (
            "nutrients",
            "food_nutrients",
            "ingredient_nutrients",
            "fdc_nutrients",
            "fdc_values",
            "portions",
            "fdc_portions",
            "source_files",
        ):
            cursor = usda.execute("SELECT * FROM " + table)
            import pyarrow as pa

            columns = [item[0] for item in cursor.description]
            while rows := cursor.fetchmany(65000):
                data = pa.table(
                    {
                        col: pa.array(
                            [str(x) if x is not None else None for x in vals],
                            type=pa.string(),
                        )
                        for col, vals in zip(columns, zip(*rows))
                    }
                )
                db.register("batch", data)
                db.execute(
                    f"CREATE TEMP TABLE IF NOT EXISTS u_{table} AS FROM batch LIMIT 0"
                )
                db.execute(f"INSERT INTO u_{table} FROM batch")
                db.unregister("batch")
    db.execute("""
    INSERT INTO datasets SELECT 'usda/'||short_name,short_name,url,sha256,'USDA' FROM u_source_files;
    INSERT INTO dictionary SELECT 'survey:'||code,description,replace(unit,'mcg','µg') FROM u_nutrients;
    INSERT INTO dictionary SELECT 'fdc:'||fdc_nutrient_id,min(description),replace(lower(unit),'ug','µg') FROM u_fdc_nutrients GROUP BY 1,3;
    INSERT INTO measurements SELECT 200000000+food_code::BIGINT,'survey:'||nutrient_code,per_100g::DOUBLE,'usda/FNDDS Nutrient Values.xlsx',food_code FROM u_food_nutrients WHERE per_100g IS NOT NULL
      UNION ALL SELECT 300000000+ingredient_code::BIGINT,'survey:'||nutrient_code,per_100g::DOUBLE,'usda/Ingredient Nutrient Values.xlsx',ingredient_code||' / '||coalesce(fdc_id,'') FROM u_ingredient_nutrients WHERE per_100g IS NOT NULL
      UNION ALL SELECT 400000000+fdc_id::BIGINT,'fdc:'||fdc_nutrient_id,per_100g::DOUBLE,'usda',measurement_id FROM u_fdc_values WHERE per_100g IS NOT NULL;
    INSERT INTO portions SELECT 200000000+food_code::BIGINT,description,positive_g::DOUBLE,'usda/Portions and Weights.xlsx' FROM u_portions WHERE positive_g::DOUBLE>0
     UNION ALL SELECT 400000000+fdc_id::BIGINT,concat_ws(' ',amount,nullif(unit,'undetermined'),description,modifier),grams::DOUBLE,'usda' FROM u_fdc_portions WHERE grams::DOUBLE>0;
    """)
    provenance(
        db,
        "cnf",
        "Health Canada Canadian Nutrient File 2026",
        "https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109",
        sources / "cnf.zip",
        "Open Government Licence – Canada",
    )
    names = [
        "Food_Name",
        "Measure_Name",
        "Measure_Weight_Conversion",
        "Nutrient_Name",
        "Nutrient_Amount",
    ]
    extract_csv(sources / "cnf.zip", sources / "canada", names)
    for n in names:
        db.execute(
            f"CREATE TEMP TABLE ca_{n} AS FROM read_csv(?,all_varchar=true)",
            [str(sources / "canada" / (n + ".csv"))],
        )
    db.execute("""
    CREATE TABLE canada AS SELECT 700000000+Food_Code::BIGINT id,* FROM ca_Food_Name;
    INSERT INTO extra (id,name,kind,ref) SELECT id,Food_Description_EN,'CNF',food_code FROM canada;
    INSERT INTO aliases SELECT id,'fr',food_description_fr,'cnf' FROM canada WHERE food_description_fr IS NOT NULL
      UNION ALL SELECT id,'en',alternate_description_en,'cnf' FROM canada WHERE alternate_description_en IS NOT NULL
      UNION ALL SELECT id,'fr',alternate_description_fr,'cnf' FROM canada WHERE alternate_description_fr IS NOT NULL;
    INSERT INTO dictionary SELECT 'cnf:'||nutrient_code,nutrient_name_en,CASE nutrient_unit
        WHEN 'Gram' THEN 'g' WHEN 'Milligram' THEN 'mg' WHEN 'Microgram' THEN 'µg' WHEN 'kilocalorie' THEN 'kcal' WHEN 'kilojoule' THEN 'kJ' ELSE nutrient_unit END FROM ca_nutrient_name;
    INSERT INTO measurements SELECT 700000000+Food_Code::BIGINT,'cnf:'||nutrient_code,nutrient_amount::DOUBLE,'cnf',concat_ws('/',food_code,nutrient_source_code,nutrient_last_updated_date)
      FROM ca_nutrient_amount WHERE nutrient_amount IS NOT NULL;
    INSERT INTO portions SELECT 700000000+food_code::BIGINT,Measure_Description_and_Unit_EN,measure_weight_conversion::DOUBLE,'cnf'
      FROM ca_Measure_Weight_Conversion JOIN ca_measure_name USING(measure_code) WHERE measure_weight_conversion::DOUBLE>0;
    INSERT INTO links SELECT c.id,400000000+f.fdc_id,'NDB_REFERENCE','Health Canada USDA_NDB_Code',c.usda_ndb_code,NULL,NULL FROM canada c JOIN raw.fdc_foods f
       ON try_cast(c.usda_ndb_code AS BIGINT)=try_cast(f.ndb AS BIGINT) WHERE f.source='SR Legacy';
    """)
    print(
        db.execute(
            "select source,count(*) from measurements group by source"
        ).fetchall()
    )
