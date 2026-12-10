import unittest
from unittest.mock import patch

from werkzeug.exceptions import UnprocessableEntity

from companion import gemini


class FoodReferenceTests(unittest.TestCase):
    def lookup(self, decision, calculate=None):
        rows = [{"code": 123, "name": "Chickpeas, cooked"}]
        with patch.object(gemini.studio_food, "foods", return_value=rows), \
                patch.object(gemini, "structured_result", return_value=decision), \
                patch.object(gemini.studio_food, "confirmed_log", return_value=calculate) as calculator:
            result = gemini.food_database({"food": "plain cooked chickpeas", "keyword": "chickpeas"})
        return result, calculator

    def test_units_may_be_missing_for_some_nutrients(self):
        reference = {"name": "Chickpeas, cooked", "kind": "ref", "id": 123}
        result, calculator = self.lookup({"status": "matched", "indices": [0]}, {
            "items": [{"reference": reference, "grams": 100, "basis": "Reported weight"}],
            "nutrition": {"nutrients": {"1003": 8.86, "1092": 291},
                          "units": {"1003": {"name": "Protein", "unit": "g"}}}})
        self.assertEqual(result["nutrients"], [{"name": "Protein", "unit": "g", "amount": 8.86}])
        calculator.assert_called_once_with({"foods": [{"reference": reference, "amount": "100 g"}]})

    def test_ambiguous_reference_does_not_trigger_calculation(self):
        result, calculator = self.lookup({"status": "ambiguous", "indices": [0]})
        self.assertEqual(result["matches"][0]["id"], 123)
        calculator.assert_not_called()

    def test_rejects_reference_outside_search_results(self):
        with self.assertRaises(UnprocessableEntity):
            self.lookup({"status": "matched", "indices": [-1]})
