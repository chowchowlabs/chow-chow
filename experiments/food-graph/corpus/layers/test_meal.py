"""Synthetic conversation tests without a local model or full graph."""

import tempfile
import unittest

from meal import Meal, parse_item, portion, split_meal
from meal_lab import Lab
from personal import Journal


def echo(prompt, _schema):
    return {"parts": prompt.split("Text ")[-1], "action": "meal"}


class Demo:
    def find(self, term):
        if term in ("rye", "sugar"):
            return [{"id": 400000001, "name": term, "kind": "fdc"}]
        return []

    def nutrients(self, key):
        return {"kcal": 300, "protein": 10}

    def types(self, *args):
        return []

    def composition(self, *args):
        return []

    def portions(self, *args):
        return []

    def suggestions(self, *args):
        return []

    def measure(self, term, unit):
        return (
            {"id": 99, "sites": 22, "lines": 75, "low": 100, "median": 125, "high": 140}
            if unit == "cup"
            else None
        )


class Personal(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.mira = Journal(folder.name)
        self.addCleanup(self.mira.close)
        self.other = Journal(folder.name, "Rowan")
        self.addCleanup(self.other.close)
        self.sources = Demo()
        self.session = Meal(self.sources, self.mira, echo)

    def test_graph_bounds(self):
        a = self.session
        self.assertEqual(a.start("I used 2 cups rye")["question"]["kind"], "amount")
        a.answer("Use estimate")
        result = a.answer("2 of 8")
        self.assertEqual(result["totals"]["kcal"], [187.5, 150, 210])
        self.assertEqual(result["status"], "estimated")
        self.mira.save(a.token, a.title, result)
        self.assertFalse(self.mira.memories())

    def test_teaching(self):
        a = self.session
        a.start("I used 2 cups rye")
        self.assertEqual(a.answer("I weighed 280 g")["question"]["kind"], "memory")
        a.answer("Remember")
        result = a.answer("Half")
        self.assertFalse(self.mira.memories())
        self.mira.save(a.token, a.title, result)
        self.assertEqual(self.mira.memories()[0]["grams"], 140)
        self.assertFalse(self.other.memories())
        b = Meal(self.sources, self.mira, echo)
        b.start("I had 1 cup rye")
        self.assertEqual(b.answer("Use my usual")["totals"]["kcal"][0], 420)
        for food in ("1 tbsp rye", "1 cup sugar"):
            q = Meal(self.sources, self.mira, echo).start("I had " + food)["question"]
            self.assertFalse(any("usual" in c for c in q["choices"]))
        self.mira.forget(400000001, "rye", "cup")
        self.assertFalse(self.mira.memories())
        self.assertEqual(self.mira.recall(1)["totals"]["kcal"][0], 420)

    def test_unknowns(self):
        a = self.session
        a.start("I ate 100 g rye, unknown")
        result = a.answer("Leave unknown")
        self.assertEqual(result["totals"], {})
        self.assertEqual(result["items"][0]["values"]["kcal"][0], 300)
        fixed = a.replace(1, "30 g sugar")
        self.assertEqual(fixed["totals"]["kcal"][0], 390)

    def test_unsupported(self):
        for raw in (
            "2 cups (125 g) rye",
            "-90 g rye",
            "15 to 20 g rye",
            "0 g rye",
            "1/0 cup rye",
        ):
            with self.assertRaises(ValueError):
                parse_item(raw)
        for bad in ("150%", "2/1", "3 of 2"):
            with self.assertRaises(ValueError):
                portion(bad)
        self.assertEqual(portion("25%"), 0.25)
        self.assertEqual(parse_item("1 1/2 cups rye")["qty"], 1.5)

    def test_estimate_does_not_become_memory(self):
        a = self.session
        a.start("I had 1 cup rye")
        result = a.answer("about 125 g")
        self.assertEqual(result["status"], "estimated")
        self.assertNotIn("remember", result["items"][0])

    def test_no_model_invention(self):
        def tamper(*_):
            return {"action": "meal", "parts": "400 g cheese"}

        parts, _ = split_meal("I had 100 g rye", tamper)
        self.assertEqual((parts[0]["term"], parts[0]["qty"]), ("rye", 100))

    def test_review_and_duplicate_guards(self):
        lab = Lab(self.sources, self.mira)
        a = self.session
        a.start("I had a cup of rye")
        lab.drafts[a.token] = a
        with self.assertRaises(ValueError):
            lab.process({"action": "save", "token": a.token})
        with self.assertRaises(ValueError):
            lab.process({"action": "answer", "token": a.token, "text": "-15 g"})
        result = lab.process({"action": "answer", "token": a.token, "text": "125 g"})
        with self.assertRaises(ValueError):
            lab.process({"action": "answer", "token": a.token, "text": "120 g"})
        body = {"action": "save", "token": result["token"]}
        lab.process(body)
        with self.assertRaises(ValueError):
            lab.process(body)
        self.assertEqual(len(self.mira.history()), 1)

    def test_repeat_no_stale_values(self):
        a = self.session
        result = a.start("I ate 100 g rye")
        self.mira.save(a.token, a.title, result)
        b = Meal(self.sources, self.mira, echo)
        b.start("Repeat my last meal")
        self.assertFalse(b.answer("Leave unknown")["totals"])


if __name__ == "__main__":
    unittest.main()
