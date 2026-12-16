"""Keep Table S1, independently reconstructed S2 terms and survey vintages distinct."""

import json
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

import openpyxl
import pyreadstat
from common import connect, digest, insert, provenance

PAPER = "https://pmc.ncbi.nlm.nih.gov/articles/PMC12302825/"
FILES = {
    "nutrients.xlsx": "6b3eb74892069d9d78b83532b407a107536d66f6da8af0867809bb4f997ff166",
    "flavval.sas7bdat": "ca3161ae524f85ae308cee3f631c774b3389dd0ba2062ffdec9ee592b3f06f9b",
    "mmc1.docx": "f652c35dd537b9fe9328a22985a514beefe532ec858f0b3f9587dc3ce06b4bf2",
    "mmc2.docx": "2a08ac29f21c9610d28ea24a80d92600748156fc222a1c66f6c6f70c5f88fb25",
}
# Zero-based FNDDS 2017–18 workbook columns keyed by S2 nutrient ID.
COLUMNS = {
    1003: 5,
    1004: 9,
    1005: 6,
    1008: 4,
    1018: 48,
    1057: 46,
    1079: 8,
    1089: 40,
    1090: 39,
    1095: 41,
    1103: 43,
    1106: 15,
    1108: 16,
    1109: 34,
    1114: 33,
    1162: 32,
    1165: 21,
    1166: 22,
    1167: 23,
    1175: 24,
    1178: 30,
    1186: 25,
    1242: 35,
    1246: 31,
    1253: 13,
    1258: 10,
    1269: 61,
    1270: 62,
    1271: 64,
    1272: 67,
    1278: 65,
    1280: 66,
    1292: 11,
    1293: 12,
}


def table(file):
    with ZipFile(file) as z, z.open("word/document.xml") as xml:
        for _, r in ET.iterparse(xml, events=("end",)):
            if r.tag.endswith("}tr"):
                row = [
                    "".join(t.text or "" for t in c.iter() if t.tag.endswith("}t"))
                    for c in r
                    if c.tag.endswith("}tc")
                ]
                if row and row[0].isdigit():
                    yield row
                r.clear()


def wang(db, s):
    for file, sha in FILES.items():
        if digest(s / file) != sha:
            raise ValueError(f"Study input mismatch {file}")
        url = (
            PAPER
            if file.startswith("mmc")
            else "https://www.ars.usda.gov/ARSUserFiles/80400530/apps/"
            + (
                "Flavonoid_1718_sas.EXE"
                if file.startswith("flav")
                else "2017-2018%20FNDDS%20At%20A%20Glance%20-%20FNDDS%20Nutrient%20Values.xlsx"
            )
        )
        provenance(
            db,
            file,
            "Wang et al. supplement" if file.startswith("mmc") else "USDA 2017–18",
            url,
            s / file,
            "Publisher terms" if file.startswith("mmc") else "USDA",
        )
    db.execute("""
    CREATE TABLE factors(code INTEGER PRIMARY KEY,nid VARCHAR,title VARCHAR,unit VARCHAR,weight DOUBLE,reference_amount DOUBLE);
    CREATE TABLE published(code INTEGER PRIMARY KEY,description VARCHAR,fii DOUBLE,ranking DOUBLE);
    CREATE TABLE survey17(code INTEGER PRIMARY KEY,description VARCHAR,category VARCHAR);
    CREATE TABLE s2values(code INTEGER, factor INTEGER, amount DOUBLE);
    """)
    factors = [
        (
            int(r[0]),
            ("fdc:" if int(r[0]) < 7000 else "flav:") + r[0],
            r[1],
            r[2].lower().replace("ug", "µg"),
            float(r[3]),
            float(r[4]),
        )
        for r in table(s / "mmc1.docx")
        if len(r) == 7
    ]
    published = [
        (int(c), n, float(v), None if rank == "·" else float(rank))
        for c, n, v, rank in table(s / "mmc2.docx")
    ]
    if len(factors) != 39 or len(published) != 9229 or any(r[5] <= 0 for r in factors):
        raise ValueError("Unexpected supplement contents")
    insert(db, "factors", factors)
    insert(db, "published", published)
    flav, _ = pyreadstat.read_sas7bdat(s / "flavval.sas7bdat")
    flav = (
        flav[flav.Nutrient_Code >= 7300]
        .pivot(index="Food_code", columns="Nutrient_Code", values="Nutrient_value")
        .to_dict("index")
    )
    book = openpyxl.load_workbook(s / "nutrients.xlsx", read_only=True, data_only=True)
    sheet = book["FNDDS Nutrient Values"]
    records = []
    terms = []
    for row in sheet.iter_rows(min_row=3, values_only=True):
        code = int(row[0])
        records.append((code, row[1], row[3]))
        for factor, *_ in factors:
            amount = (
                row[COLUMNS[factor]]
                if factor in COLUMNS
                else flav.get(code, {}).get(factor)
            )
            if (
                amount is not None
                and float(amount) >= 0
                and float(amount) < float("inf")
            ):
                terms.append((code, factor, float(amount)))
    book.close()
    insert(db, "survey17", records)
    insert(db, "s2values", terms)
    db.execute("""
    CREATE TABLE wang AS
      WITH sums AS (SELECT s.code,count(DISTINCT factor) n,
         CASE WHEN count(DISTINCT factor)=39 THEN sum(amount * weight / reference_amount ORDER BY factor) END rebuilt
         FROM s2values s JOIN factors f ON factor=f.code GROUP BY s.code)
      SELECT p.*,s.description survey_name,q.n,q.rebuilt,abs(p.fii-q.rebuilt) delta,
        CASE WHEN s.code IS NULL THEN 'no 2017–18 survey record'
          WHEN norm(s.description)<>norm(p.description) THEN 'description differs'
          WHEN q.rebuilt IS NULL THEN 'incomplete'
          WHEN abs(p.fii-q.rebuilt)<=1e-6 THEN 'reproduced'
          ELSE 'different value' END status
      FROM published p LEFT JOIN survey17 s USING(code) LEFT JOIN sums q USING(code);
    INSERT INTO extra (id,name,kind,ref,url)
      SELECT 500000000+code,description,'Wang S1',code::VARCHAR,'https://pmc.ncbi.nlm.nih.gov/articles/PMC12302825/' FROM published
      UNION ALL SELECT 600000000+code,description,'USDA 2017–18',code::VARCHAR,NULL FROM survey17;
    INSERT INTO links SELECT 500000000+code,600000000+code,'COMPARED_WITH','survey food code',status,n,delta FROM wang WHERE survey_name IS NOT NULL;
    INSERT INTO links SELECT 200000000+w.code,500000000+w.code,'SURVEY_CODE','across releases',
      CASE WHEN norm(f.name)=norm(w.description) THEN 'same code and description' ELSE 'description differs' END,NULL,NULL
      FROM wang w JOIN raw.foods f ON f.food_code=w.code;
    INSERT INTO measurements SELECT 600000000+v.code,f.nid,v.amount,
      CASE WHEN factor<7000 THEN 'nutrients.xlsx' ELSE 'flavval.sas7bdat' END,v.code::VARCHAR FROM s2values v JOIN factors f ON f.code=v.factor;
    INSERT INTO dictionary SELECT nid,title,unit FROM factors WHERE code>=7000;
    """)
    print(db.execute("select status,count(*) from wang group by status").fetchall())
    counts = db.execute(
        "select count(rebuilt),count(*) filter(where delta<=1e-6) from wang"
    ).fetchone()
    print("Full calculations and numeric matches", counts)
    if counts[1] != 3318:
        raise ValueError("FII reproduction changed")


if __name__ == "__main__":
    import sys

    root = Path(sys.argv[1])
    wang(connect(root), Path(json.loads((root / "inputs.json").read_text())["sources"]))
