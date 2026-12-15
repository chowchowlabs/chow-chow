"""Private L5 overlay. A single local test identity per file. Never mutate L0–L4."""

import json
import os
import sqlite3
from datetime import UTC, datetime
from pathlib import Path


class Journal:
    def __init__(self, directory, user="Mira"):
        if user not in ("Mira", "Rowan"):
            raise ValueError("Synthetic profiles only")
        folder = Path(directory)
        folder.mkdir(parents=True, mode=0o700, exist_ok=True)
        self.user = user
        path = folder / (user + ".sqlite")
        if not path.exists():
            os.close(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
        self.db = sqlite3.connect(path)
        self.db.executescript("""
        PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS meal(id INTEGER PRIMARY KEY, token TEXT UNIQUE, logged_at TEXT, title TEXT, snapshot TEXT);
        CREATE TABLE IF NOT EXISTS ate(meal INTEGER REFERENCES meal(id),pos INTEGER,food INTEGER,weight_g REAL,basis TEXT,PRIMARY KEY(meal,pos));
        CREATE TABLE IF NOT EXISTS measured(meal INTEGER REFERENCES meal(id),pos INTEGER,food INTEGER,term TEXT,unit TEXT,grams_per_unit REAL,PRIMARY KEY(meal,pos));
        CREATE TABLE IF NOT EXISTS forgotten(food INTEGER,term TEXT,unit TEXT,through_meal INTEGER, PRIMARY KEY(food,term,unit));
        """)

    def close(self):
        self.db.close()

    def history(self):
        return [
            {"id": i, "when": t, "title": title, "meal": json.loads(data)}
            for i, t, title, data in self.db.execute(
                "SELECT id,logged_at,title,snapshot FROM meal ORDER BY id DESC LIMIT 30"
            )
        ]

    def recall(self, meal):
        row = self.db.execute("SELECT snapshot FROM meal WHERE id=?", [meal]).fetchone()
        if not row:
            raise ValueError("No such meal")
        return json.loads(row[0])

    def memories(self):
        rows = self.db.execute("""SELECT m.food,m.term,m.unit,m.grams_per_unit,m.meal FROM measured m
          LEFT JOIN forgotten f USING(food,term,unit) WHERE m.meal>coalesce(f.through_meal,0)
          ORDER BY m.meal DESC,m.pos DESC""")
        result = {}
        for food, term, unit, g, meal in rows:
            result.setdefault(
                (food, term, unit),
                {"food": food, "term": term, "unit": unit, "grams": g, "meal": meal},
            )
        return list(result.values())

    def forget(self, food, term, unit):
        with self.db:
            self.db.execute(
                """INSERT OR REPLACE INTO forgotten SELECT food,term,unit,max(meal) FROM measured
                WHERE food=? AND term=? AND unit=? GROUP BY food,term,unit""",
                [food, term, unit],
            )

    def save(self, token, title, snapshot):
        if snapshot["question"] or not snapshot["items"]:
            raise ValueError("Finish the review first")
        with self.db:
            cur = self.db.execute(
                "INSERT INTO meal(token,logged_at,title,snapshot) VALUES(?,?,?,?)",
                [
                    token,
                    datetime.now(UTC).isoformat(),
                    title,
                    json.dumps(snapshot, allow_nan=False),
                ],
            )
            key = cur.lastrowid
            for pos, row in enumerate(snapshot["items"], 1):
                self.db.execute(
                    "INSERT INTO ate VALUES(?,?,?,?,?)",
                    [key, pos, row.get("id"), row.get("eaten_g"), row["basis"]],
                )
                if (
                    row.get("remember")
                    and row["basis"] == "weighed"
                    and row.get("unit") in ("cup", "tbsp", "tsp")
                    and row.get("qty", 0) > 0
                ):
                    self.db.execute(
                        "INSERT INTO measured VALUES(?,?,?,?,?,?)",
                        [
                            key,
                            pos,
                            row["id"],
                            row["term"],
                            row["unit"],
                            row["grams"] / row["qty"],
                        ],
                    )
        return key
