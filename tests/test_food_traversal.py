"""Optional acceptance checks against the local knowledge-04 snapshot."""

import os
import unittest
from unittest.mock import patch


@unittest.skipUnless(os.getenv("CHOW_GRAPH_ROOT"), "set CHOW_GRAPH_ROOT to a snapshot")
class FoodTraversalTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from companion.food_traversal import FoodTraversal

        cls.graph = FoodTraversal(os.environ["CHOW_GRAPH_ROOT"])
        cls.addClassCleanup(cls.graph.close)

    def test_swaps_use_alternatives(self):
        data = self.graph.lookup("sour cream", "replace", "taco")
        self.assertIn({"food": "greek yogurt", "recipes": 49}, data["evidence"])
        self.assertIn("same line", data["trail"][1]["label"])

    def test_missing_dish_never_broadens(self):
        data = self.graph.lookup("sour cream", "replace", "impossibledish123")
        self.assertEqual(data["status"], "no_evidence")
        self.assertFalse(data["evidence"])

    def test_pairing_is_separate(self):
        data = self.graph.lookup("canned tomato", "pair")
        self.assertEqual(data["evidence"][0]["food"], "garlic")
        self.assertIn("Co-occurrence", data["limit"])

    def test_name_and_phrase(self):
        self.assertEqual(self.graph.lookup("laung")["concept"], "cloves")
        data = self.graph.lookup("extra large eggs", "replace")
        self.assertEqual(data["status"], "phrase_only")
        self.assertEqual(data["recipe_count"], 419)
        self.assertFalse(data["evidence"])
        self.assertEqual(
            self.graph.lookup("unrecognized food zzzz")["status"], "unknown"
        )

    def test_compare_on_common_basis(self):
        data = self.graph.lookup("ghee", "compare", other="olive oil", nutrient="fat")
        self.assertEqual([i["per_100g"] for i in data["evidence"]], [99.48, 100])
        self.assertIn("Proposed", data["limit"])
        with self.assertRaises(ValueError):
            self.graph.lookup("ghee", "compare")

    def test_multiple_senses_require_clarification(self):
        with patch.object(self.graph, "concept", return_value=[("1", "A"), ("2", "B")]):
            data = self.graph.lookup("example", "replace")
            self.assertEqual(data["status"], "ambiguous")
            self.assertFalse(data["evidence"])
