"""A bounded conversation over the shared graph and one user's local overlay."""

import copy
import math
import re
from secrets import token_urlsafe

from agent import choose, options
from amounts import MASS, NUM, number
from meal_sources import METRICS, norm

UNITS = {
    "cup": "cups?",
    "tbsp": r"tbsp[s.]?|tablespoons?",
    "tsp": r"tsp[s.]?|teaspoons?",
    "g": "g|grams?|grammes?",
    "kg": "kg|kilograms?",
    "oz": "oz|ounces?",
    "lb": "lbs?|pounds?",
    "serving": "servings?|portions?",
    "bowl": "bowls?",
    "slice": "slices?",
    "can": "cans?|tins?",
    "ml": "ml|milliliters?",
    "piece": "pieces?",
}
UNIT = "|".join(UNITS.values())
WORDS = {
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "eight": "8",
    "ten": "10",
    "twelve": "12",
    "half": "1/2",
    "quarter": "1/4",
    "a": "1",
    "an": "1",
}
AMOUNT = re.compile(rf"(?<![\w/])({NUM}|{'|'.join(WORDS)})\s*({UNIT})\b", re.IGNORECASE)
CODE = re.compile(r"(?<!\d)(?:\d{12,14}|\d{8})(?!\d)")
SHARE = re.compile(
    r"\b(?:i\s+)?(?:ate|had|took|consumed)\s+(?:(\d+)\s+(?:of|out of)\s+(?:the\s+)?(\d+)|(?:a\s+)?(half|quarter|all|everything|\d+/\d+))(?:\s+of)?(?:\s+the)?(?:\s+(?:batch|recipe|servings?|muffins?|cookies?|pancakes?|slices?))?\s*[.!]?$",
    re.IGNORECASE,
)


def numeric(s):
    try:
        n = number(WORDS.get(s.strip().lower(), s.strip()))
    except (ValueError, ZeroDivisionError, OverflowError) as e:
        raise ValueError("Please enter one positive quantity.") from e
    if not 0 < n <= 100000:
        raise ValueError("Please check that amount.")
    return n


def portion(text):
    text = text.strip().lower()
    if re.fullmatch(r"\d+ (?:out of|of) \d+", text):
        text = "ate " + text
    m = SHARE.search(text)
    if m:
        result = (
            numeric(m[1]) / numeric(m[2])
            if m[1]
            else 1
            if m[3].lower() in ("all", "everything")
            else numeric(m[3])
        )
    elif re.fullmatch(
        r"(?:\d+/\d+|half|quarter|all|everything|whole batch|1)",
        text.strip(),
        re.IGNORECASE,
    ):
        result = (
            1 if text.lower() in ("all", "everything", "whole batch") else numeric(text)
        )
    elif m := re.fullmatch(r"(\d+(?:\.\d+)?)\s*%", text):
        result = numeric(m[1]) / 100
    else:
        return None
    if result > 1:
        raise ValueError("The amount eaten exceeds this batch.")
    return result


def clean(text):
    return re.sub(
        r"^(?:(?:for (?:my )?(?:breakfast|lunch|dinner|snack)[,:]?|i|we|ate|had|used|cooked|made|baked|log|please|consumed|added|drank|some|of|the|a|an|my|about|around)\s+)+",
        "",
        text.strip(" .,!;"),
        flags=re.IGNORECASE,
    ).strip()


def parse_item(text):
    raw = text.strip()
    text = re.sub(r"\bhalf (?:a|an)\b", "half", raw, flags=re.IGNORECASE)
    code = CODE.search(text)
    if re.search(r"(?<!\w)[−-]\s*\d|\d\s*(?:[-–]|to)\s*\d|\d\s*,\d", text):
        raise ValueError("Give one amount per ingredient, or leave the quantity out.")
    amounts = list(AMOUNT.finditer(text))
    if len(amounts) > 1:
        raise ValueError(
            "Please separate each food and its amount with a comma. Use only one measure per food."
        )
    qty = unit = None
    if amounts:
        m = amounts[0]
        qty = numeric(m[1])
        unit = next(k for k, v in UNITS.items() if re.fullmatch(v, m[2], re.IGNORECASE))
        text = text[: m.start()] + " " + text[m.end() :]
    elif (
        m := re.match(
            rf"^(?:i (?:had|ate) )?({NUM}|{'|'.join(WORDS)})\s+(.+)$",
            text,
            re.IGNORECASE,
        )
    ) and (not code or code[0] != m[1]):
        qty = numeric(m[1])
        unit = "piece"
        text = m[2]
    term = code[0] if code else norm(clean(text))
    if not term:
        raise ValueError("Include a food name.")
    return {
        "raw": raw,
        "term": term,
        "qty": qty,
        "unit": unit,
        "basis": "unknown",
        "approx": bool(
            re.search(r"\b(about|roughly|approximately|around)\b", raw, re.IGNORECASE)
        ),
    }


def split_meal(text, model):
    # Constrain model output to verbatim spans. Reject missing or invented food words.
    plan = model(
        "Split this meal into individual food phrases. Return the original text verbatim inserting | between foods. Preserve every word, quantity and unit. Keep multiword dish names together. Action batch means recipe or cooked batch with an unclear amount eaten, meal means a portion eaten directly. No invented ingredients. Text "
        + text,
        {"action": options(["meal", "batch"]), "parts": {"type": "string"}},
    )
    proposed = plan["parts"]
    if re.search(r"\d,\d", text):
        raise ValueError(
            "Use a decimal point for quantities and a space after commas between foods."
        )

    def tokens(s):
        return re.findall(r"\w+|[./½¼¾]", s.lower())

    if tokens(proposed) != tokens(text) or re.search(
        r"\d\s*\|\s*(?:g|kg|cup|tsp|tbsp)\b", proposed, re.IGNORECASE
    ):
        proposed = text
    separated = re.split(
        r"\s*(?:[|,;+\n]|\band\b(?=\s+(?:\d|half |one |two |a |an ))|\bwith\b(?=\s+\d))\s*",
        proposed,
        flags=re.IGNORECASE,
    )
    items = []
    for part in separated:
        part = re.sub(
            r"^(?:and|with|plus)\s+|\s+(?:and|with|plus)$",
            "",
            part.strip(),
            flags=re.IGNORECASE,
        )
        if part.lower() in ("", "and", "with", "plus", "i ate", "i had", "i used"):
            continue
        items.append(parse_item(part))
    if not 1 <= len(items) <= 12:
        raise ValueError("Try between one and twelve foods.")
    return items, plan["action"]


def question(kind, text, choices=(), pos=None):
    return {"kind": kind, "text": text, "choices": list(choices), "pos": pos}


def assign(row, g, basis, low=None, high=None):
    if not math.isfinite(g) or not 0 < g <= 100000:
        raise ValueError("Check the weight.")
    row.update(
        grams=g,
        low=g if low is None else low,
        high=g if high is None else high,
        basis=basis,
    )


def action(text):
    return norm(text).strip("!?")


class Meal:
    def __init__(self, sources, journal, model=choose):
        self.sources = sources
        self.journal = journal
        self.model = model
        self.items = []
        self.share = None
        self.q = None
        self.trace = []
        self.title = ""
        self.token = token_urlsafe(20)

    def start(self, text):
        text = text.strip()
        if not 1 <= len(text) <= 420:
            raise ValueError("Describe one meal.")
        self.title = text
        repeat = re.fullmatch(
            r"(?:i (?:had|ate) )?(?:repeat|same as|log again|log) (?:my )?(?:meal )?#?(\d+)",
            text,
            re.IGNORECASE,
        )
        if repeat:
            return self.repeat(int(repeat[1]))
        if re.fullmatch(
            r"(?:same as (?:my )?last meal|repeat (?:my )?last meal)",
            text,
            re.IGNORECASE,
        ):
            recent = self.journal.history()
            if not recent:
                raise ValueError("There is no previous meal yet.")
            return self.repeat(recent[0]["id"])
        text = re.sub(
            r"\b(one|two|three|four|five|six|eight|ten|twelve) (of|out of) (one|two|three|four|five|six|eight|ten|twelve)\b",
            lambda m: WORDS[m[1].lower()] + " of " + WORDS[m[3].lower()],
            text,
            flags=re.IGNORECASE,
        )
        share = SHARE.search(text)
        if share and share.start() > 0:
            self.share = portion(text)
            text = re.sub(
                r"[,; .]*(?:and)?\s*$", "", text[: share.start()], flags=re.IGNORECASE
            )
        elif share:
            raise ValueError("Include what was in the batch.")
        self.items, route = split_meal(text, self.model)
        if (
            self.share is None
            and not re.search(
                r"\b(?:made|baked|used|batch|mixed|recipe|prepared)\b",
                text,
                re.IGNORECASE,
            )
            and (
                route == "meal"
                or re.search(r"\b(ate|had|drank)\b", text, re.IGNORECASE)
            )
        ):
            self.share = 1
        self.trace.append(f"Local model · {len(self.items)} food phrase(s) · {route}")
        return self.advance()

    def repeat(self, meal):
        old = self.journal.recall(meal)
        self.items = copy.deepcopy(old["items"])
        self.title = old["title"]
        self.share = None
        for row in self.items:
            for key in ("remember", "values", "eaten_g", "personal", "verified"):
                row.pop(key, None)
            if row.get("alert"):
                row["basis"] = "unknown"
            if row.get("grams") and not row.get("alert"):
                row["basis"] = "previous entry"
            if row["basis"] == "unresolved":
                row.update(basis="unknown")
                row.pop("options", None)
        self.trace.append(f"Private meal #{meal} · previous amounts proposed")
        return self.advance()

    def replace(self, index, text):
        if self.q or not 0 <= index < len(self.items):
            raise ValueError("Finish the draft before correcting a line.")
        new, _ = split_meal(text, self.model)
        if len(self.items) + len(new) > 13:
            raise ValueError("Too many foods.")
        self.items[index : index + 1] = new
        self.trace.append(f"Corrected item {index + 1} · {text}")
        return self.advance()

    def identify(self, row, match):
        row.update(match)
        row["components"] = self.sources.composition(row["id"])
        self.trace.append(f"Selected {match['name']} · #{match['id']}")

    def evidence(self, row):
        unit = row.get("unit")
        if not unit or not row.get("qty"):
            return
        matches = [
            m
            for m in self.journal.memories()
            if (m["food"], m["term"], m["unit"]) == (row["id"], row["term"], unit)
        ]
        if matches:
            row["personal"] = matches[0]
        if unit in ("cup", "tbsp", "tsp"):
            ev = self.sources.measure(row["term"], unit)
            if ev:
                row["evidence"] = ev
        for label, g in self.sources.portions(row["id"]):
            if unit in UNITS and re.fullmatch(
                rf"1(?:\.0+)?\s+(?:{UNITS[unit]})", label.strip(), re.IGNORECASE
            ):
                row["standard"] = g
                break
        if unit == "serving" and row.get("serving"):
            row["standard"] = row["serving"]

    def ask_weight(self, i, row):
        qty = row.get("qty")
        unit = row.get("unit")
        term = row["term"]
        self.evidence(row)
        clues = []
        choices = []
        if p := row.get("personal"):
            clues.append(f"Your last weighed {unit} was {p['grams']:g} g.")
            choices.append(f"Use my usual {qty * p['grams']:g} g")
        if ev := row.get("evidence"):
            self.trace.append(f"LEARNED_MASS · #{ev['id']} · {ev['sites']} websites")
            clues.append(
                f"Across {ev['sites']} websites, a {unit} of {term} has a median of {ev['median']:g} g. The middle 80% span {ev['low']:.1f}–{ev['high']:.1f} g."
            )
            if ev["high"] / ev["low"] <= 2 and ev["sites"] >= 10:
                energy = self.sources.nutrients(row["id"]).get("kcal")
                if energy and self.share:
                    factor = qty * self.share * energy / 100
                    clues.append(
                        f"For the amount eaten, that works out to roughly {ev['low'] * factor:.0f}–{ev['high'] * factor:.0f} kcal from this ingredient."
                    )
                choices.append(f"Use estimate · {qty * ev['median']:g} g")
            else:
                clues.append(
                    "The evidence is too sparse or variable to use automatically."
                )
        if g := row.get("standard"):
            clues.append(f"The selected reference lists {g:g} g per {unit}.")
            if (
                not ev
                or ev["median"] != g
                or not any(c.startswith("Use estimate") for c in choices)
            ):
                choices.append(f"Use reference · {qty * g:g} g")
        if not qty or unit not in MASS:
            portions = self.sources.portions(row["id"])
            if not choices and (not qty or (unit == "piece" and qty == 1)):
                row["options"] = [
                    {"label": label, "grams": g}
                    for label, g in portions
                    if re.match(r"^1(?:\.0+)?\s", label)
                ][:6]
                choices.extend(
                    f"{o['label']} · {o['grams']:g} g" for o in row["options"]
                )
        choices.append("Leave unknown")
        prompt = (
            f"How much {term} did you have?"
            if not qty
            else f"How much did the {qty:g} {unit} of {term} weigh in total?"
        )
        return {**question("amount", prompt, choices, i), "clues": clues}

    def advance(self):
        self.q = None
        for i, row in enumerate(self.items):
            if row["basis"] != "unknown":
                continue
            term = row["term"]
            if "id" not in row:
                if not row.get("specific"):
                    subs = self.sources.types(term, row["unit"])
                    if len(subs) >= 2:
                        self.q = question(
                            "type",
                            f"What kind of {term} was it? A {row['unit']} can weigh different amounts depending on the food.",
                            subs + ["Other type", "Leave unknown"],
                            i,
                        )
                        break
                matches = self.sources.find(term)
                self.trace.append(f"Food search · {term} · {len(matches)} candidates")
                if not matches:
                    hints = self.sources.suggestions(term)
                    clue = (
                        " Common ingredients in other recipes include "
                        + ", ".join(h[0] for h in hints)
                        + "."
                        if hints
                        else ""
                    )
                    self.q = question(
                        "clarify",
                        f"I couldn't verify “{term}”."
                        + clue
                        + " Can you name it more precisely or list what went into your batch with amounts?",
                        ["Leave unknown"],
                        i,
                    )
                    break
                if (
                    len(matches) == 1
                    and norm(matches[0]["name"]) == term
                    and not matches[0].get("alert")
                ):
                    self.identify(row, matches[0])
                else:
                    known = {
                        m["food"]
                        for m in self.journal.memories()
                        if m["term"] == term and m["unit"] == row.get("unit")
                    }
                    matches = sorted(matches, key=lambda a: a["id"] not in known)
                    row["matches"] = matches
                    choices = [
                        ("Your saved reference · " if a["id"] in known else "")
                        + f"{a['name']} · {a.get('details', a['kind'])} · #{a['id']}"
                        for a in matches
                    ]
                    warning = (
                        "The calorie labels disagree on serving basis. "
                        if matches[0].get("alert")
                        else ""
                    )
                    self.q = question(
                        "identity",
                        warning
                        + f"Which reference matches “{term}”? You can also give a more specific name.",
                        choices + ["Leave unknown"],
                        i,
                    )
                    break
            if row.get("alert") and not row.get("verified"):
                self.q = question(
                    "label",
                    "The barcode has a possible serving-size mismatch. Does your package match the selected USDA label? Check the calories per 100 g before using it.",
                    [
                        f"Confirmed · {self.sources.nutrients(row['id']).get('kcal', '?')} kcal per 100 g",
                        "Leave unknown",
                    ],
                    i,
                )
                break
            if row["id"] < 100000000:
                if "kcal" not in self.sources.nutrients(row["id"]):
                    self.q = question(
                        "clarify",
                        "This recipe has unresolved ingredients. List all ingredients with amounts to replace it, or keep it incomplete.",
                        ["Leave unknown"],
                        i,
                    )
                    break
                if row["unit"] == "serving":
                    row.update(basis="recipe serving", servings=row["qty"])
                    continue
                self.q = question(
                    "servings",
                    f"How many servings of {row['name']} did you have?",
                    ["1 serving", "Half a serving", "Leave unknown"],
                    i,
                )
                break
            if row["unit"] in MASS:
                assign(
                    row,
                    row["qty"] * MASS[row["unit"]],
                    "reported estimate" if row.get("approx") else "reported mass",
                )
                continue
            self.q = self.ask_weight(i, row)
            break
        if self.q is None and self.share is None:
            self.q = question(
                "share",
                "What fraction of the whole batch did you eat?",
                ["All", "Half", "1/4", "Leave unknown"],
            )
        return self.snapshot()

    def answer(self, text):
        if not self.q or not text.strip():
            raise ValueError("No answer pending.")
        q = self.q
        pos = q["pos"]
        a = action(text)
        choices = q["choices"]
        self.trace.append("Reply · " + text.strip()[:180])
        unknown = a in (
            "leave unknown",
            "unknown",
            "skip",
            "i don't know",
            "not sure",
            "unsure",
            "i don’t know",
        )
        if q["kind"] == "share":
            share = portion(text.strip()) if not unknown else 0
            if share is None:
                raise ValueError("Use a fraction like 2/8, a percentage or All.")
            self.share = share
            return self.advance()
        row = self.items[pos]
        if unknown:
            row.update(basis="unresolved")
        elif q["kind"] == "type":
            if a == "other type":
                self.q = question(
                    "clarify",
                    "What kind did you use? Enter the full food name.",
                    ["Leave unknown"],
                    pos,
                )
                return self.snapshot()
            subtype = norm(text)
            if row["term"] not in subtype.split():
                subtype += " " + row["term"]
            row.update(term=subtype, specific=True)
        elif q["kind"] == "identity" and (
            text in choices or a.isdigit() and 1 <= int(a) <= len(row["matches"])
        ):
            index = choices.index(text) if text in choices else int(a) - 1
            self.identify(row, row.pop("matches")[index])
        elif q["kind"] in ("identity", "clarify"):
            new, _ = split_meal(text, self.model)
            if len(new) == 1 and new[0]["qty"] is None and "id" not in row:
                new[0].update(qty=row["qty"], unit=row["unit"])
            if len(self.items) + len(new) > 13:
                raise ValueError("Too many ingredients.")
            if len(new) > 1 or (q["kind"] == "clarify" and new[0]["qty"] is not None):
                self.share = None
            self.items[pos : pos + 1] = new
        elif q["kind"] == "label":
            if text != choices[0]:
                raise ValueError("Check the serving basis first.")
            row["verified"] = True
        elif q["kind"] == "servings":
            m = re.fullmatch(
                rf"({NUM}|half|one|two)(?: a)?(?: servings?)?",
                text.strip(),
                re.IGNORECASE,
            )
            if not m:
                raise ValueError("Enter a number of servings.")
            row.update(basis="recipe serving", servings=numeric(m[1]))
        elif q["kind"] == "amount":
            qty = row.get("qty")
            if a in ("use my usual", "my usual", "usual") and row.get("personal"):
                text = next(c for c in choices if c.startswith("Use my usual"))
                a = action(text)
            if text in choices and a.startswith("use my usual"):
                assign(row, qty * row["personal"]["grams"], "personal estimate")
            elif (
                text in choices
                and a.startswith("use estimate")
                or a in ("use estimate", "estimate", "use the estimate")
            ) and any(c.startswith("Use estimate") for c in choices):
                e = row["evidence"]
                assign(
                    row,
                    qty * e["median"],
                    "graph estimate",
                    qty * e["low"],
                    qty * e["high"],
                )
            elif text in choices and a.startswith("use reference"):
                assign(row, qty * row["standard"], "reference estimate")
            elif text in choices and row.get("options"):
                assign(
                    row,
                    row["options"][choices.index(text)]["grams"],
                    "reference estimate",
                )
            else:
                matches = list(AMOUNT.finditer(text))
                if (
                    re.search(r"[−-]\s*\d", text)
                    or len(matches) != 1
                    or len(re.findall(r"\d+(?:\.\d+)?", text)) > 1
                ):
                    raise ValueError(
                        "Give one total weight, such as 132 g, or choose a listed portion."
                    )
                m = matches[0]
                unit = next(
                    k for k, v in UNITS.items() if re.fullmatch(v, m[2], re.IGNORECASE)
                )
                n = numeric(m[1])
                if unit in MASS:
                    if qty and qty != 1 and re.search(r"\b(each|per)\b", a):
                        raise ValueError(
                            "Give the combined weight of the entire amount."
                        )
                    measured = bool(
                        re.search(r"\b(weighed|scale|measured)\b", a)
                    ) and not re.search(r"\b(about|around|roughly|not|never)\b", a)
                    assign(
                        row,
                        n * MASS[unit],
                        "weighed"
                        if measured
                        else "reported estimate"
                        if re.search(r"\b(about|around|roughly)\b", a)
                        else "reported mass",
                    )
                    if (
                        measured
                        and qty
                        and not row.get("approx")
                        and row["unit"] in ("cup", "tbsp", "tsp")
                    ):
                        self.q = question(
                            "memory",
                            f"Remember {row['grams'] / qty:g} g per {row['unit']} of {row['term']} for {self.journal.user}?",
                            ["Remember", "Just this meal"],
                            pos,
                        )
                        return self.snapshot()
                else:
                    for field in ("standard", "options", "personal", "evidence"):
                        row.pop(field, None)
                    row.update(qty=n, unit=unit)
        elif q["kind"] == "memory":
            if a not in ("remember", "yes", "just this meal", "no"):
                raise ValueError("Choose whether to remember this weight.")
            row["remember"] = a in ("remember", "yes")
        return self.advance()

    def snapshot(self):
        rows = copy.deepcopy(self.items)
        totals = {}
        missing = []
        uncertain = False
        for row in rows:
            row.pop("matches", None)
            row.pop("options", None)
            if (
                not self.share
                or row["basis"] in ("unresolved", "unknown")
                or "id" not in row
            ):
                missing.append(row["term"])
                continue
            if "servings" in row:
                scale = [row["servings"] * self.share] * 3
            else:
                row["eaten_g"] = row["grams"] * self.share
                scale = [row[k] * self.share / 100 for k in ("grams", "low", "high")]
            if row["basis"] not in ("reported mass", "weighed"):
                uncertain = True
            values = self.sources.nutrients(row["id"])
            row["values"] = {k: [v * x for x in scale] for k, v in values.items()}
            if "kcal" not in values:
                missing.append(row["term"])
        for k in METRICS:
            if rows and all(k in r.get("values", {}) for r in rows):
                totals[k] = [sum(r["values"][k][j] for r in rows) for j in range(3)]
        status = (
            "incomplete"
            if missing
            else "estimated"
            if uncertain
            else "reported weights"
        )
        return {
            "title": self.title,
            "items": rows,
            "share": self.share or None,
            "status": status,
            "totals": totals,
            "missing": missing,
            "question": self.q,
            "trace": self.trace[:],
            "token": self.token,
        }
