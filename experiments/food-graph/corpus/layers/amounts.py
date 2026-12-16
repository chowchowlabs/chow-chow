"""Split recognizable measures from food labels. Preserve ambiguous text for review."""

import re
from fractions import Fraction

import pyarrow as pa
import pyarrow.parquet as pq

FRACTIONS = dict(
    zip("½¼¾⅓⅔⅛⅜⅝⅞", (0.5, 0.25, 0.75, 1 / 3, 2 / 3, 0.125, 0.375, 0.625, 0.875))
)
NUM = r"(?:\d+[ -]+\d+/\d+|\d+/\d+|\d*\s*[½¼¾⅓⅔⅛⅜⅝⅞]|\d+(?:[.,]\d+)?|\.\d+)"
UNITS = {
    "fl oz": r"fl(?:uid)?\.?\s*(?:oz|ounces?)",
    "oz": "oz|ounces?",
    "lb": "lbs?|pounds?",
    "g": "g|gr|grams?|grammes?",
    "kg": "kg|kilograms?",
    "mg": "mg",
    "ml": "ml|millilit(?:er|re)s?",
    "l": "l|lit(?:er|re)s?",
    "cl": "cl",
    "cup": "cups?",
    "tbsp": "tbsp|tablespoons?",
    "tsp": "tsp|teaspoons?",
    "stick": "sticks?",
}
PACK = r"(?:cans?|tins?|jars?|packages?|packets?|packs?|pkgs?\.?|bags?|boxes|box|bottles?|bricks?|blocks?|cartons?|tubs?|pouch(?:es)?|containers?)"
MEASURE = rf"(?P<size>{NUM})\s*[-–‑]?\s*(?P<measure>{'|'.join(UNITS.values())})\b\.?"
# Prefer an explicit container to interpreting a volume conversion as a pack size.
SIZE = re.compile(
    rf"^(?:(?P<before>{PACK})\s+)?(?P<paren>\()?\s*{MEASURE}"
    rf"(?P<each>\s+each)?\s*(?(paren)\))"
    rf"(?:\s+(?P<after>{PACK})\b)?(?:\s+of)?[ ,]+(?P<food>.+)$",
    re.IGNORECASE,
)
COUNT = re.compile(rf"^({NUM})(?:\s*[x×]\s*|\s+)(.+)$", re.IGNORECASE)
ONLY = re.compile(
    rf"\(?\s*{NUM}(?:\s*(?:{'|'.join(UNITS.values())})\.?)?\s*\)?", re.IGNORECASE
)
MASS = {"oz": 28.349523125, "lb": 453.59237, "kg": 1000, "g": 1, "mg": 0.001}


def number(text):
    if text[-1] in FRACTIONS:
        return int(text[:-1].strip() or 0) + FRACTIONS[text[-1]]
    return float(
        sum(Fraction(part) for part in text.replace(",", ".").replace("-", " ").split())
    )


def split_amount(label, raw, qty, high, unit):
    """Return a cleaned label and secondary measure. Never multiply a conversion."""
    text = label.strip()
    if ONLY.fullmatch(text):
        return (None, None, None, None, "unresolved", None)
    match = SIZE.match(text)
    food = match["food"].strip() if match else text
    # Some archive keys already dropped the measure but kept "box of" or "package".
    counted = COUNT.match(raw.strip())
    if counted:
        source = SIZE.match(counted[2])
        if source and (
            source["paren"] or source["before"] or source["after"] or not unit
        ):
            pack = source["before"] or source["after"]
            if pack:
                food = re.sub(
                    rf"^{re.escape(pack)}\s+(?:of\s+)?", "", food, flags=re.IGNORECASE
                )
            if not match:
                match = source
    if (
        not match
        or not re.search(r"[^\W\d_]", food)
        or food.startswith(("or ", "to ", "+", "/"))
    ):
        return None
    # Recover a modifier lost by the archive only when the remaining words match.
    # A trademark glyph was commonly expanded into the literal letters "tm".
    if counted and source:
        product = source["food"].split(",")[0].strip().lower()
        key = product.replace("™", "tm")
        if (
            key == food.lower()
            or re.sub(r"\b(?:diced|minced|chopped|sliced)\s+", "", key) == food.lower()
        ):
            food = product.replace("™", "")
    try:
        value = number(match["size"])
    except (ValueError, ZeroDivisionError, OverflowError):
        return None
    if value <= 0:
        return None
    measure = next(
        k for k, v in UNITS.items() if re.fullmatch(v, match["measure"], re.IGNORECASE)
    )
    pack = match["before"] or match["after"]
    if pack:
        pack = pack.lower().rstrip(".")
        pack = {"boxes": "box", "pouches": "pouch"}.get(pack, pack.removesuffix("s"))
        if pack == "pkg":
            pack = "package"
    if unit and re.fullmatch(PACK, unit, re.IGNORECASE):
        pack = unit
    if pack and qty and qty > 1 and match["before"] and not match["each"]:
        basis = "unclear total or each"
    elif pack or match["each"]:
        basis = "per package" if pack else "each"
    elif unit and match["paren"]:
        basis = "alternate"
    else:
        basis = "stated"
    # Separate declared mass from edible yield and from the archive's own grams.
    grams = None
    if (
        measure in MASS
        and basis in ("each", "per package")
        and qty
        and qty > 0
        and high in (None, qty)
    ) and (
        counted
        and source
        and source["size"] == match["size"]
        and not re.search(r"\d,\d{3}$", match["size"])
    ):
        try:
            if number(counted[1]) == qty and (not unit or unit == pack):
                grams = round(value * MASS[measure] * qty, 6)
        except (ValueError, ZeroDivisionError, OverflowError):
            pass
    return food, pack, value, measure, basis, grams


def parse_lines(db, root):
    # Narrow the full scan to likely candidates before parsing individual occurrences.
    candidates = db.sql(r"""
        SELECT parent,pos,label,raw,qty,qty_max,unit FROM lines
        WHERE regexp_matches(label,'^\s*\(?[0-9.½¼¾⅓⅔⅛⅜⅝⅞]')
        OR regexp_matches(lower(label), '^([a-z]+)\s+\(\s*[0-9]')
        OR regexp_matches(lower(raw),'^\s*[0-9½¼¾⅓⅔⅛⅜⅝⅞]+[^0-9(]{0,16}\([0-9]')
        OR regexp_matches(lower(raw),'^\s*[0-9]+[ -]+(?:[x×][ -]*)?[0-9.]+[ -]?(?:oz|ounce|g\b|kg|lb|pound|ml|fl)')
    """).to_arrow_reader(65536)
    schema = pa.schema(
        [
            ("parent", pa.int64()),
            ("pos", pa.int32()),
            ("food", pa.string()),
            ("container", pa.string()),
            ("size", pa.float64()),
            ("size_unit", pa.string()),
            ("basis", pa.string()),
            ("declared_g", pa.float64()),
        ]
    )
    with pq.ParquetWriter(root / "measures.parquet", schema) as writer:
        for batch in candidates:
            rows = []
            for parent, pos, *args in zip(*(col.to_pylist() for col in batch.columns)):
                parsed = split_amount(*args)
                if parsed:
                    rows.append((parent, pos, *parsed))
            if rows:
                writer.write_table(
                    pa.Table.from_arrays(
                        [
                            pa.array(col, type=f.type)
                            for col, f in zip(zip(*rows), schema)
                        ],
                        schema=schema,
                    )
                )
