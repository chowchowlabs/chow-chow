import unittest
from unittest.mock import patch

from companion import live_voice, meal_specialist


class MealSpecialistTests(unittest.TestCase):
    def test_incidental_food_mention_cannot_become_a_whole_serving(self):
        words = "I ate half the rice. There was also dal."
        decision = {"action": "correct", "edits": [
            {"index": 0, "quantity": .5, "unit": "fraction", "evidence": "half the rice"},
            {"index": 1, "quantity": 1, "unit": "fraction", "evidence": "also dal"}]}
        with patch.object(meal_specialist.ai, "generate", return_value=decision):
            result = meal_specialist.plan({"words": words, "foods": ["rice", "dal"]})
        self.assertEqual([e["index"] for e in result["edits"]], [0])

    def test_model_vote_cannot_save_a_hypothetical(self):
        with patch.object(meal_specialist.ai, "generate", return_value={"action": "save", "edits": [], "save": True}):
            result = meal_specialist.plan({"words": "What if I log my lunch?", "foods": ["rice"]})
        self.assertEqual(result["action"], "clarify")
        self.assertFalse(result.get("save"))

    def test_rejoining_seeds_only_the_selected_chat_and_omits_photos(self):
        threads = [
            {"id": "old", "messages": [{"q": "another meal", "text": "private"}]},
            {"id": "active", "messages": [{"q": "My lunch", "text": "Rice", "media": {"src": "photo"}}]}]
        with patch.dict("os.environ", OPENAI_API_KEY="test"), patch.object(live_voice.requests, "post") as post:
            post.return_value.json.return_value = {"transport": {"sdp": "answer"}}
            live_voice.session({"sdp": "v=0", "threadId": "active"}, threads)
        history = post.call_args.kwargs["json"]["session"]["input"]
        self.assertEqual([(s["role"], s["content"][0]["text"]) for s in history],
                         [("user", "My lunch"), ("assistant", "Rice")])
        self.assertNotIn("photo", str(history))
