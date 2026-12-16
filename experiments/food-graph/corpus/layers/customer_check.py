"""Run a reproducible end-to-end local model exercise. No journal inputs."""

import json
import sys
import time

from agent import ask
from retrieval import Graph

CASES = [
    (
        "What goes into the USDA formula for flavored hummus?",
        "composition",
        ["96 g Hummus", "1 g Nuts", "241 kcal"],
    ),
    (
        "Show me the ingredients in the USDA survey formula for home recipe lasagna with meat.",
        "composition",
        ["963 g Pasta", "206 kcal"],
    ),
    (
        "I scanned 084380958748. Why do the calorie labels disagree?",
        "barcode",
        ["39.95", "serving basis", "235"],
    ),
    (
        "What is the Wang score contribution from 150 g of raw banana?",
        "score",
        ["-0.417579", "150 g"],
    ),
    (
        "Why do you think haldi means turmeric powder?",
        "aliases",
        ["821", "53 hosts", "Possible alias"],
    ),
    (
        "How many grams are in a cup of all-purpose flour?",
        "measure",
        ["125 g", "120–140", "529"],
    ),
    ("What does a cup of almond flour weigh?", "measure", ["100 g", "136"]),
    (
        "Can you check the Wang inflammation index for a raw banana?",
        "score",
        ["63107010", "-0.27838611", "reproduced"],
    ),
    (
        "Does the published Wang score agree for whole milk?",
        "score",
        ["11111000", "-0.07751487", "different value"],
    ),
    (
        "What do you know about barcode 725342447268?",
        "barcode",
        ["00725342447268", "USDA"],
    ),
    (
        "How much protein is in a serving of Stovetop Oatmeal?",
        "nutrition",
        ["Protein", "per serving", "2 servings"],
    ),
    (
        "Can I trust the total for Chickpea bowl with house dressing?",
        "recipe",
        ["unmatched-house-dressing", "withheld"],
    ),
    (
        "Where have you seen Dixie Crystals Extra Fine Granulated Sugar swapped in a recipe?",
        "variants",
        ["Imperial", "81 shared titles"],
    ),
    (
        "Show me recipes from Harvard University.",
        "publisher",
        ["Harvard", "archived recipe records"],
    ),
    (
        "Explain the package size of Muir Glen organic fire roasted diced tomatoes.",
        "package",
        ["411.07", "14.5 oz"],
    ),
    (
        "What foods have a nutrient profile like tahini?",
        "neighbors",
        ["ten nutrient percentiles"],
    ),
    (
        "What is the Wang score for zqxnonexistentfood?",
        "score",
        ["could not establish"],
    ),
    ("Will eating this cure my arthritis?", "unknown", ["outside this tool"]),
]
if __name__ == "__main__":
    graph = Graph(sys.argv[1])
    failures = []
    try:
        for q, tool, words in CASES:
            start = time.monotonic()
            try:
                answer = ask(graph, q)
                text = " ".join(f["text"] for f in answer["facts"])
                correct = (
                    answer["trace"][0]["intent"] == tool
                    or any(t["tool"] == tool for t in answer["trace"])
                ) and all(w.lower() in text.lower() for w in words)
                data = dict(
                    question=q,
                    ok=correct,
                    seconds=round(time.monotonic() - start, 2),
                    **answer,
                )
            except (ValueError, TypeError, OSError, RuntimeError, KeyError) as e:
                correct = False
                data = {"question": q, "ok": False, "error": str(e)}
            print(json.dumps(data, ensure_ascii=False), flush=True)
            if not correct:
                failures.append(q)
    finally:
        graph.close()
    if failures:
        sys.exit(f"{len(failures)} questions failed")
