"""Read the pinned Open Food Facts release without merging its labels into USDA."""

from common import provenance

URL = "https://huggingface.co/datasets/openfoodfacts/product-database/resolve/f8194242117b5fced464112006add3e611a1cd7b/food.parquet"
SHA = "adab3710159247ee62f20518d8db1e85f70803eb8cef9b603926edec78bb8fcf"


def build(db, root, sources, **_):
    source = sources / "off-food.parquet"
    provenance(
        db,
        "off",
        "Open Food Facts product database · f819424",
        URL,
        source,
        "Open Food Facts contributors · ODbL 1.0",
    )
    if db.execute("SELECT sha256 FROM datasets WHERE src='off'").fetchone()[0] != SHA:
        raise ValueError(
            "Open Food Facts snapshot changed. Recheck schema and row IDs."
        )
    db.execute(
        "CREATE TEMP VIEW labels_off AS SELECT 900000000+file_row_number id,* FROM read_parquet('"
        + str(source).replace("'", "''")
        + "',file_row_number=true)"
    )
    db.execute("""
    INSERT INTO products SELECT id,'off',code,gtin14(code),brands,array_to_string(countries_tags,','),
        strftime(to_timestamp(last_modified_t) AT TIME ZONE 'UTC','%Y-%m-%d'),CASE WHEN try_cast(obsolete AS BOOLEAN) THEN 'obsolete' END,
        ingredients_text[1].text,try_cast(serving_quantity AS DOUBLE),NULL,serving_size,quantity,categories
        FROM labels_off;
    INSERT INTO extra(id,name,kind,ref,url) SELECT id,
        coalesce(nullif(trim(product_name[1].text),''),nullif(trim(generic_name[1].text),''),brands,code,'Unnamed label'),
        'off',code,CASE WHEN regexp_full_match(code,'[0-9]+') THEN 'https://world.openfoodfacts.org/product/'||code END FROM labels_off;
    CREATE TABLE off_info AS SELECT id,rev,lang,product_quantity_unit package_unit,nutrition_data_per,
        data_quality_errors_tags errors,ingredients_original_tags tags FROM labels_off;
    CREATE TABLE barcode AS SELECT gtin,count(*) versions,countif(src='branded') usda,countif(src='off') off_count,
      min(observed) earliest,max(observed) latest FROM products WHERE gtin IS NOT NULL GROUP BY gtin;
    CREATE TABLE off_tags AS
    WITH concepts AS (
        SELECT split_part(ref,':',1)||':'||regexp_replace(lower(strip_accents(split_part(ref,':',2))),'[^a-z0-9]+','-','g') tag,min(id) target
        FROM extra WHERE kind='OFF ingredient' GROUP BY tag HAVING count(*)=1),
      tagged AS (SELECT id,unnest(list_distinct(tags)) tag FROM off_info)
      SELECT id,target,tag FROM tagged JOIN concepts USING(tag);
    """)
    print(
        db.execute(
            "select count(*),countif(usda>0 and off_count>0),max(versions) from barcode"
        ).fetchone(),
        flush=True,
    )
    # The OFF field named 100g can refer to 100 ml. Preserve it in a separate
    # namespace with the reporting unit. No mass conversion or nutrient transfer.
    db.execute("""
    CREATE TABLE off_values AS SELECT id,v.name metric,v."100g" per100,v.unit label_unit,v.serving per_serving
        FROM (SELECT id,unnest(nutriments) v FROM labels_off)
        WHERE v.name IS NOT NULL AND (v."100g" IS NOT NULL OR v.serving IS NOT NULL);
    CREATE TABLE label_comparison AS
       WITH eligible AS (
         SELECT p.id,gtin,src,observed FROM products p LEFT JOIN off_info USING(id)
         WHERE gtin IS NOT NULL AND retired IS NULL AND (
           (src='branded' AND market='United States' AND unit='g') OR
           (src='off' AND list_contains(string_split(market,','),'en:united-states') AND package_unit='g' AND coalesce(len(errors),0)=0))
         QUALIFY row_number() OVER (PARTITION BY gtin,src ORDER BY observed DESC NULLS LAST,p.id DESC)=1),
       us AS (SELECT gtin,id,observed,min(amount) kcal FROM eligible JOIN measurements ON food=id WHERE src='branded' AND nid='fdc:1008'
            GROUP BY ALL HAVING min(amount)=max(amount)),
       other AS (SELECT gtin,id,observed,min(per100) kcal FROM eligible JOIN off_values USING(id) WHERE metric='energy-kcal'
            GROUP BY ALL HAVING min(per100)=max(per100))
       SELECT gtin,us.id a,other.id b,us.observed published,other.observed edited,us.kcal us_kcal,other.kcal off_kcal
       FROM us JOIN other USING(gtin) WHERE us.kcal BETWEEN 0 AND 950 AND other.kcal BETWEEN 0 AND 950;
    """)
    print(
        db.execute(
            "select count(*),countif(abs(us_kcal-off_kcal)>50),median(abs(us_kcal-off_kcal)) from label_comparison"
        ).fetchone()
    )
