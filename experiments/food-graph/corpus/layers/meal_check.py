"""End-to-end test conversations with a synthetic eater and an independent answer key."""

import json
import math
import sys
import tempfile
from pathlib import Path

from meal import Meal
from meal_sources import Sources
from personal import Journal
from retrieval import Graph

# IDs below are answers from the synthetic user choosing the appropriate food on the label.
# Numbers are independent manual arithmetic from the cited per-100 g measurement rows.
FLOUR = 400168894
HONEY = 291302010
BANANA = 263107010
HUMMUS = 241205070
CASES = [
    (
        "I used one cup of flour",
        ["all purpose flour", FLOUR, "Use estimate", "1/4"],
        113.75,
        "estimated",
    ),
    (
        "I used 1 cup of all-purpose flour",
        [FLOUR, "I weighed it at 132 g", "Remember", "1/4"],
        120.12,
        "reported weights",
    ),
    (
        "I used 1 cup all-purpose flour and 20 g honey and ate 2 of 8 muffins",
        [FLOUR, "Use my usual", HONEY],
        135.32,
        "estimated",
    ),
    (
        "I used 1 cup of all-purpose flour",
        [FLOUR, "It weighed 118 g", "Just this meal", "All"],
        429.52,
        "reported weights",
    ),
    (
        "I ate 150 g of raw banana and 15 g of honey",
        [BANANA, HONEY],
        191.1,
        "reported weights",
    ),
    ("I had a bowl of brown rice", [256205018, "180 grams"], 221.4, "reported weights"),
    ("I had 2 tbsp of plain hummus", [HUMMUS, "Use reference"], 72.9, "estimated"),
    ("I ate 1 serving of Stovetop Oatmeal", [], 153.495, "estimated"),
    (
        "I ate 50 g plain hummus and 90 g of zqxfood",
        [HUMMUS, "Leave unknown"],
        None,
        "incomplete",
    ),
    (
        "I had a serving of Chickpea bowl with house dressing",
        ["Leave unknown"],
        None,
        "incomplete",
    ),
    ("I had 1 cup rolled oats", [402346396, "Use estimate"], 363.71147808, "estimated"),
    (
        "I ate some homemade pancakes",
        [
            "1 cup all-purpose flour, 20 g honey",
            FLOUR,
            "I weighed 132 g",
            "Just this meal",
            HONEY,
            "Half",
        ],
        270.64,
        "reported weights",
    ),
    ("I scanned 725342447268 and ate 116 g", [802107854], 25.52, "reported weights"),
    (
        "I scanned 084380958748 and ate 17 g",
        [801853096, "Leave unknown"],
        None,
        "incomplete",
    ),
    (
        "I used 1 cup almond flour",
        [402261420, "Use estimate", "All"],
        577.62536,
        "estimated",
    ),
    (
        "I ate 100 g raw banana with 10 g honey",
        [BANANA, HONEY],
        127.4,
        "reported weights",
    ),
    (
        "I used 2 cups all-purpose flour",
        [FLOUR, "Use my usual", "Half"],
        480.48,
        "estimated",
    ),
    (
        "I had a bowl of cooked brown rice",
        [256205018, "I don't know"],
        None,
        "incomplete",
    ),
    (
        "I used 1 cup all purpose flour",
        [FLOUR, "Use estimate", "Leave unknown"],
        None,
        "incomplete",
    ),
]


def talk(sources, journal, text, answers, model=None):
    session = Meal(sources, journal, **({"model": model} if model else {}))
    entry = session.start(text)
    questions = []
    remaining = list(answers)
    while remaining and entry["question"]:
        q = entry["question"]

        # Match the scripted user's reply to the question, independent of priority.
        def fits(value, q=q):
            if isinstance(value, int):
                return any(c.endswith(f"#{value}") for c in q["choices"])
            if q["kind"] == "share":
                return value in q["choices"]
            if q["kind"] == "memory":
                return value in ("Remember", "Just this meal")
            if value in ("1/4", "All", "Half", "Remember", "Just this meal"):
                return False
            return value in q["choices"] or q["kind"] in ("amount", "clarify")

        answer = next((v for v in remaining if fits(v)), None)
        if answer is None:
            raise ValueError(f"No scripted answer for {q['text']}")
        remaining.remove(answer)
        questions.append(q["kind"])
        if isinstance(answer, int):
            match = [s for s in q["choices"] if s.endswith(f"#{answer}")]
            if not match:
                raise ValueError(f"Missing #{answer} in {q['text']} {q['choices'][:2]}")
            answer = match[0]
        elif answer.startswith("Use "):
            match = [s for s in q["choices"] if s.startswith(answer)]
            if not match:
                raise ValueError(f"Missing {answer} in {q}")
            answer = match[0]
        entry = session.answer(answer)
    if remaining and entry["share"] is not None:
        raise ValueError(f"Unused answers {remaining}")
    if entry["question"]:
        raise ValueError(f"Unexpected question {entry['question']}")
    return entry, questions


def evaluate(root):
    graph = Graph(root)
    sources = Sources(graph)
    with tempfile.TemporaryDirectory() as folder:
        mira = Journal(folder)
        rowan = Journal(folder, "Rowan")
        failed = []
        try:
            for i, (text, answers, kcal, status) in enumerate(CASES, 1):
                try:
                    entry, questions = talk(sources, mira, text, answers)
                    result = entry["totals"].get("kcal", [None])[0]
                    success = (
                        result == kcal
                        if kcal is None or result is None
                        else math.isclose(result, kcal, abs_tol=0.00001)
                    ) and entry["status"] == status
                    if i == 1:
                        success = success and all(
                            math.isclose(x, y)
                            for x, y in zip(
                                entry["totals"]["kcal"],
                                [113.75, 109.2, 127.4],
                                strict=True,
                            )
                        )
                    if i == 5:
                        success = success and math.isclose(
                            entry["totals"]["protein"][0], 1.155
                        )
                    if i == 9:
                        success = (
                            success
                            and bool(entry["items"][0]["values"])
                            and not entry["totals"]
                        )
                    if i == 15:
                        success = success and "personal" not in entry["items"][0]
                    report = {
                        "case": i,
                        "ok": success,
                        "question": text,
                        "kcal": result,
                        "expected": kcal,
                        "status": entry["status"],
                        "followups": questions,
                    }
                    if success:
                        mira.save(entry["token"], text, entry)
                except (ValueError, RuntimeError, OSError, TypeError, KeyError) as exc:
                    success = False
                    report = {"case": i, "ok": False, "error": str(exc)}
                print(json.dumps(report, ensure_ascii=False), flush=True)
                if not success:
                    failed.append(i)
            mira.close()
            mira = Journal(folder)
            assert len(mira.memories()) == 1 and mira.memories()[0]["grams"] == 132
            assert not rowan.history() and not rowan.memories()
            first = mira.recall(1)
            repeat = Meal(sources, mira)
            assert repeat.repeat(1)["question"]["kind"] == "share"
            assert (
                repeat.answer("Half")["totals"]["kcal"][0]
                == first["totals"]["kcal"][0] * 2
            )
            mira.forget(FLOUR, "all purpose flour", "cup")
            assert not mira.memories() and mira.recall(1) == first
            print(
                json.dumps(
                    {
                        "passed": len(CASES) - len(failed),
                        "failed": failed,
                        "isolation": True,
                        "reopen": True,
                        "forget": True,
                        "replay": True,
                    }
                )
            )
        finally:
            mira.close()
            rowan.close()
            graph.close()
        if failed:
            raise SystemExit(1)


if __name__ == "__main__":
    evaluate(Path(sys.argv[1]))
