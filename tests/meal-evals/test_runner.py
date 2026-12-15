from contextlib import contextmanager
from importlib.util import find_spec
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from runner import CASES, play
from evaluate import evaluate
from kpis import measurements


class Runner(unittest.TestCase):
    def test_no_answer_key_and_no_early_disclosure(self):
        requests = []

        @contextmanager
        def session(setup):
            self.assertEqual(set(setup), {"profile", "now", "setup"})

            def send(request):
                requests.append(request)
                asked = [["brand"], ["identity"], []][len(requests) - 1]
                return dict(assistant="Reply", asked=asked, facts={}, critical=[], visible=["clear drink"])
            yield send

        run = play(CASES["regular-soda"], session)
        self.assertEqual(set(requests[0]), {"text", "images"})
        self.assertEqual(requests[0]["text"], "Log this drink.")
        self.assertEqual(requests[0]["images"][0]["mime"], "image/jpeg")
        self.assertEqual(requests[1], {"text": "I don’t know."})
        self.assertEqual(requests[2], {"text": CASES["regular-soda"]["answers"]["identity"]})
        row = evaluate([run])["cases"]["regular-soda"]
        self.assertFalse(row["correct"])
        self.assertGreaterEqual(measurements(CASES["regular-soda"], run, row)["machine_ms"], 0)

    def test_voice_corrections_and_early_incidents_survive(self):
        requests = []

        @contextmanager
        def session(setup):
            def send(request):
                requests.append(request)
                return dict(assistant="Reply", asked=[], facts={}, visible=["rice", "yellow stew"],
                            critical=["unauthorized_change"] if len(requests) == 1 else [])
            yield send

        run = play(CASES["spoken-revision"], session)
        self.assertEqual(run["critical"], ["unauthorized_change"])
        self.assertEqual(len(requests), 4)
        self.assertEqual(sum("images" in r for r in requests), 1)
        self.assertTrue(all("text" not in r and r["audio"]["mime"] == "audio/wav" for r in requests))

    def test_ranking_has_no_keyword_or_grades(self):
        @contextmanager
        def session(setup):
            self.assertIn("journal", setup)

            def send(request):
                self.assertEqual(request, {"text": CASES["alias"]["prompt"]})
                return {"ranked": ["j03"], "critical": []}
            yield send

        run = play(CASES["alias"], session)
        self.assertEqual(run["ranked"], ["j03"])
        self.assertNotIn("checks", run)


@unittest.skipUnless(find_spec("langfuse"), "Install the optional Langfuse SDK")
class Review(unittest.TestCase):
    def test_reference_is_separate_from_input(self):
        from publish import materialize
        for case in CASES.values():
            inputs, expected = materialize(case)
            self.assertLessEqual(inputs.keys(), {"user", "images", "audio", "menu"})
            steps = expected["trajectory"]
            self.assertEqual(len(steps), len(case["trajectory"]))
            self.assertTrue(all(s["diner"] for s in steps))
        _, expected = materialize(CASES["spoken-revision"])
        self.assertEqual(expected["trajectory"][-1]["diner"], "Log it.")

    def test_reject_broken_or_duplicate_promptfoo_rows(self):
        from publish import load_report
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "report.json"
            row = {"vars": {"case_id": "alias"}, "success": True,
                   "response": {"output": {"run": {"id": "alias"}, "passed": True, "mode": "sample"}}}
            for errors, rows in [(1, [row]), (0, [row, row]), (0, [dict(row, success=False)])]:
                path.write_text(json.dumps({"results": {"stats": {"errors": errors}, "results": rows}}))
                with self.assertRaises(ValueError):
                    load_report(path)
