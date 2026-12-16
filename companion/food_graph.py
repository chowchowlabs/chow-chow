"""Optional recipe evidence. Only the web process opens the read-only snapshot."""

import logging
import os
import threading
from functools import lru_cache
from pathlib import Path

from flask import abort

FIELDS = {
    "food": "Single ingredient name, preserving language and preparation",
    "intent": "identify for unfamiliar food, replace for alternatives, pair for co-use, compare for two foods",
    "dish": "Distinctive singular recipe title word such as taco, or empty",
    "other": "Second ingredient for comparisons, otherwise empty",
    "nutrient": "For comparisons choose protein, fiber, sodium, sugar, fat, carbs or calories, otherwise empty",
}
INTENTS = ("identify", "replace", "pair", "compare")
_lock = threading.Lock()


def enabled():
    return bool(os.getenv("CHOW_GRAPH_ROOT"))


@lru_cache(maxsize=1)
def instructions():
    skill = Path(__file__).with_name("skills") / "food-graph" / "SKILL.md"
    return "\n" + skill.read_text().split("---", 2)[2]


@lru_cache(maxsize=1)
def reader(root):
    from .food_traversal import FoodTraversal

    try:
        return FoodTraversal(root)
    except (ValueError, TypeError) as exc:
        raise RuntimeError("Invalid graph snapshot") from exc


def validate(args):
    if (
        not isinstance(args, dict)
        or args.keys() - FIELDS.keys()
        or any(
            not isinstance(v, str) or len(v) > 100 or not v.isprintable()
            for v in args.values()
        )
        or not args.get("food", "").strip()
        or args.get("intent") not in INTENTS
    ):
        abort(400, "Choose one food and a supported relationship.")
    if args["intent"] == "compare" and (
        not args.get("other", "").strip()
        or args.get("nutrient")
        not in ("protein", "fiber", "sodium", "sugar", "fat", "carbs", "calories")
    ):
        abort(400, "Choose two foods and a supported nutrient.")
    return args


def lookup(args):
    root = os.getenv("CHOW_GRAPH_ROOT")
    if not root:
        abort(404)
    validate(args)
    try:
        with _lock:
            graph = reader(root)
        return graph.lookup(**args)
    except (ImportError, RuntimeError, OSError, KeyError):
        logging.getLogger(__name__).warning("Food graph unavailable")
        return {
            "status": "unavailable",
            "trail": [
                {
                    "label": "Recipe search unavailable",
                    "detail": "No graph evidence was used.",
                }
            ],
        }


def supplement(result, data):
    """Keep catalog IDs and match status intact, even when a spelling resolves."""
    if not enabled() or result.get("status") not in ("no_match", "ambiguous"):
        return result
    food = data.get("keyword", "").strip()
    if not food or len(food) > 100 or not food.isprintable():
        return result
    hint = lookup({"intent": "identify", "food": food})
    hint["trail"].insert(
        0,
        {
            "label": "Checked the food catalog",
            "detail": "Several possible matches"
            if result["status"] == "ambiguous"
            else "No matching record",
        },
    )
    return {**result, "graph_hint": hint}
