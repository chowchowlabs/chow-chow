import json
import unittest
from pathlib import Path
from unittest.mock import patch

from companion.studio_food import confirmed_log, eaten_weight


class NutrientServingTest(unittest.TestCase):
    def test_one_usda_serving(self):
        fixture = json.loads((Path(__file__).parent / "fixtures/bananas-raw-173944.json").read_text())
        reference = {
            "name": fixture["description"],
            "portions": [{"amount": 1, "modifier": label, "grams": grams} for label, grams in fixture["portions"]],
            "nutrients": {str(i): value for i, _, _, value in fixture["per100g"]},
            "measurements": [{"id": i, "name": name, "unit": unit} for i, name, unit, _ in fixture["per100g"]],
        }
        for portion, grams in (("one serving", 126), ("1/2 serving", 63), ("1 medium", 118)):
            with self.subTest(portion=portion), patch("companion.studio_food.lookup", return_value=reference) as lookup:
                log = confirmed_log({"foods": [{"reference": {"kind": "fdc", "id": 173944}, "amount": portion}]})
                lookup.assert_called_once_with("fdc", "173944")
                self.assertEqual(log["items"][0]["grams"], grams)
                totals = log["nutrition"]
                self.assertEqual(totals["count"], 1)
                self.assertEqual(set(totals["nutrients"]), set(reference["nutrients"]))
                for i, name, unit, per100 in fixture["per100g"]:
                    self.assertAlmostEqual(totals["nutrients"][str(i)], grams * per100 / 100)
                    self.assertEqual(totals["units"][str(i)], {"name": name, "unit": unit})
                    self.assertEqual(totals["coverage"][str(i)], 1)

    def test_ambiguous_or_undefined_serving(self):
        for portions in ([["1 small", 81], ["1 medium", 118]],
                         [["1 serving", 118], ["1 NLEA serving", 126]]):
            self.assertEqual(eaten_weight("one serving", portions), (None, None))
