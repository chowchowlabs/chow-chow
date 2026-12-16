import os
import unittest
from unittest.mock import patch

from flask import Flask
from werkzeug.exceptions import BadRequest, NotFound

from companion import food_graph, gemini, meal_specialist, studio


class GraphRouting(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, CHOW_GRAPH_ROOT="/test/snapshot"))
        app = Flask(__name__)
        app.register_blueprint(studio.bp)
        self.client = app.test_client()

    def test_authorize_before_graph(self):
        with (
            patch.object(studio, "profile_state", side_effect=NotFound()),
            patch.object(food_graph, "lookup") as lookup,
        ):
            response = self.client.post(
                "/api/live/food-graph", json={"profile": "other"}
            )
            self.assertEqual(response.status_code, 404)
            lookup.assert_not_called()

    def test_bad_graph_arguments_never_reach_reader(self):
        with patch.object(food_graph, "reader") as reader:
            for fields in (
                {"food": "oil", "intent": "compare"},
                {"food": "tomato", "intent": "write"},
                {"intent": "pair", "food": "lemon", "query": "arbitrary"},
            ):
                with self.assertRaises(BadRequest):
                    food_graph.lookup(fields)
            reader.assert_not_called()

    def test_only_opted_in_text_chat_has_graph_skill(self):
        with patch.object(gemini, "cancellable_response") as response:
            for root in ("", "/test/snapshot"):
                with patch.dict(os.environ, CHOW_GRAPH_ROOT=root):
                    gemini.text_turn({"contents": [{}], "stream": True})
                    packet = response.call_args.args[1]
                    tools = packet["tools"][0]["functionDeclarations"]
                    self.assertEqual(
                        any(t["name"] == "explore_food" for t in tools), bool(root)
                    )
                    self.assertEqual(
                        food_graph.instructions()
                        in packet["systemInstruction"]["parts"][0]["text"],
                        bool(root),
                    )

    def test_fallback_keeps_original_records_and_status(self):
        name = {"food": "laung", "keyword": "laung"}
        with patch.object(
            food_graph, "lookup", return_value={"concept": "cloves", "trail": []}
        ) as lookup:
            for status in ("matched", "error"):
                row = {"status": status}
                self.assertIs(food_graph.supplement(row, name), row)
            lookup.assert_not_called()
            row = {"status": "ambiguous", "matches": [{"id": 55}]}
            result = food_graph.supplement(row, name)
            self.assertEqual(result["graph_hint"]["concept"], "cloves")
            self.assertEqual(result["matches"], row["matches"])
            self.assertEqual(result["status"], "ambiguous")
            self.assertNotIn("graph_hint", row)

    def test_graph_failure_keeps_catalog_usable(self):
        with patch.object(food_graph, "reader", side_effect=TimeoutError()):
            row = food_graph.supplement({"status": "no_match"}, {"keyword": "thing"})
            self.assertEqual(row["graph_hint"]["status"], "unavailable")
            self.assertEqual(row["status"], "no_match")

    def test_voice_graph_decision_cannot_write(self):
        args = {"intent": "replace", "food": "sour cream", "dish": "taco"}
        action = {"action": "explore_food", "graph": args, "save": True, "edits": [{}]}
        with patch.object(meal_specialist.ai, "generate", return_value=action):
            plan = meal_specialist.plan({"words": "What can I substitute?"})
            self.assertEqual(plan, {"action": "explore_food", "graph": args})
