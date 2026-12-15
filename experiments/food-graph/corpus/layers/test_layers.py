"""Small offline checks. No corpus, network or model required."""

import json
import tempfile
import unittest
from pathlib import Path

import duckdb
from agent import ask
from amounts import split_amount
from derive import breakdown
from products import gtin_macro
from review import apply


class Measures(unittest.TestCase):
    def test_container(self):
        result = split_amount(
            "(14.5 oz.) muir glentm organic fire roasted tomatoes",
            "1 can (14.5 oz.) Muir Glen™ organic fire roasted diced tomatoes",
            1,
            1,
            "can",
        )
        self.assertEqual(
            result,
            (
                "muir glen organic fire roasted diced tomatoes",
                "can",
                14.5,
                "oz",
                "per package",
                411.068085,
            ),
        )
        self.assertAlmostEqual(
            split_amount("tomatoes", "2 cans (14 oz each) tomatoes", 2, 2, "can")[-1],
            793.786648,
        )

    def test_ambiguity(self):
        for raw in [
            "2 cans (14 oz) tomatoes",
            "2 cans (14 fl oz each) tomatoes",
            "2 cans (1,500 g each) tomatoes",
        ]:
            self.assertIsNone(split_amount("tomatoes", raw, 2, 2, "can")[-1])
        self.assertIsNone(split_amount("2% milk", "2% milk", None, None, None))
        self.assertIsNone(
            split_amount("1/0 oz pepper", "1/0 oz pepper", None, None, None)
        )
        self.assertEqual(split_amount("15 g", "15 g", 15, 15, "g")[4], "unresolved")

    def test_alternate(self):
        self.assertEqual(
            split_amount("(100 g) sugar", "1/2 cup (100 g) sugar", 0.5, 0.5, "cup"),
            ("sugar", None, 100.0, "g", "alternate", None),
        )

    def test_codes(self):
        with duckdb.connect() as d:
            gtin_macro(d)
            for code in ["725342447268", "0725342447268", "00725342447268"]:
                self.assertEqual(
                    d.execute("select gtin14(?)", [code]).fetchone()[0],
                    "00725342447268",
                )
            for code in [
                "725342447260",
                "00000000",
                "1234",
                "-725342447268",
                "725342447268ext",
                "",
            ]:
                self.assertIsNone(d.execute("select gtin14(?)", [code]).fetchone()[0])


class Reasoning(unittest.TestCase):
    def test_measured_frontier(self):
        profiles = {
            "hummus": {"protein": 7},
            "bread": {"protein": 10},
            "chickpeas": {"protein": 8},
        }
        foods = {
            "wrap": (200, [("bread", 100), ("hummus", 100)]),
            "hummus": (200, [("chickpeas", 160)]),
        }
        rows = breakdown("wrap", 100, profiles.get, foods.get)
        self.assertEqual([x[1] for x in rows], [50, 50])
        self.assertAlmostEqual(sum(g * v["protein"] / 100 for _, g, v in rows), 8.5)
        del profiles["hummus"]
        self.assertEqual(breakdown("wrap", 100, profiles.get, foods.get)[1][1], 40)

    def test_no_guessing(self):
        for yield_g in [0, None, 100, float("nan")]:
            with self.assertRaises(ValueError):
                breakdown(
                    "a", 50, lambda _: None, lambda f, mass=yield_g: (mass, [("a", 10)])
                )

    def test_ledger(self):
        with tempfile.TemporaryDirectory() as tmp, duckdb.connect() as d:
            d.execute("""CREATE TABLE interpreted AS SELECT 42 parent,2 pos,'100 g spinach' AS raw;
                 CREATE TABLE measurements AS SELECT 7 food,'usda' AS source;
                 CREATE TABLE ledger(seq INTEGER PRIMARY KEY,parent INTEGER,pos INTEGER,raw VARCHAR,target INTEGER,action VARCHAR,reviewer VARCHAR,reason VARCHAR)""")
            path = Path(tmp) / "reviews.jsonl"

            def change(seq, action, raw="100 g spinach"):
                return json.dumps(
                    {
                        "seq": seq,
                        "parent": 42,
                        "pos": 2,
                        "raw": raw,
                        "target": 7,
                        "action": action,
                        "reviewer": "editor",
                        "reason": "source check",
                    }
                )

            path.write_text(change(1, "approve") + "\n" + change(2, "revoke"))
            apply(d, path)
            self.assertEqual(
                d.execute(
                    "SELECT action FROM ledger ORDER BY seq DESC LIMIT 1"
                ).fetchone()[0],
                "revoke",
            )
            path.write_text(change(1, "approve", "100 g potatoes"))
            with self.assertRaises(ValueError):
                apply(d, path)

    def test_unsupported(self):
        result = ask(
            None, "Can this cure me?", lambda *_: {"term": "food", "tool": "unknown"}
        )
        self.assertFalse(result["facts"][0]["ids"])


if __name__ == "__main__":
    unittest.main()
