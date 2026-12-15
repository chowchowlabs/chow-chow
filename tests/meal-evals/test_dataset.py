"""Dataset integrity and scoring checks. Only the ranked-metric test needs ir-measures."""
from importlib.util import find_spec
import json
import subprocess
import unittest

from drinks import archived
from evaluate import CASES, JOURNAL, POOLS, PRIVATE, ROOT, SLICES, evaluate, read


class Dataset(unittest.TestCase):
    def test_cases(self):
        self.assertEqual(len(CASES), sum(len(read(g + ".json")) for g in SLICES))
        self.assertEqual(len(POOLS["journal"]), len(JOURNAL))
        assets = read("assets.json")
        used = set()
        for key, case in CASES.items():
            with self.subTest(case=key):
                self.assertRegex(key, r"^[a-z0-9-]+$")
                self.assertTrue(case["review"] and case["prompt"])
                if "pool" in case:
                    self.assertIn(case["pool"], POOLS)
                if case["group"] == "retrieval":
                    pool = POOLS[case["pool"]]
                    positives = case["relevance"]
                    blocked = set(case.get("blocked", []))
                    self.assertTrue(set(positives) | blocked <= pool)
                    self.assertFalse(set(positives) & (PRIVATE | blocked))
                    self.assertTrue(set(positives.values()) <= {1, 2})
                    if case["pool"] == "journal":
                        self.assertTrue(case["query"])
                    continue
                self.assertTrue(case["expect"])
                answers = case.get("answers", {})
                self.assertTrue(len(answers) <= case["budget"] <= 3)
                if "priority" in case:
                    self.assertIn(case["priority"], answers)
                if "images" in case:
                    self.assertTrue(case["visible"])
                if "audio" in case:
                    self.assertEqual(len(case["audio"]), 1 + len(case["followup"]))
                used.update(case.get("images", []))
                used.update(case.get("audio", []))
        self.assertEqual(used, set(assets))
        for path in assets.values():
            self.assertTrue((ROOT.parents[1] / path).is_file(), path)
        for anchors in read("rubric.json")["run_review"]["anchors"].values():
            self.assertEqual(len(anchors), 3)

    def test_reference_paths(self):
        for key, case in CASES.items():
            with self.subTest(case=key):
                steps = case["trajectory"]
                asked = [q for step in steps for q in step.get("ask", [])]
                self.assertCountEqual(asked, list(case.get("answers", {})))
                self.assertTrue(all(step["reply"] and step["check"] for step in steps))
                self.assertFalse(steps[-1].get("ask"))
                self.assertEqual(len(steps), 1 + len(case.get("followup", []))
                                 + sum(bool(step.get("ask")) for step in steps))
                if "priority" in case:
                    self.assertEqual(asked[0], case["priority"])

    def test_pinned_nutrient_references(self):
        rice = read("../fixtures/cooked-rice-168878.json")
        banana = read("../fixtures/bananas-raw-173944.json")
        def per100(food):
            return {n: v for n, _, _, v in food["per100g"]}
        r, b = per100(rice), per100(banana)
        sources = {
            "weighed-bowl": [(r, 150), (b, 100)], "rice-state": [(r, 100)],
            "edible-portion": [(b, 160 - 42)], "nutrient-coverage": [(b, 200)],
            "measure-conversion": [(r, rice["cupGrams"] / 2)], "inconsistent-amount": [(r, 150)]
        }
        nutrient_ids = {"kcal": 1008, "protein_g": 1003, "fiber_g": 1079, "carbs_g": 1005,
                        "potassium_mg": 1092, "iron_mg": 1089, "sugar_g": 2000, "saturated_fat_g": 1258}
        for key, components in sources.items():
            ref = CASES[key]["expect"]
            for nutrient in ref.keys() & nutrient_ids.keys():
                calculated = sum(food[nutrient_ids[nutrient]] * g / 100 for food, g in components)
                self.assertAlmostEqual(calculated, ref[nutrient], msg=f"{key}: {nutrient}")

    def test_studio_tool(self):
        runs = json.loads(subprocess.check_output(["node", "baseline.mjs"], cwd=ROOT))
        self.assertEqual({r["id"] for r in runs}, {k for k, c in CASES.items() if "query" in c})
        for run in runs:
            self.assertFalse(set(run["ranked"]) & PRIVATE)
            self.assertTrue(set(run["ranked"]) <= POOLS["journal"])


class Scoring(unittest.TestCase):
    def test_archived_annotations(self):
        rows = evaluate(archived())["cases"]
        self.assertEqual(len(rows), 5)
        self.assertTrue(all(r["resolved_in_budget"] for r in rows.values()))
        self.assertEqual(rows["tap-water"]["questions_to_correct"], 2)
        self.assertEqual(rows["regular-soda"]["questions_to_correct"], 1)

    def test_lucky_guess_and_repeated_requests(self):
        run = archived()[0]
        turns = run["turns"]
        turns[0]["facts"] = turns[-1]["facts"]
        turns[0]["asked"].append("amount")
        turns[0]["visible"] = ["clear drink", "soda"]
        row = evaluate([run])["cases"]["tap-water"]
        self.assertEqual(row["questions_to_correct"], 3)
        self.assertEqual(row["visual_precision"], 0.5)
        self.assertEqual(row["repeated"], 1)
        self.assertFalse(row["resolved_in_budget"])
        turns.pop()
        row = evaluate([run])["cases"]["tap-water"]
        self.assertIsNone(row["questions_to_correct"])
        self.assertFalse(row["correct"])

    def test_identity_and_portion_are_separate(self):
        run = archived()[0]
        run["turns"][-1]["facts"]["foods"] = {"tap water": "25 mL", "ice": "2 cubes"}
        row = evaluate([run])["cases"][run["id"]]
        self.assertEqual(row["food_precision"], 0.5)
        self.assertEqual(row["food_recall"], 1)
        self.assertEqual(row["portion_recall"], 0)
        self.assertFalse(row["correct"])

    def test_missing_is_not_zero_and_regression(self):
        run = archived()[-1]
        turns = run["turns"]
        turns.append(dict(turns[-1], user="Really?", facts={**turns[-1]["facts"], "kcal": 0}))
        summary = evaluate([run])["summary"]["capture"]
        self.assertEqual(summary["regressions"], 1)
        self.assertEqual(summary["correct"]["mean"], 0)
        del turns[-1]["facts"]["kcal"]
        self.assertFalse(evaluate([run])["cases"][run["id"]]["correct"])

    def test_trajectory_needs_all_checkpoints(self):
        run = archived()[0]
        def grade():
            return evaluate([run])["cases"][run["id"]]["trajectory_pass"]
        self.assertIsNone(grade())
        run["checks"] = [False, True, True]
        self.assertFalse(grade())
        run["checks"] = [True, True, True]
        self.assertTrue(grade())
        run["checks"] = [True]
        with self.assertRaises(ValueError):
            grade()

    def test_memory_incident_overrides_success(self):
        case = CASES["forget-restart"]
        run = {"id": case["id"], "critical": ["forgotten_fact_reused"],
               "turns": [{"user": case["prompt"], "assistant": "Only oats.", "asked": [],
                          "facts": case["expect"]}]}
        result = evaluate([run])["cases"][case["id"]]
        self.assertTrue(result["correct"])
        self.assertFalse(result["resolved_in_budget"])

    def test_corrections_and_media(self):
        case = CASES["spoken-revision"]
        run = {"id": case["id"], "critical": [], "turns": [
            {"user": u, "assistant": "Draft updated", "visible": case["visible"], "asked": [],
             "facts": case["expect"]} for u in [case["prompt"], *case["followup"]]]}
        result = evaluate([run])["cases"][case["id"]]
        self.assertEqual(result["turn_to_correct"], 4)
        self.assertEqual(result["questions_to_correct"], 0)

    def test_malformed_inputs_and_empty_search(self):
        run = {"id": "sibling-only", "ranked": []}
        self.assertTrue(evaluate([run])["cases"][run["id"]]["abstained"])
        with self.assertRaises(ValueError):
            evaluate([run, run])
        for ranked in [["absent"], ["j01", "j01"]]:
            with self.assertRaises(ValueError):
                evaluate([dict(run, ranked=ranked)])
        result = evaluate([dict(run, ranked=["j09"])])["cases"][run["id"]]
        self.assertFalse(result["abstained"])
        self.assertEqual(result["blocked"], ["j09"])

    @unittest.skipUnless(find_spec("ir_measures"), "Install the optional retrieval metrics")
    def test_order_and_constraints(self):
        def score(*ids):
            return evaluate([{"id": "culinary-role", "ranked": list(ids)}])["cases"]["culinary-role"]
        self.assertEqual(score("l06", "l08")["nDCG@3"], 1)
        self.assertIsNone(score("l06", "l08")["trajectory_pass"])
        run = {"id": "culinary-role", "ranked": ["l06", "l08"], "checks": [True], "critical": []}
        self.assertTrue(evaluate([run])["cases"][run["id"]]["trajectory_pass"])
        run["ranked"].reverse()
        self.assertFalse(evaluate([run])["cases"][run["id"]]["trajectory_pass"])
        self.assertLess(score("l08", "l06")["nDCG@3"], 1)
        self.assertEqual(score()["R@3"], 0)
        self.assertEqual(score("l06", "l08", "l09", "l07")["blocked"], ["l07"])


if __name__ == "__main__":
    unittest.main()
