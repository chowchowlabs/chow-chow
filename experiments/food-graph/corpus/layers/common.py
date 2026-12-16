"""Building blocks for a local, versioned graph. No server or application database writes."""

import hashlib
import json
import sqlite3
from pathlib import Path

import duckdb
import pyarrow as pa


def digest(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def read_sqlite(path):
    return sqlite3.connect(
        Path(path).resolve().as_uri() + "?mode=ro&immutable=1", uri=True
    )


def connect(root, readonly=False):
    root = Path(root).resolve()
    db = duckdb.connect(str(root / "knowledge.duckdb"), read_only=readonly)
    db.execute(
        "SET threads=7; SET memory_limit='10GB'; SET preserve_insertion_order=false"
    )
    if not readonly:
        archive = Path(json.loads((root / "inputs.json").read_text())["archive"])
        db.execute(
            "ATTACH '"
            + str(archive / "work.duckdb").replace("'", "''")
            + "' AS raw (READ_ONLY)"
        )
    return db


def insert(db, table, rows):
    if not rows:
        return
    keys = [x[0] for x in db.execute(f"DESCRIBE {table}").fetchall()]
    cols = dict(zip(keys, zip(*rows, strict=True), strict=True))
    db.register("incoming", pa.table(cols))
    db.execute(f"INSERT INTO {table} SELECT * FROM incoming")
    db.unregister("incoming")


def init(root, archive, release, sources, aliases):
    root = Path(root)
    root.mkdir(parents=True, exist_ok=False)
    inputs = {
        k: str(Path(p).resolve())
        for k, p in {
            "archive": archive,
            "release": release,
            "sources": sources,
            "aliases": aliases,
        }.items()
    }
    (root / "inputs.json").write_text(json.dumps(inputs, indent=2))
    db = connect(root)
    db.execute(r"""
    CREATE MACRO norm(s) AS trim(regexp_replace(lower(nfc_normalize(s)), '[\s,.;:‐‑–—-]+', ' ', 'g'));
    CREATE TABLE datasets(src VARCHAR PRIMARY KEY, description VARCHAR, origin VARCHAR, sha256 VARCHAR, terms VARCHAR);
    CREATE TABLE extra(id BIGINT, name VARCHAR, kind VARCHAR, ref VARCHAR, url VARCHAR, freq BIGINT DEFAULT 0, eligible BOOLEAN, servings DOUBLE, servings_max DOUBLE);
    CREATE TABLE links(a BIGINT,b BIGINT,relation VARCHAR,method VARCHAR,evidence VARCHAR,support BIGINT,score DOUBLE);
    CREATE TABLE dictionary(nid VARCHAR,title VARCHAR,unit VARCHAR);
    CREATE TABLE measurements(food BIGINT,nid VARCHAR,amount DOUBLE,source VARCHAR,ref VARCHAR);
    CREATE TABLE portions(food BIGINT,description VARCHAR,grams DOUBLE,source VARCHAR);
    CREATE TABLE aliases(food BIGINT,language VARCHAR,term VARCHAR,source VARCHAR);
    """)
    return db


def provenance(db, key, name, url, path, terms):
    db.execute(
        "INSERT INTO datasets VALUES (?,?,?,?,?)", [key, name, url, digest(path), terms]
    )
