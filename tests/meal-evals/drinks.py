"""Replay human-readable annotations of the five archived drink cases only."""
import json
from evaluate import read

# These labels describe the observed drafts and questions in this specific run.
# Do not apply them to new outputs by position.
TOPICS = {"What was in the glass?": ["identity"], "How much of it did you drink?": ["amount"],
          "Ready for your review.": []}
FOODS = {"Tap water": "tap water", "Lemon-lime soda, regular": "regular lemon-lime soda",
         "100% orange juice": "100% orange juice", "Orange-colored drink, unidentified": "orange drink",
         "Orange squash diluted with water, unknown ratio": "diluted orange squash"}


def archived():
    source = read("../food-logging/results/2026-12-08.json")["candidate"]
    inputs = {x["id"]: x for x in read("../food-logging/cases.json")}
    runs = []
    for row in source:
        if row["id"] not in {"tap-water", "regular-soda", "orange-juice", "orange-squash", "unknown"}:
            continue
        case = inputs[row["id"]]
        users = [case["start"], *case["turns"]]
        turns = [{"user": user, "assistant": reply, "asked": TOPICS[reply].copy(), "draft": draft, "facts": {}}
                 for user, reply, draft in zip(users, row["replies"], row["drafts"], strict=True)]
        turns[0]["visible"] = ["clear drink" if "Clear" in turns[0]["draft"] else "orange drink"]
        saved = row["saved"]
        food, = saved["foods"]
        facts = {"foods": {FOODS[food["name"]]: food["amount"] or None}, "kcal": saved["energy"]}
        if not food["reference"]:
            facts["reference"] = None
        if saved.get("sugar"):
            facts["sugar"] = "present"
        turns[-1]["facts"] = facts
        turns[-1]["saved"] = saved
        key = "unknown-drink" if row["id"] == "unknown" else row["id"]
        runs.append({"id": key, "critical": [], "turns": turns})
    return runs


if __name__ == "__main__":
    print(json.dumps(archived(), indent=2))
