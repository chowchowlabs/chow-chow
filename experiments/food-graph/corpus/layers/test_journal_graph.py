"""Check the language-model-free tool boundary with small, isolated reference fixtures."""

import threading
import unittest
from unittest.mock import Mock

from journal_graph import JournalGraph


class GraphTests(unittest.TestCase):
    def setUp(self):
        g = JournalGraph.__new__(JournalGraph)
        g.graph = Mock()
        g.graph.sql.return_value = [("Rye", "fdc")]
        g.source = Mock()
        g.source.nutrients.side_effect = lambda key: (
            {"kcal": 300, "protein": 8} if key == 400000001 else {"kcal": 200}
        )
        g.source.measure.return_value = {
            "id": 1,
            "low": 120,
            "median": 125,
            "high": 140,
            "sites": 529,
        }
        g.lock = threading.Lock()
        self.g = g

    def test_owner_values_are_separate_from_graph(self):
        args = {"food": "all-purpose flour", "unit": "cup", "quantity": 2}
        a = self.g.run("estimate_quantity", args, {("all purpose flour", "cup"): 132})
        self.assertEqual(a["usual_grams"], 264)
        self.assertEqual(a["graph_grams"], {"median": 250, "low": 240, "high": 280})
        self.assertNotIn("usual_grams", self.g.run("estimate_quantity", args))
        with self.assertRaises(ValueError):
            self.g.run("estimate_quantity", {**args, "memory": {}})

    def test_no_imputation_or_invalid_basis(self):
        rows = [
            {"food_id": 400000001, "grams": 100},
            {"food_id": 400000002, "grams": 10},
        ]
        result = self.g.run("calculate_nutrition", {"items": rows, "share": 0.25})
        self.assertEqual(result["totals"], {"kcal": 80})
        self.assertIn("protein", result["unavailable"])
        for invalid in (True, 0, float("nan"), -5):
            with self.assertRaises(ValueError):
                self.g.calculate([{"food_id": 400000001, "grams": invalid}])
        with self.assertRaises(ValueError):
            self.g.calculate([{"food_id": 22, "grams": 1}])
        self.assertEqual(
            self.g.calculate([{"food_id": 22, "servings": 2}])["totals"]["kcal"], 400
        )

    def test_survey_codes_are_not_fdc_ids(self):
        self.g.source.find.return_value = [
            {"id": 263107010, "kind": "survey", "name": "Banana, raw"},
            {"id": 400173944, "kind": "fdc", "name": "Bananas, raw"},
        ]
        survey, fdc = self.g.search("raw banana")["matches"]
        self.assertNotIn("source_fdc_id", survey)
        self.assertEqual(fdc["source_fdc_id"], 173944)
        self.assertEqual(self.g.reference(400173944)["source_fdc_id"], 173944)

    def test_bounds_and_cycles(self):
        self.g.graph.paths.return_value = [[200000001, "Self", 100]]
        self.assertEqual(len(self.g.expand(200000001, 3)["edges"]), 1)
        self.g.graph.paths.return_value = [[200000002, "Child", 1]] * 33
        result = self.g.expand(200000001)
        self.assertTrue(result["truncated"])
        self.assertEqual(len(result["edges"]), 32)
        with self.assertRaises(ValueError):
            self.g.run("sql", {})
        with self.assertRaises(ValueError):
            self.g.run("expand_food", {"food_id": 1, "depth": 5})

    def test_missing_label_and_sparse_coverage(self):
        self.g.source.measure.return_value["sites"] = 3
        self.assertNotIn("graph_grams", self.g.measure("rye", "cup", memory={}))
        self.g.source.find.return_value = [
            {"id": 802000001, "name": "Rye", "alert": True}
        ]
        q = self.g.clarify(
            [{"food": "rye", "quantity": 1, "unit": "g", "food_id": 802000001}],
            share=1,
            memory={},
        )
        self.assertEqual(q["questions"][0]["kind"], "label")
