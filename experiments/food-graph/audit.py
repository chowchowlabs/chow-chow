"""Verify the sample against local, read-only source releases without exporting raw recipes."""
import argparse
import json
import sqlite3
from pathlib import Path
from urllib.parse import urlsplit

parser = argparse.ArgumentParser()
parser.add_argument("release", type=Path, help="Folder with Common Crawl archive shards")
parser.add_argument("usda", type=Path, help="Path to usda-reference.sqlite")
parser.add_argument("--count-hosts", action="store_true", help="Scan every web recipe title")
args = parser.parse_args()
data = json.loads(Path(__file__).with_name("reference.json").read_text())
manifest = json.loads((args.release / "manifest.json").read_text())
assert manifest["release"] == data["release"]


def connect(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)


hosts = {r["title"].lower(): set() for r in data["recipes"]}
for r in data["recipes"]:
    _, shard, row_id = r["id"].split("-")
    db = connect(args.release / f"shard-{int(shard):02}" / "catalog.sqlite3")
    row = db.execute(
        "SELECT title, url, servings_min, servings_max, ingredients FROM recipe "
        "WHERE id=? AND source='web' AND recommendable=1", (int(row_id),)
    ).fetchone()
    assert row and row[0].lower().strip() == r["title"].lower(), r["id"]
    assert row[1].split("?")[0] == r["url"]
    assert row[2] == row[3] == r["servings"]
    lines = json.loads(row[4])
    assert len(lines) == len(r["inputs"])
    for line, (name, amount, unit) in zip(lines, r["inputs"]):
        assert line.get("quantity_min") == amount, (r["id"], name)
        if line.get("unit"):
            assert line["unit"] == unit or (line["unit"], unit) == ("piece", "each")
    db.close()

if args.count_hosts:
    for path in sorted(args.release.glob("shard-*/catalog.sqlite3")):
        db = connect(path)
        for title, url in db.execute(
            "SELECT title, url FROM recipe WHERE source='web' AND recommendable=1"
        ):
            key = title.lower().strip()
            if key in hosts:
                host = urlsplit(url).hostname
                if host:
                    hosts[key].add(host.removeprefix("www."))
        db.close()
    for r in data["recipes"]:
        assert len(hosts[r["title"].lower()]) == r["hosts"]

nutrient_ids = {
    "Energy": 1008, "Protein": 1003, "Carbohydrate": 1005, "Fat": 1004,
    "Fiber": 1079, "Sodium": 1093, "Iron": 1089, "Calcium": 1087,
    "Potassium": 1092, "Saturated fat": 1258, "Sugars": 2000,
}
db = connect(args.usda)
for name, food in data["foods"].items():
    row = db.execute(
        "SELECT description FROM fdc_foods WHERE fdc_id=? AND source='SR Legacy'",
        (food["fdc"],)
    ).fetchone()
    assert row and food["description"] == row[0]
    values = dict(db.execute(
        "SELECT fdc_nutrient_id, per_100g FROM fdc_values WHERE fdc_id=?", (food["fdc"],)
    ))
    assert food["per100g"] == {k: values.get(v) for k, v in nutrient_ids.items()}, name
print(f"Checked {len(data['recipes'])} recipe records and {len(data['foods'])} nutrient profiles.")
print("Host counts checked." if args.count_hosts else "Host counts skipped.")
print("Identity choices and household conversions require separate human review.")
