import math
import re
from fractions import Fraction
from uuid import UUID
from flask import abort
from .food import service


def lookup(kind, ident):
    ident = str(ident)
    if kind in ("fdc", "ref"):
        if not ident.isdigit() or len(ident) > 9:
            abort(400)
        record = service("patient-library/" + kind, {"id": ident})
        if kind == "ref":
            return record
        detail = service("foods/" + record["id"], {"fdc": ident})
    elif kind == "catalog":
        try:
            identity = UUID(ident)
        except ValueError:
            abort(400)
        detail = service("foods/" + str(identity))
    else:
        abort(400)
    selected = detail.get("selected_fdc")
    nutrients = {}
    units = {}
    for row in detail["nutrients_per_100_g"]:
        if str(row["fdc_id"]) != str(selected) or row["amount"] is None:
            continue
        key = str(row["nutrient_id"])
        value = float(row["amount"])
        if key in nutrients and nutrients[key] != value:
            value = None
        nutrients[key] = value
        units[key] = {"name": row["name"], "unit": row["unit"]}
    external = detail.get("external_nutrition_per_100_g") or {}
    if not selected and external:
        profile = external.get("profile") or {}
        for key, code, name, unit in (
            ("kcal", "1008", "Energy", "kcal"), ("protein_g", "1003", "Protein", "g"),
            ("fat_g", "1004", "Total fat", "g"), ("carb_g", "1005", "Carbohydrate", "g"),
            ("fiber_g", "1079", "Fiber", "g"), ("sodium_mg", "1093", "Sodium", "mg"),
        ):
            if finite(profile.get(key)) and profile[key] >= 0:
                nutrients[code] = profile[key]
                units[code] = {"name": name, "unit": unit}
    fii = detail.get("inflammation") or {}
    food = detail["food"]
    return dict(
        kind="fdc" if selected else "catalog",
        catalog_id=food["id"],
        source_key=external.get("source_key"),
        portions=detail.get("portions", []),
        recipe_ref=food.get("recipe_ref"),
        revision=food["revision"],
        name=food["name"],
        fdc_id=selected,
        raw=fii.get("raw_per_100_g"),
        percentile=fii.get("percentile"),
        nutrients=nutrients,
        measurements=[
            dict(id=k, amount=v, **units[k])
            for k, v in nutrients.items()
            if v is not None
        ],
    )


def foods(query):
    if not query.strip():
        return []
    items = service("foods", {"q": query})["items"]
    result = [
        dict(
            catalog_id=r["id"],
            name=r["name"],
            fdc_id=(r.get("refs") or [{}])[0].get("fdc"),
        )
        for r in items[:12]
    ]
    return result + service("patient-library/reference-search", {"q": query})["items"]


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def serving(data, cache=None):
    ingredients, portion, batch = (
        data.get("ingredients"),
        data.get("portion"),
        data.get("yield"),
    )
    if (
        not isinstance(ingredients, list)
        or not 1 <= len(ingredients) <= 300
        or not all(finite(v) and 0 < v <= 100000 for v in [portion, batch])
    ):
        abort(400)
    grams = 0
    parts, nutrients, coverage, units = [], {}, {}, {}
    cache = {} if cache is None else cache
    for item in ingredients:
        if not isinstance(item, dict):
            abort(400)
        weight = item.get("grams")
        if weight is not None:
            if not finite(weight) or not 0 <= weight <= 100000:
                abort(400)
            weight = weight * portion / batch
            grams += weight
        key = (item.get("kind"), str(item.get("id")))
        if key[0] not in ("unknown", "ref", "fdc", "catalog"):
            abort(400)
        if key[0] != "unknown" and key not in cache:
            cache[key] = lookup(*key)
        row = cache.get(key, {})
        parts.append(
            weight * row["raw"] / 100
            if weight is not None and row.get("raw") is not None
            else None
        )
        if weight is None:
            continue
        units.update(
            {
                str(u["id"]): {"name": u["name"], "unit": u["unit"]}
                for u in row.get("measurements", [])
            }
        )
        for k, v in row.get("nutrients", {}).items():
            if v is not None:
                nutrients[k] = nutrients.get(k, 0) + weight * v / 100
                coverage[k] = coverage.get(k, 0) + 1
    raw = sum(parts) if grams and None not in parts else None
    index = (
        service("patient-library/percentile", {"raw": raw * 100 / grams})["index"]
        if raw is not None
        else None
    )
    if any(k not in units for k in nutrients):
        factors = service("patient-library/factors")
        for r in factors:
            units.setdefault(str(r["nutrient"]), {"name": r["name"], "unit": r["unit"]})
    return dict(
        portion=portion,
        grams=grams,
        raw=raw,
        index=index,
        parts=parts,
        nutrients=nutrients,
        coverage=coverage,
        units=units,
        count=len(parts),
    )


_VOLUME_ML = {"ml": 1, "l": 1000, "liter": 1000, "fl oz": 29.5735295625,
              "cup": 236.5882365, "tablespoon": 14.78676478125, "teaspoon": 4.92892159375}


def amount_parts(amount):
    amount = re.sub(r"^(?:one|a|an)\s+", "1 ", amount.strip().lower())
    match = re.fullmatch(r"(\d+/\d+|\d+(?:\.\d+)?|\.\d+)\s*([a-z][a-z .-]*)", amount)
    if not match:
        return None, ""
    try:
        value = float(Fraction(match[1]))
    except (ZeroDivisionError, ValueError, OverflowError):
        return None, ""
    unit = match[2].strip().removesuffix("s")
    unit = {"liter": "l", "litre": "l", "milliliter": "ml", "millilitre": "ml",
            "tbsp": "tablespoon", "tsp": "teaspoon", "gram": "g", "kilogram": "kg",
            "fluid ounce": "fl oz", "ounce": "oz"}.get(unit, unit)
    return (value, unit) if 0 < value <= 100000 or (value == 0 and unit == "g") else (None, "")


def eaten_weight(amount, portions):
    value, unit = amount_parts(amount)
    if value is None:
        return None, None
    if unit in {"g", "kg", "oz"}:
        return value * {"g": 1, "kg": 1000, "oz": 28.349523125}[unit], "Reported weight"
    measures = []
    for p in portions:
        if isinstance(p, list):
            label, grams = p
            match = re.match(r"^(\d+(?:\.\d+)?)\s+(.+)$", label.lower())
            if not match:
                continue
            count, label = float(match[1]), match[2]
        else:
            count = float(p.get("amount") or 0)
            grams = float(p.get("grams") or 0)
            label = (p.get("modifier") or p.get("description") or p.get("unit") or "").lower()
        original = label
        label = re.sub(r"\s*\((?:no ice|nfs|\d.*)\)\s*$", "", label).strip()
        if count > 0 and grams > 0:
            measures.append((label, float(grams) / count, original))
    if unit == "serving":
        named = [(grams, source) for label, grams, source in measures if label in ("serving", "nlea serving")]
        if len({grams for grams, _ in named}) == 1:
            return value * named[0][0], named[0][1]
        return None, None
    for label, grams, source in measures:
        if label == unit:
            return value * grams, source
    if unit in _VOLUME_ML:
        for label, grams, source in measures:
            if label in _VOLUME_ML:
                return value * _VOLUME_ML[unit] * grams / _VOLUME_ML[label], source
    return None, None


def confirmed_log(data):
    foods = data.get("foods")
    if not isinstance(foods, list) or not 1 <= len(foods) <= 40:
        abort(400)
    parts, items, cache = [], [], {}
    for f in foods:
        if not isinstance(f, dict) or not isinstance(f.get("amount"), str) or len(f["amount"]) > 80:
            abort(400)
        ref = f.get("reference")
        record, kind, ident = {}, "unknown", None
        if ref:
            if not isinstance(ref, dict) or ref.get("kind") not in {"ref", "fdc", "catalog"}:
                abort(400)
            kind, ident = ref["kind"], str(ref.get("id", ""))
            if (kind, ident) not in cache:
                cache[kind, ident] = lookup(kind, ident)
            record = cache[kind, ident]
        grams, basis = eaten_weight(f["amount"], record.get("portions", []))
        if grams is not None and not 0 <= grams <= 100000:
            abort(400)
        value, unit = amount_parts(f["amount"])
        # Only explicit volume is exposed as consumed mL.
        ml = value * _VOLUME_ML[unit] if unit in _VOLUME_ML else None
        items.append(dict(grams=grams, basis=basis, ml=ml, quantity=value, unit=unit, reference=dict(
            kind=kind, id=ident if kind=="catalog" else int(ident), name=record["name"], catalogId=record.get("catalog_id"),
            source=record.get("source_key"), revision=record.get("revision") or "FNDDS 2017-18") if ref else None))
        parts.append(dict(kind=kind, id=ident, grams=grams))
    return dict(items=items, nutrition=serving(dict(ingredients=parts, portion=1, **{"yield": 1}), cache))
