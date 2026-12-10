import { analyze, codes, foodsByCode } from "./journal.mjs";

const beans = [
  [
    codes.chickpeas,
    "Chickpeas",
    /\b(?:chick[ -]?peas?|garbanzo(?: beans?)?)\b/i,
  ],
  [
    codes.white,
    "White beans",
    /\b(?:white beans?|cannellini|navy beans?|great northern beans?)\b/i,
  ],
  [codes.black, "Black beans", /\bblack beans?\b/i],
  [41106080, "Kidney beans", /\bkidney beans?\b/i],
  [41104080, "Pinto beans", /\bpinto beans?\b/i],
  [41305020, "Lentils", /\blentils?\b/i],
];

export function labelMatch(text) {
  if (
    /\b(soup|chili|sauce|hummus|salad|mixed|refried|baked|curry|oil|dressing|dip)\b/i.test(
      text,
    )
  )
    return null;
  const matches = beans.filter(([, , pattern]) => pattern.test(text));
  return matches.length === 1 ? matches[0][0] : null;
}

export function beanComparison(code, memory = "", requestedCode = null) {
  const selected = beans.find((row) => row[0] === code);
  if (!selected) return null;
  const preferences = memory
    .split(/[.!?;,\n]|\bbut\b/i)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const eligible = beans.filter(
    ([candidate, , pattern]) =>
      candidate !== code &&
      !preferences.some(
        (note) =>
          /\b(?:avoid|dislike|allerg\w*|no|never|can't|cannot|don't)\b/i.test(
            note,
          ) && pattern.test(note),
      ),
  );
  const requested = eligible.find(([candidate]) => candidate === requestedCode);
  const preferred = eligible.find(([, , pattern]) =>
    preferences.some(
      (note) =>
        /\b(prefer|like|buy|keep|have|love|use)\b/i.test(note) &&
        pattern.test(note),
    ),
  );
  const ranked = eligible
    .map((row) => ({ row, rank: analyze([[row[0], 100]]).rank.rank }))
    .sort((a, b) => a.rank - b.rank);
  const alternative = requested || preferred || ranked[0]?.row;
  if (!alternative) return null;
  const row = ([food, name]) => ({
    code: food,
    name,
    band: analyze([[food, 100]]).band,
    reference: foodsByCode.get(food).name,
  });
  return {
    base: row(selected),
    alternative: row(alternative),
    preferred: Boolean(preferred && alternative === preferred),
  };
}
