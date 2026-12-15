"""Exercise planning on controlled scenarios where the correct ordering is known."""

import tempfile
import unittest
from unittest.mock import patch

from meal import Meal, split_meal
from meal_lab import Lab
from personal import Journal
from test_meal import Demo


class Profiles(Demo):
    def find(self, term):
        if term in ("rye", "sugar"):
            return [{"id": 400000001 + (term == "sugar"), "name": term, "kind": "fdc"}]
        return []

    def nutrients(self, key):
        return (
            {"kcal": 300, "protein": 10, "sodium": 100, "fii": -0.5}
            if key == 400000001
            else {"kcal": 400, "protein": 0, "sodium": 1}
        )

    def wang_matches(self, _):
        return []


class Planner(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.journal = Journal(folder.name)
        self.addCleanup(self.journal.close)
        self.sources = Profiles()

    def meal(self, **kwargs):
        return Meal(self.sources, self.journal, None, **kwargs)

    def test_changes_with_goal_and_recomputes(self):
        text = "I ate 1 cup rye and 1 cup sugar"
        a = self.meal()
        first = a.start(text)["question"]
        self.assertEqual(first["pos"], 1)
        self.assertGreater(
            first["ranking"][0]["priority"], first["ranking"][1]["priority"]
        )
        second = a.answer("130 g")["question"]
        self.assertEqual(second["pos"], 0)
        self.assertEqual(len(second["ranking"]), 1)
        self.assertEqual(a.answer("120 g")["totals"]["kcal"][0], 880)
        for goal in ("sodium", "protein"):
            self.assertEqual(self.meal(goal=goal).start(text)["question"]["pos"], 0)
        self.assertEqual(
            self.meal().start("I ate 2 cups rye and 1 cup sugar")["question"]["pos"], 0
        )

    def test_joint_budget_and_opt_in(self):
        tiny = "I ate 0.1 cup rye"
        self.assertEqual(self.meal().start(tiny)["question"]["kind"], "amount")
        a = self.meal(quick=True)
        auto = a.start(tiny)
        self.assertIsNone(auto["question"])
        self.assertTrue(auto["items"][0]["automatic"])
        self.assertEqual(auto["status"], "estimated")
        self.assertFalse(self.journal.history())
        self.assertEqual(a.replace(0, "0.1 cup rye")["question"]["kind"], "amount")
        self.assertIsNotNone(
            self.meal(quick=True).start(tiny + " and 0.1 cup sugar")["question"]
        )
        self.assertIsNotNone(
            self.meal(quick=True, goal="protein").start("I ate 1 cup sugar")["question"]
        )
        self.assertIsNotNone(
            self.meal(quick=True).start("I had about 0.1 cup rye")["question"]
        )
        self.assertIsNotNone(self.meal(quick=True).start("I had rye")["question"])

    def test_no_automatic_reuse_of_personal_or_sparse_weight(self):
        a = self.meal()
        a.start("I had 1 cup rye")
        a.answer("I weighed 130 g")
        result = a.answer("Remember")
        self.journal.save(a.token, a.title, result)
        q = self.meal(quick=True).start("I had 0.1 cup rye")["question"]
        self.assertTrue(q["choices"][0].startswith("Use my usual"))
        measure = self.sources.measure
        self.sources.measure = lambda *args: {**measure(*args), "sites": 2}
        q = self.meal(quick=True).start("I had 0.1 cup sugar")["question"]
        self.assertEqual(q["choices"], ["Leave unknown"])

    def test_share_resolves_or_stops(self):
        a = self.meal(quick=True)
        self.assertEqual(a.start("I used 1 cup rye")["question"]["kind"], "share")
        result = a.answer("Leave unknown")
        self.assertIsNone(result["question"])
        self.assertEqual(result["totals"], {})
        b = self.meal(quick=True)
        b.start("I used 1 cup rye")
        self.assertTrue(b.answer("1/10")["items"][0]["automatic"])

    def test_signed_ranges_and_missing_metrics(self):
        a = self.meal(goal="fii", quick=True)
        a.start("I ate 1 cup rye")
        self.assertEqual(
            a.answer("Use estimate")["totals"]["fii"], [-0.625, -0.7, -0.5]
        )
        b = self.meal(goal="fii")
        self.assertNotIn("fii", b.start("I ate 20 g sugar and 10 g rye")["totals"])

    def test_classifier_cannot_rewrite_or_force_a_split(self):
        def decide(*args):
            return {"join0": "split"}

        a = Meal(self.sources, self.journal, decide)
        entry = a.start("I had rye and sugar")
        self.assertEqual(entry["question"]["kind"], "split")
        self.assertEqual(a.answer("Keep together")["items"][0]["term"], "rye and sugar")
        for fake in (
            lambda *_: {"join0": "500 g butter"},
            lambda *_: (_ for _ in ()).throw(OSError()),
        ):
            rows, route = split_meal("I had rye and sugar", fake)
            self.assertEqual(rows[0]["term"], "rye and sugar")
            self.assertIn("unavailable", route)
        with self.assertRaises(ValueError):
            split_meal("I had -10 g rye and sugar", decide)

    def test_haiku_requires_server_and_per_meal_opt_in(self):
        body = {"action": "start", "text": "I had rye and sugar", "haiku": True}
        with self.assertRaises(ValueError):
            Lab(self.sources, self.journal, "rules").process(body)
        with patch("meal_lab.haiku", return_value={"join0": "split"}) as remote:
            lab = Lab(self.sources, self.journal, "rules", enable_haiku=True)
            lab.process({**body, "haiku": False})
            lab.process({**body, "text": "I ate 10 g rye"})
            remote.assert_not_called()
            result = lab.process(body)
            remote.assert_called_once()
            prompt, schema = remote.call_args.args
            self.assertNotIn("Mira", prompt)
            self.assertNotIn("10 g", prompt)
            self.assertEqual(list(schema), ["join0"])
            self.assertEqual(result["question"]["kind"], "split")
