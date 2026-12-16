"""Read the frozen web shards and USDA snapshot. Never open a source for writing."""

import argparse
import json
import sqlite3
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import orjson
import pyarrow as pa
import pyarrow.parquet as pq

WEB_STRIDE = 1_000_000
LABEL = 100_000_000
SURVEY = 200_000_000
INPUT = 300_000_000
FDC = 400_000_000

RECIPE = pa.schema(
    [
        ("id", pa.int64()),
        ("title", pa.string()),
        ("url", pa.string()),
        ("ref", pa.string()),
        ("eligible", pa.bool_()),
        ("servings", pa.float64()),
        ("servings_max", pa.float64()),
    ]
)
LINE = pa.schema(
    [
        ("parent", pa.int64()),
        ("pos", pa.int32()),
        ("raw", pa.string()),
        ("label", pa.string()),
        ("qty", pa.float64()),
        ("qty_max", pa.float64()),
        ("unit", pa.string()),
        ("grams", pa.float64()),
        ("grams_max", pa.float64()),
    ]
)


def source(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro&immutable=1", uri=True)


def write(writer, schema, rows):
    if rows:
        writer.write_table(
            pa.Table.from_arrays(
                [
                    pa.array(values, type=field.type)
                    for field, values in zip(schema, zip(*rows))
                ],
                schema=schema,
            )
        )
        rows.clear()


def extract(job):
    path, target = job
    shard = int(path.parent.name.split("-")[1])
    db = source(path)
    recipes, edges = [], []
    counts = [0, 0, 0]
    with (
        pq.ParquetWriter(target / f"recipes-{shard}.parquet", RECIPE) as rw,
        pq.ParquetWriter(target / f"lines-{shard}.parquet", LINE) as ew,
    ):
        for rid, title, url, ok, s, high, payload in db.execute(
            "SELECT id,title,url,recommendable,servings_min,servings_max,ingredients "
            "FROM recipe WHERE source='web' ORDER BY id"
        ):
            if not 0 <= rid < WEB_STRIDE or shard >= 100:
                raise ValueError("Source IDs exceed allocated namespace")
            parent = shard * WEB_STRIDE + rid
            recipes.append(
                (parent, title, url, f"web-{shard}-{rid}", bool(ok), s, high)
            )
            items = orjson.loads(payload)
            counts[0] += 1
            counts[1] += ok
            counts[2] += len(items)
            for pos, item in enumerate(items, 1):
                raw = item.get("raw") or ""
                label = (
                    item.get("key")
                    or item.get("name")
                    or raw
                    or f"[unparsed {parent}/{pos}]"
                )
                edges.append(
                    (
                        parent,
                        pos,
                        raw,
                        label,
                        item.get("quantity_min"),
                        item.get("quantity_max"),
                        item.get("unit"),
                        item.get("grams_min"),
                        item.get("grams_max"),
                    )
                )
            if len(edges) >= 65000:
                write(rw, RECIPE, recipes)
                write(ew, LINE, edges)
        write(rw, RECIPE, recipes)
        write(ew, LINE, edges)
    db.close()
    return counts


def run(release, usda, target):
    start = time.monotonic()
    target.mkdir(parents=True, exist_ok=False)
    manifest = json.loads((release / "manifest.json").read_text())
    shards = sorted(release.glob("shard-*/catalog.sqlite3"))
    if len(shards) != len(manifest["shards"]):
        raise ValueError("Missing archive shards")
    with ProcessPoolExecutor(max_workers=5) as pool:
        counts = list(pool.map(extract, [(p, target) for p in shards]))
    totals = dict(zip(["web", "eligible", "lines"], map(sum, zip(*counts))))
    with source(usda) as db:
        if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise ValueError("Invalid USDA database")
        with sqlite3.connect(target / "usda.sqlite") as copy:
            db.backup(copy)
    totals["release"] = manifest["release"]
    (target / "source.json").write_text(json.dumps(totals, indent=2))
    print(totals, round(time.monotonic() - start, 1), "seconds", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("release", "usda", "target"):
        parser.add_argument(name, type=Path)
    run(**vars(parser.parse_args()))
