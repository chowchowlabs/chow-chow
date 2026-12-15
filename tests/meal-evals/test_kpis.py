import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from drinks import archived
from evaluate import CASES, evaluate
from kpis import (COHORT, LOGGING, METRICS, SPEC, aggregate, contract, evidence, measurements,
                  violations, weighed)
from scorecard import from_events, from_reports, markdown


class Contract(unittest.TestCase):
    def test_registry_and_coverage(self):
        groups = SPEC["families"]
        self.assertEqual(len(METRICS), sum(len(g["metrics"]) for g in groups.values()))
        self.assertLessEqual(LOGGING | COHORT.keys(), CASES.keys())
        self.assertEqual(len(COHORT), sum(map(len, SPEC["question_cohorts"].values())))
        for k, m in METRICS.items():
            with self.subTest(metric=k):
                self.assertTrue(m["owner"] and m["definition"] and m["unit"])
                self.assertIn(m["gate"], ("block", "target", "monitor"))
                self.assertIn(m["source"], ("trace", "study", "instrument", "review"))
                self.assertEqual(m["target"] is None, m["gate"] == "monitor")
                if m["stat"] == "percentiles" and m["target"]:
                    self.assertEqual(list(m["target"]), ["50", "90", "95", "99"])
                    limits = list(m["target"].values())
                    self.assertEqual(sorted(limits), limits)
        for c in CASES.values():
            self.assertEqual(contract(c)["max_requests"], c.get("budget"))
        plate = contract(CASES["plate-intake"])
        self.assertEqual((plate["ideal_question_turns"], plate["max_requests"]), (2, 3))
        self.assertEqual(plate["p95_ms"]["photo_ms"], 6000)

    def test_question_effort_and_critical_incidents(self):
        run = archived()[0]
        run["turns"][0]["asked"] += ["amount"]
        run["critical"] = ["duplicate_write", "duplicate_write"]
        row = evaluate([run])["cases"][run["id"]]
        signals = measurements(CASES[run["id"]], run, row)
        self.assertEqual(signals["question_turns"], 2)
        self.assertEqual(signals["questions"], 3)
        self.assertEqual(signals["over_budget"], 1)
        self.assertEqual(sum(signals["repeat_rate"]), 1)
        self.assertEqual(signals["critical_incidents"], 1)
        self.assertIn("duplicate_write", violations(signals))
        self.assertFalse(signals["meal_resolution"])

    def test_cannot_override_trace_or_use_invalid_evidence(self):
        for values in ({"critical_incidents": 0}, {"save_ms": -1}, {"availability": 1.2},
                       {"save_ms": float("inf")}, {"save_ms": True}, {"typo": 0}):
            with self.assertRaises(ValueError):
                evidence("instrument", values)
        self.assertIn("allergen_exclusion", violations({"allergen_exclusion": [True, False]}))


class Aggregation(unittest.TestCase):
    def test_percentiles_pool_requests_and_preserve_small_samples(self):
        metric = aggregate([("a", {"photo_ms": [1] * 95}), ("b", {"photo_ms": [8000] * 5})])["photo_ms"]
        self.assertEqual(metric["values"], {"50": 1, "90": 1, "95": 1, "99": 8000})
        self.assertEqual(metric["status"]["95"], "insufficient")
        data = aggregate([("a", {"photo_ms": [5000] * 9000 + [7000] * 1000})])["photo_ms"]
        self.assertEqual(data["status"], {"50": "fail", "90": "fail", "95": "fail", "99": "pass"})

    def test_missing_results_and_critical_veto(self):
        data = aggregate([("a", {"trajectory_success": None, "save_ms": [1200, None]}),
                          ("b", {"trajectory_success": False})])
        self.assertEqual(data["trajectory_success"]["status"]["mean"], "fail")
        self.assertEqual(data["save_ms"]["status"]["95"], "incomplete")
        self.assertEqual(data["save_ms"]["eligible"], 2)
        self.assertEqual(data["save_ms"]["n"], 1)

    def test_near_zero_and_signed_bias(self):
        a = weighed({"kcal": 200, "protein_g": 2}, {"kcal": 100, "protein_g": 0})
        b = weighed({"kcal": 800}, {"kcal": 900, "protein_g": 5})
        self.assertNotIn("protein_g_ape", a)
        self.assertEqual(a["protein_g_absolute"], 2)
        result = aggregate([("a", a), ("b", b)])
        self.assertEqual(result["energy_bias"]["values"]["bias"], 0)
        self.assertEqual(result["kcal_ape"]["values"]["95"], 100)
        self.assertEqual(result["protein_g_ape"]["n"], 0)

    def test_separate_study_stages(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "events.json"
            path.write_text(json.dumps([{"id": "a", "stage": "initial", "reference": {"kcal": 100},
                                         "observed": {"kcal": 110}}]))
            self.assertIn("kcal_ape", from_events(path, "initial")["metrics"])
            with self.assertRaises(ValueError):
                from_events(path, "confirmed")


class Release(unittest.TestCase):
    def test_complete_only_after_independent_verified_runs(self):
        case = CASES["tap-water"]
        approval = dict(case_id=case["id"], decision="accept", version="1.0", reviewer_id="test",
                        evidence="test", reason="test", independent_answer="test")
        with TemporaryDirectory() as folder, patch("scorecard.CASES", {case["id"]: case}):
            def report(i, checks):
                run = dict(archived()[0], checks=checks, execution_id=str(i))
                output = dict(mode="observations", run=run, contract=contract(case), passed=True)
                row = {"vars": {"case_id": case["id"]}, "success": True, "response": {"output": output}}
                path = Path(folder) / str(i)
                path.write_text(json.dumps({"evalId": str(i), "results": {"stats": {"errors": 0}, "results": [row]}}))
                return path
            paths = [report(i, [True] * 3) for i in range(3)]
            self.assertEqual(from_reports(paths, [approval])["gate"], "pass")
            self.assertEqual(from_reports(paths[:2], [approval])["gate"], "incomplete")
            with self.assertRaises(ValueError):
                from_reports([paths[0]] * 3, [approval])
            with self.assertRaises(ValueError):
                from_reports(paths, [])
            report(2, [None, True, True])
            self.assertEqual(from_reports(paths, [approval])["gate"], "incomplete")
            report(2, [False, True, True])
            card = from_reports(paths, [approval])
            self.assertEqual(card["gate"], "fail")
            self.assertIn("2/tap-water", markdown(card))
