"""Compare phrase extraction on the same hand-labeled synthetic meals."""

import argparse
import json
from statistics import median
from time import perf_counter

from agent import choose
from meal import HAIKU, haiku, split_meal

# Each target is the ordered list of (food, amount, unit) after validation.
CASES = [
    ("I had a bowl of brown rice", [("brown rice", 1, "bowl")]),
    (
        "I ate 150 g of raw banana and 15 g of honey",
        [("raw banana", 150, "g"), ("honey", 15, "g")],
    ),
    (
        "I used 1/2 cup rolled oats, 1 tbsp honey",
        [("rolled oats", 0.5, "cup"), ("honey", 1, "tbsp")],
    ),
    ("I had 1 cup of all-purpose flour", [("all purpose flour", 1, "cup")]),
    ("I ate 1 serving of macaroni and cheese", [("macaroni and cheese", 1, "serving")]),
    ("I ate fish and chips", [("fish and chips", None, None)]),
    ("I had toast and coffee", [("toast", None, None), ("coffee", None, None)]),
    ("I had oatmeal with honey", [("oatmeal", None, None), ("honey", None, None)]),
    ("I ate two eggs plus toast", [("eggs", 2, "piece"), ("toast", None, None)]),
    ("I had a banana and yogurt", [("banana", 1, "piece"), ("yogurt", None, None)]),
    ("I had 1 cup rice 100 g chicken", [("rice", 1, "cup"), ("chicken", 100, "g")]),
    (
        "I had 1 cup coffee with 2 tbsp milk",
        [("coffee", 1, "cup"), ("milk", 2, "tbsp")],
    ),
    (
        "I had a peanut butter and jelly sandwich",
        [("peanut butter and jelly sandwich", 1, "piece")],
    ),
    (
        "I used 2 cups almond flour and half a cup honey",
        [("almond flour", 2, "cup"), ("honey", 0.5, "cup")],
    ),
    ("I scanned 725342447268 and ate 116 g", [("725342447268", 116, "g")]),
    (
        "I had 1.5 oz almonds and a cup of tea",
        [("almonds", 1.5, "oz"), ("tea", 1, "cup")],
    ),
    (
        "I ate chicken curry with rice and naan",
        [("chicken curry", None, None), ("rice", None, None), ("naan", None, None)],
    ),
    ("I had 2 slices toast and jam", [("toast", 2, "slice"), ("jam", None, None)]),
    ("I ate salt and vinegar chips", [("salt and vinegar chips", None, None)]),
    (
        "I ate 30 g walnuts plus 20 g raisins",
        [("walnuts", 30, "g"), ("raisins", 20, "g")],
    ),
]


def run(name):
    calls = []
    misses = []
    errors = []
    for i, (text, expected) in enumerate(CASES, 1):

        def model(prompt, schema, case=i):
            try:
                t = perf_counter()
                result = (
                    haiku(prompt, schema)
                    if name == HAIKU
                    else choose(prompt, schema, model=name)
                )
                calls.append(perf_counter() - t)
                return result
            except (KeyError, OSError, ValueError) as e:
                errors.append([case, str(e)])
                raise

        try:
            rows, _ = split_meal(text, None if name == "rules" else model)
            actual = [(r["term"], r["qty"], r["unit"]) for r in rows]
        except ValueError:
            actual = []
        if actual != expected:
            misses.append(i)
    print(
        json.dumps(
            {
                "model": name,
                "correct": len(CASES) - len(misses),
                "total": len(CASES),
                "misses": misses,
                "errors": errors,
                "calls": len(calls),
                "model_median_ms": round(median(calls) * 1000, 2) if calls else None,
            }
        ),
        flush=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--haiku",
        action="store_true",
        help="Send only ambiguous synthetic examples to the Anthropic Messages API",
    )
    args = parser.parse_args()
    for name in ["rules", "gemma3:270m", "qwen3:4b"] + ([HAIKU] if args.haiku else []):
        run(name)
