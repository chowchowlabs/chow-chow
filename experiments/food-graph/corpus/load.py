"""Load the local property graph and compare every bulk load to its Parquet row count."""

import argparse
import os
import time
from pathlib import Path

import ladybug
import pyarrow.parquet as pq

RAW = {
    "Food": (
        "nodes",
        "id INT64, name STRING, kind STRING, ref STRING, url STRING, freq INT64, eligible BOOLEAN, servings DOUBLE, servingsMax DOUBLE, PRIMARY KEY(id)",
    ),
    "CONTAINS": (
        "composition",
        "pos INT32, raw STRING, qty DOUBLE, qtyMax DOUBLE, unit STRING, grams DOUBLE, gramsMax DOUBLE, retention INT32, moisture DOUBLE",
    ),
    "CITES": ("citations", "nutrientCount INT64"),
}
INFERRED = {
    "FORM_OF": ("forms", "method STRING"),
    "NAME_MATCH": ("names", "method STRING"),
    "CONTEXT": ("context", "score DOUBLE, shared INT64"),
    "ALIAS_HINT": ("hints", "support INT64, example STRING, exampleId INT64"),
}


def load(inferred):
    start = time.monotonic()
    if not inferred and Path("food.lbug").exists():
        raise FileExistsError("Choose a fresh build directory for a new graph")
    with ladybug.Database(
        "food.lbug", buffer_pool_size=8 * 1024**3, max_num_threads=6
    ) as db:
        conn = ladybug.Connection(db)
        for table, (file, columns) in (INFERRED if inferred else RAW).items():
            ddl = (
                "NODE TABLE Food("
                if table == "Food"
                else f"REL TABLE {table}(FROM Food TO Food, "
            )
            conn.execute("CREATE " + ddl + columns + ")")
            expected = pq.ParquetFile(file + ".parquet").metadata.num_rows
            if expected:
                result = conn.execute(f"COPY {table} FROM '{file}.parquet'").get_all()
                print(result, round(time.monotonic() - start, 1), flush=True)
            pattern = "(n:Food)" if table == "Food" else f"(:Food)-[e:{table}]->(:Food)"
            actual = conn.execute("MATCH " + pattern + " RETURN count(*)").get_next()[0]
            if expected != actual:
                raise ValueError((table, expected, actual))
            print(table, actual, "verified", flush=True)
        conn.execute("CHECKPOINT")
        conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory")
    parser.add_argument("--inferred", action="store_true")
    args = parser.parse_args()
    os.chdir(args.directory)
    load(args.inferred)
