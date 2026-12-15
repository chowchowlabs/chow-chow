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

    def test_one_question_changes_after_reply_and_skips_declined_details(self):
        self.g.source.find.return_value = [{"id": 400000001, "name": "Rye"}]
        rows = [
            {
                "food": "healthy",
                "unclear": True,
                "quantity": 1,
                "unit": "tsp",
            },
            {"food": "rye", "identified": True, "quantity": 300, "unit": "g"},
        ]
        plan = self.g.clarify(rows, memory={})
        self.g.source.find.assert_called_once_with("rye")
        self.assertEqual(plan["questions"][0]["kind"], "share")
        self.assertIn("1 of 2", plan["questions"][0]["reason"])
        self.assertAlmostEqual(plan["questions"][0]["priority"], 70875)
        known = self.g.clarify(rows, share=0.25, memory={})
        self.assertIn("healthy", known["next_question"])
        self.assertIsNone(known["questions"][0]["priority"])
        rows[0]["deferred"] = True
        stop = self.g.clarify(rows, share=0.25, memory={}, allow_estimates=True)
        self.assertIsNone(stop["next_question"])
        self.assertEqual(stop["deferred"], [0])
        self.assertFalse(stop["estimates"])
        self.assertIsNone(
            self.g.clarify(rows, share_deferred=True, memory={})["next_question"]
        )

    def test_do_not_require_customer_to_fix_missing_profiles(self):
        self.g.source.find.return_value = []
        clear = {
            "food": "boiled lentils no salt",
            "quantity": 300,
            "unit": "g",
            "identified": True,
        }
        unclear = {"food": "uncertain", "unclear": True}
        plan = self.g.clarify([clear, unclear], memory={})
        self.assertEqual(plan["unavailable"], [0])
        self.assertEqual(plan["questions"][0]["kind"], "share")
        self.assertIsNone(plan["questions"][0]["priority"])
        self.assertIsNone(self.g.clarify([clear], share=1, memory={})["next_question"])
        self.g.source.find.return_value = [{"id": 400000002}]
        result = self.g.clarify([clear], goal="protein", share=1, memory={})
        self.assertEqual(result["unavailable"], [0])

    def test_no_partial_signed_score_and_label_still_first(self):
        self.g.source.wang_matches.return_value = [{"id": 400000001}]
        self.g.source.nutrients.side_effect = lambda key: {"fii": -2}
        items = [
            {"food": "rye", "food_id": 400000001, "quantity": 100, "unit": "g"},
            {"food": "unclear", "unclear": True},
        ]
        plan = self.g.clarify(items, goal="fii", memory={})
        self.assertTrue(all(q["priority"] is None for q in plan["questions"]))
        self.g.source.find.side_effect = lambda t: [
            {"id": 400000001, "alert": t == "label"}
        ]
        self.g.source.nutrients.side_effect = lambda key: {"kcal": 300}
        plan = self.g.clarify(items + [{"food": "label"}], memory={})
        self.assertEqual(plan["questions"][0]["kind"], "label")

    def test_combined_estimate_budget_and_personal_confirmation(self):
        self.g.source.find.return_value = [{"id": 400000001}]
        self.g.source.portions.return_value = []
        item = {"food": "rye", "quantity": 0.2, "unit": "cup", "identified": True}

        def ask(items, memory=None, allow=True):
            return self.g.clarify(
                items, share=1, memory=memory or {}, allow_estimates=allow
            )

        self.assertIsNotNone(ask([item], allow=False)["next_question"])
        plan = ask([item])
        self.assertIsNone(plan["next_question"])
        self.assertEqual(
            plan["estimates"][0]["batch_grams"], {"low": 24, "median": 25, "high": 28}
        )
        self.assertIsNotNone(ask([item, item])["next_question"])
        self.assertIn("26 g", ask([item], {("rye", "cup"): 130})["next_question"])
        self.assertFalse(
            ask([item, {"food": "noise", "unclear": True, "deferred": True}])[
                "estimates"
            ]
        )
        self.g.source.measure.return_value = None
        self.g.source.portions.return_value = [("1.0  cup", 120)]
        self.assertIsNone(ask([item])["next_question"])
        self.g.source.portions.return_value.append(("1 cup", 155))
        self.assertIsNotNone(ask([item])["next_question"])

    def test_no_contradictory_or_implicit_permissions(self):
        for args in [
            {"share": 1, "share_deferred": True},
            {"allow_estimates": "false"},
            {"items": [{"food": "unknown", "unclear": True, "food_id": 400000001}]},
            {"items": [{"food": "unknown", "unclear": True, "identified": True}]},
            {"items": [{"food": "rye", "deferred": "no"}]},
        ]:
            with self.assertRaises(ValueError):
                self.g.run("rank_clarifications", {"items": [{"food": "rye"}], **args})

    def test_history_can_change_order_but_never_supplies_intake(self):
        self.g.source.find.return_value = [{"id": 400000001}]
        self.g.source.portions.return_value = []
        a = {"food": "rye", "identified": True, "unit": "cup", "quantity": 1}
        b = {**a, "food": "wheat", "quantity": 0.9}
        args = {"items": [a, b], "share": 1, "direct": True}
        profile = {"answers": {("rye", "weight"): (0, 3), ("wheat", "weight"): (2, 2)}}
        personalized = self.g.run("rank_clarifications", args, profile=profile)
        self.assertEqual(personalized["questions"][0]["index"], 1)
        self.assertGreater(personalized["questions"][0]["chance"], 0.85)
        self.assertEqual(
            self.g.run("rank_clarifications", args)["questions"][0]["index"], 0
        )
        with self.assertRaises(ValueError):
            self.g.run("rank_clarifications", {**args, "profile": profile})
        args["items"] = [a]
        offer = self.g.run("rank_clarifications", args, profile=profile)
        self.assertIn("leave the weight open", offer["next_question"])
        self.assertEqual(offer["estimates"], [])
        args["items"] = [{**a, "unit": "g", "quantity": 80}]
        self.assertIsNone(
            self.g.run("rank_clarifications", args, profile=profile)["next_question"]
        )

    def test_usual_is_only_for_direct_missing_compatible_portions(self):
        self.g.source.find.return_value = [{"id": 400000001}]
        prior = {"quantity": 0.5, "unit": "cup", "count": 3, "fdc": 1}
        item = {"food": "rye", "identified": True}

        def ask(**kwargs):
            return self.g.clarify(
                [item], share=1, memory={}, profile={"habits": {"rye": prior}}, **kwargs
            )

        self.assertEqual(ask()["questions"][0]["form"], "amount")
        self.assertIn("½ cup", ask(direct=True)["next_question"])
        prior["fdc"] = 2
        self.assertNotIn("usual", ask(direct=True)["questions"][0])
        with self.assertRaises(ValueError):
            self.g.clarify([item], share=0.5, direct=True, memory={})
        item.update(identified=False, unclear=True)
        self.assertEqual(ask(direct=True)["questions"][0]["kind"], "clarify")
