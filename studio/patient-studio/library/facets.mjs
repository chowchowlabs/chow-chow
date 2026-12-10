// Keep a single query. A control edits the same phrase a person can type.
const numbers = {
  five: 5,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  sixty: 60,
};
const number = "(\\d+(?:\\.\\d+)?|" + Object.keys(numbers).join("|") + ")";
const op =
  "(?:(at least|at most|up to|within|under|below|less than|fewer than|over|above|more than|minimum|maximum)\\s*)?";
const suffix = "(?:\\s+(or less|or fewer|or more))?";
const limits = {
  below: "under",
  "less than": "under",
  "fewer than": "under",
  within: "up to",
  "at most": "up to",
  maximum: "up to",
  above: "over",
  "more than": "over",
  minimum: "at least",
  "or less": "up to",
  "or fewer": "up to",
  "or more": "at least",
};
const limit = (value, ops, defaultOp, mult = 1) => ({
  op: limits[ops] || ops || defaultOp,
  n: (numbers[value] ?? Number(value)) * mult,
});
export const keys = [
  "diet",
  "meal",
  "time",
  "keepProtein",
  "exclude",
  "dairy",
  "gluten",
  "protein",
  "fiber",
  "energy",
  "sort",
  "source",
];
export const names = {
  diet: "Eating pattern",
  meal: "Meal",
  time: "Total time",
  exclude: "Exclude ingredients",
  dairy: "Dairy ingredients",
  gluten: "Gluten ingredients",
  protein: "Protein",
  fiber: "Fiber",
  energy: "Energy",
  keepProtein: "Keep protein",
  sort: "Sort by",
  source: "Recipe source",
};
export function extract(q) {
  const vals = {},
    spans = {};
  let work = q;
  function scan(k, rx, decode) {
    for (const m of [...work.matchAll(rx)]) {
      const val = decode(m);
      if (val == null) continue;
      vals[k] =
        k === "exclude" ? [...new Set([...(vals[k] || []), ...val])] : val;
      (spans[k] ??= []).push([m.index, m.index + m[0].length]);
      work =
        work.slice(0, m.index) +
        " ".repeat(m[0].length) +
        work.slice(m.index + m[0].length);
    }
  }
  scan(
    "keepProtein",
    /\b(?:keep (?:or increase )?(?:the )?protein|without (?:losing|reducing) protein|no less protein)\b/gi,
    () => true,
  );
  scan(
    "dairy",
    /\b(?:dairy[- ]free|(?:no|without|excluding|avoid) dairy)\b/gi,
    () => true,
  );
  scan(
    "gluten",
    /\b(?:gluten[- ]free|(?:no|without|excluding|avoid) gluten)\b/gi,
    () => true,
  );
  scan(
    "time",
    new RegExp(
      "\\b" + op + number + "[- ]*(min(?:ute)?s?|hours?|hrs?)\\b" + suffix,
      "gi",
    ),
    (m) =>
      limit(
        m[2].toLowerCase(),
        (m[4] || m[1] || "").toLowerCase(),
        "up to",
        /^h/i.test(m[3]) ? 60 : 1,
      ),
  );
  if (!vals.time)
    scan(
      "time",
      /\b(quick|speedy|fast|half an? hour|quarter of an? hour)\b/gi,
      (m) => limit(m[0].startsWith("quarter") ? "15" : "30", "", "up to"),
    );
  for (const [k, unit] of [
    ["protein", "(?:g|grams?)\\s+(?:of )?protein"],
    ["fiber", "(?:g|grams?)\\s+(?:of )?fib(?:er|re)"],
    ["energy", "(?:kcal|calories?)"],
  ]) {
    scan(
      k,
      new RegExp(
        "\\b" +
          op +
          number +
          "\\s*" +
          unit +
          "\\b(?:\\s+per serving)?" +
          suffix,
        "gi",
      ),
      (m) =>
        limit(
          m[2].toLowerCase(),
          (m[3] || m[1] || "").toLowerCase(),
          k === "energy" ? "up to" : "at least",
        ),
    );
  }
  scan(
    "sort",
    /\b(?:(?:lower|low|lowest|least)[- ]+(?:(?:dietary )?inflammat(?:ion|ory)(?: (?:index|score|potential))?|index|fii)(?: first)?|anti[- ]?inflammatory|(?:high|higher|highest|more|most)[- ]+(?:protein|fib(?:er|re))(?: first)?|(?:protein|fib(?:er|re))[- ](?:rich|packed))\b/gi,
    (m) =>
      /protein/i.test(m[0])
        ? "protein"
        : /fib[er]/i.test(m[0])
          ? "fiber"
          : "index",
  );
  scan("source", /\b(?:from )?(food hero|my kitchen)\b/gi, (m) =>
    /^food/i.test(m[1]) ? "hero" : "kitchen",
  );
  scan("diet", /\b(?:vegans?|vegetarian|meatless|plant[- ]based)\b/gi, (m) =>
    /vegan|plant/i.test(m[0]) ? "vegan" : "vegetarian",
  );
  scan(
    "meal",
    /\b(?:breakfasts?|morning meal|lunch(?:es)?|dinners?|supper|main meals?|snacks?|drinks?)\b/gi,
    (m) =>
      /^breakfast|^morning/i.test(m[0])
        ? "breakfast"
        : /^drink/i.test(m[0])
          ? "drink"
          : /^snack/i.test(m[0])
            ? "snack"
            : /^lunch/i.test(m[0])
              ? "lunch"
              : /^(dinner|supper)/i.test(m[0])
                ? "dinner"
                : "main",
  );
  scan(
    "exclude",
    /\b(?:without|excluding|avoid|no)\s+([^,.?;!]+?)(?=\s+(?:with|under|over|in |that |but |from |and (?:at|under|over|without|no|with)\b)|[,.;?!]|\s{2,}|$)/gi,
    (m) => {
      const terms = m[1]
        .trim()
        .split(/\s+and\s+/i)
        .map((t) => t.trim())
        .filter(Boolean);
      return terms.length &&
        !/^(?:cook|cooking|preparation|more|less)\b/i.test(terms[0])
        ? terms
        : null;
    },
  );
  return { vals, spans, rest: work.replace(/\s+/g, " ").trim() };
}
const titles = {
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  lunch: "Lunch",
  dinner: "Dinner",
  main: "Lunch or dinner",
  breakfast: "Breakfast",
  drink: "Drink",
  snack: "Snack",
  hero: "Food Hero",
  kitchen: "My kitchen",
  index: "Lower index first",
  protein: "Higher protein first",
  fiber: "Higher fiber first",
};
export function phrase(k, v) {
  if (!v) return "";
  if (k === "keepProtein") return "keep or increase protein";
  if (k === "exclude") return v.map((s) => "without " + s).join(", ");
  if (k === "time" || k === "energy" || k === "fiber" || k === "protein")
    return (
      v.op +
      " " +
      v.n +
      " " +
      {
        time: "minutes",
        energy: "kcal",
        fiber: "g fiber",
        protein: "g protein",
      }[k]
    );
  if (k === "dairy" || k === "gluten") return k + "-free";
  if (k === "source") return "from " + titles[v];
  if (k === "meal" && v === "main") return "main meal";
  return titles[v]?.toLowerCase() ?? "";
}
export function label(k, v) {
  if (k === "keepProtein") return "Keep protein";
  if (k === "sort") return titles[v];
  if (k === "exclude") return "Without " + v.join(", ");
  if (k === "dairy" || k === "gluten")
    return k === "dairy" ? "Exclude dairy" : "Exclude gluten ingredients";
  if (typeof v === "object") {
    const sign = { under: "<", "up to": "≤", over: ">", "at least": "≥" }[v.op],
      u = { protein: "g", fiber: "g", time: "min", energy: "kcal" }[k];
    return (
      (["protein", "fiber"].includes(k) ? names[k] + " " : "") +
      sign +
      " " +
      v.n +
      " " +
      u
    );
  }
  return titles[v] || String(v);
}
export function updatePhrase(q, k, v) {
  const parsed = extract(q),
    ranges = parsed.spans[k] || [],
    input = phrase(k, v);
  if (!!v && JSON.stringify(parsed.vals[k]) === JSON.stringify(v)) return q;
  if (!ranges.length)
    return [q.trim().replace(/[,;]+$/, ""), input].filter(Boolean).join(", ");
  let next = q;
  for (let i = ranges.length - 1; i >= 0; i--) {
    const [start, end] = ranges[i];
    next = next.slice(0, start) + (i === 0 ? input : "") + next.slice(end);
  }
  return next
    .replace(/\bin\s+(?=up to|at least|under|over)/gi, "")
    .replace(/\s*,(?:\s*,)+/g, ",")
    .replace(/(?:,\s*)?(?:\band|\bwith|\bin|\bfor|\bfrom)\s*(?=,|$)/gi, "")
    .replace(/\s+([,?.])/g, "$1")
    .replace(/^[,;\s]+|[,;\s]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
