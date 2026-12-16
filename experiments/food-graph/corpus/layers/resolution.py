"""L3 decisions stay scoped to the source, label, or recipe line that warrants them."""

import ast
import gzip
import json
from pathlib import Path

import openpyxl
from common import insert, provenance


def glossary(path):
    # Read only the literal tables in the reviewed export. Never import source code from the dataset.
    values = {}
    for node in ast.parse(path.read_text()).body:
        if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name):
            key = node.targets[0].id
            if isinstance(node.value, ast.Constant):
                values[key] = ast.literal_eval(node.value)
            if key in ("ENTRIES", "GLOSSARIES"):

                class Constants(ast.NodeTransformer):
                    def visit_Name(self, child):
                        return ast.Constant(values[child.id])

                values[key] = ast.literal_eval(Constants().visit(node.value))
    for owner, name, target, scope, names in values["ENTRIES"]:
        url = values["GLOSSARIES"][owner][1]
        for lang, terms in {"en": [name], **names}.items():
            for term in terms:
                yield term, lang, target, scope, owner, url


def historical(db, sources):
    path = sources / "fndds-ingredients-2017-18.xlsx"
    provenance(
        db,
        "components17",
        "FNDDS Ingredients 2017–18",
        "https://www.ars.usda.gov/nea/bhnrc/fsrg",
        path,
        "USDA",
    )
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    rows = [
        (int(c), int(pos), int(k), str(label), g, ret, m)
        for c, _, _, _, pos, k, label, g, ret, m in book["FNDDS Ingredients"].iter_rows(
            min_row=3, values_only=True
        )
        if c
    ]
    book.close()
    db.execute(
        """CREATE TABLE historical(code INTEGER,pos INTEGER,ndb BIGINT,label VARCHAR,grams DOUBLE,retention INTEGER,moisture DOUBLE)"""
    )
    insert(db, "historical", rows)
    db.execute("""
    CREATE TABLE ingredients17 AS SELECT 760000000+row_number() OVER (ORDER BY ndb,label) id,ndb,label FROM (SELECT DISTINCT ndb,label FROM historical);
    INSERT INTO extra(id,name,kind,ref) SELECT id,label,'USDA input 2017–18',ndb FROM ingredients17;
    INSERT INTO links SELECT i.id,400000000+f.fdc_id,'NDB_REFERENCE','USDA 2017–18 and SR Legacy',
        CASE WHEN norm(i.label)=norm(f.description) THEN 'same code and description' ELSE 'description differs' END,NULL,NULL
        FROM ingredients17 i JOIN raw.fdc_foods f ON try_cast(f.ndb AS BIGINT)=i.ndb WHERE f.source='SR Legacy';
    """)


def library(db, sources):
    path = sources / "001-library.json.gz"
    provenance(
        db,
        "library",
        "Local Nourish library and recipe annotations",
        "001-library.json.gz",
        path,
        "Local research only",
    )
    with gzip.open(path) as f:
        data = json.load(f)
    docs = []
    portions = []
    lines = []
    for f in data["foods"]:
        code = int(f["code"])
        docs.append((code, f["name"], f.get("raw"), f.get("published_raw")))
        for r in (f.get("original_input") or {}).get("portions", []):
            if r[-1] and r[-1] > 0 and r[0] == code:
                portions.append((code, r[-2], r[-1]))
    for r in data["recipes"]:
        if r["source"] not in ("starter", "Avocado kitchen"):
            continue
        items = r["document"]["ingredients"]
        if isinstance(items, dict):
            items = [
                {"code": int(k) if k.isdigit() else None, "amount": v, "unit": "g"}
                for k, v in items.items()
            ]
        for pos, line in enumerate(items, 1):
            lines.append(
                (
                    r["id"],
                    pos,
                    line["code"],
                    line["amount"] if line["unit"] == "g" else None,
                )
            )
    db.execute("""
    CREATE TABLE library(code INTEGER,name VARCHAR,local_raw DOUBLE,published_raw DOUBLE);
    CREATE TEMP TABLE lp(code INTEGER,description VARCHAR,grams DOUBLE);
    CREATE TABLE source_lines(ref VARCHAR,pos INTEGER,code INTEGER,g DOUBLE);
    """)
    insert(db, "library", docs)
    insert(db, "lp", portions)
    insert(db, "source_lines", lines)
    db.execute("""
    INSERT INTO portions SELECT 600000000+code,p.description,grams,'library' FROM lp p JOIN library l USING(code)
        JOIN survey17 s USING(code) WHERE norm(l.name)=norm(s.description);
    CREATE TABLE statements AS
      SELECT i.parent,i.pos,i.food,600000000+s.code target,l.g grams,i.raw
        FROM source_lines l JOIN recipes r USING(ref) JOIN interpreted i ON i.parent=r.id AND i.pos=l.pos
        JOIN library a ON a.code=l.code JOIN survey17 s ON s.code=l.code
        WHERE norm(a.name)=norm(s.description) AND i.grams=l.g AND i.grams_max=l.g AND l.g>0;
    """)


def build(db, root, sources, **_):
    historical(db, sources)
    library(db, sources)
    path = sources / "culinary_names.py"
    provenance(
        db,
        "glossary",
        "Cited culinary glossary",
        "culinary_names.py",
        path,
        "See individual citations",
    )
    db.execute(
        "CREATE TABLE glossary(term VARCHAR,lang VARCHAR,target VARCHAR,scope VARCHAR,owner VARCHAR,url VARCHAR)"
    )
    insert(db, "glossary", list(glossary(path)))
    reference = Path(__file__).resolve().parents[2] / "reference.json"
    provenance(
        db,
        "demo",
        "Chow Chow demonstration food proxies",
        "reference.json",
        reference,
        "Research proxies only",
    )
    db.execute("CREATE TABLE proxies(term VARCHAR,fdc BIGINT,description VARCHAR)")
    insert(
        db,
        "proxies",
        [
            (k, v["fdc"], v["description"])
            for k, v in json.loads(reference.read_text())["foods"].items()
        ],
    )
    db.execute("""
    INSERT INTO extra(id,name,kind,ref)
       SELECT 770000000+row_number() OVER (ORDER BY target),target,'culinary',target FROM
       (SELECT DISTINCT target FROM glossary ANTI JOIN raw.fdc_foods ON target=description);
    CREATE TABLE reviewed_names AS
       SELECT DISTINCT g.*,coalesce(400000000+f.fdc_id,c.id) id FROM glossary g
       LEFT JOIN raw.fdc_foods f ON g.target=f.description AND f.source='SR Legacy'
       LEFT JOIN extra c ON c.kind='culinary' AND c.name=g.target;
    INSERT INTO aliases SELECT DISTINCT id,lang,term,'glossary' FROM reviewed_names WHERE id IS NOT NULL AND scope='exact';
    INSERT INTO links SELECT DISTINCT t.id,g.id,CASE WHEN scope='exact' THEN 'REVIEWED_NAME' ELSE 'CULINARY_FAMILY' END,
       g.owner,g.url,NULL,NULL FROM reviewed_names g JOIN canonical_text t ON t.term=norm(g.term) WHERE g.id IS NOT NULL;
    CREATE TABLE candidates AS
       WITH targets AS (
          SELECT id,name term,kind origin FROM raw.nodes WHERE kind IN ('fdc','survey')
          UNION ALL SELECT id,name,kind FROM extra WHERE kind IN ('USDA 2017–18','CNF','FoodOn','OFF ingredient','Israel','Wikidata')
          UNION ALL SELECT food,term,source FROM aliases WHERE language IN ('en','fr','hi','es','de','he','ta','hi-Latn','ta-Latn')
          UNION ALL SELECT 400000000+fdc,term,'demo proxy' FROM proxies JOIN raw.fdc_foods ON fdc=fdc_id AND proxies.description=raw.fdc_foods.description)
       SELECT DISTINCT c.id food,t.id target,t.origin FROM targets t JOIN canonical_text c ON norm(t.term)=c.term
       WHERE length(c.term)>1 AND t.id IS NOT NULL;
    INSERT INTO links SELECT food,target,'CANDIDATE',origin,'text match only',NULL,NULL FROM candidates;
    INSERT INTO links SELECT x,y,'POSSIBLE_ALIAS','parenthetical pairs',
       forward_count||' forward, '||reverse_count||' reverse in '||hosts||' hosts. Example '||example_id,support,NULL FROM evidence;
    CREATE TABLE ledger(seq INTEGER PRIMARY KEY,parent BIGINT,pos INTEGER,raw VARCHAR,target BIGINT,action VARCHAR,reviewer VARCHAR,reason VARCHAR);
    """)
    from review import apply

    apply(db, root / "reviews.jsonl")
    print(
        db.execute("select count(*) from statements").fetchone(),
        db.execute("select count(*) from candidates").fetchone(),
    )
