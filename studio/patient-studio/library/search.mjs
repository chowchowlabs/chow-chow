import { extract } from "./facets.mjs";
import { embed } from "../../web/inflammation/embeddings.mjs";
import { foodsByCode } from "../../web/inflammation/model.mjs";
import { calculateRecipe } from "../../web/inflammation/recipe-model.mjs";
import { nutrientBreakdown } from "../../web/inflammation/recipe-nutrients.mjs";
const alias = {
  garbanzo: "chickpea",
  garbanzos: "chickpea",
  channa: "chickpea",
  chana: "chickpea",
  dahl: "lentil",
  dal: "lentil",
  porridge: "oat",
  oatmeal: "oat",
  oats: "oat",
  yoghurt: "yogurt",
  supper: "dinner",
  breakkie: "breakfast",
  courgette: "zucchini",
  aubergine: "eggplant",
  cilantro: "coriander",
  fibre: "fiber",
  tofu: "curd",
};
const stop = new Set(
  "a an the this that these those my mine our saved personal own your i im me we us any something some what which how much many there it its is are be can could do does you for from in of with to and or as at by on please should like would love want need only find looking look search show give get using use uses made make making cook cooking have got contains containing eat eating serve serves servings serving per than less least most under over below above within around roughly about takes minutes minute min mins hours hour hr g grams gram mg kcal calories calorie has hasnt thats than ready takes take tasty good quick fast speedy simple easy healthy ideas idea recipe recipes dish dishes food foods ingredient ingredients highest lowest high low higher lower rich packed more fewer most best match matches index score inflammatory inflammation anti antiinflammatory fii potential fiber protein proteinpacked highprotein vegetarian vegan meatless plant based gluten dairy free breakfast breakfasts lunch lunches dinner dinners snack snacks before after lot lots full of meal meals morning evening no less then five ten fifteen twenty thirty forty sixty half quarter macronutrients nutrition nutrients nutritional facts tell tellme nutritionals nutritional content of scan source bring pulls listed except added added".split(
    " ",
  ),
);
const normalize = (text) =>
  String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9.]+/g, " ")
    .trim();
function singular(w) {
  return (
    alias[w] ||
    (/ies$/.test(w)
      ? w.slice(0, -3) + "y"
      : w.length > 3 && /s$/.test(w) && !/ss$/.test(w)
        ? w.slice(0, -1)
        : w)
  );
}
const words = (text) =>
  normalize(text).split(" ").filter(Boolean).map(singular);
const norm = (text) => words(text).join(" ");
const cosine = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
const foods = [...foodsByCode.values()].map((f) => ({
  f,
  words: new Set(words(f.name)),
  name: norm(f.name),
}));
let vectors;
const recipeMemo = new WeakMap();
function recipeInfo(r) {
  let info = recipeMemo.get(r);
  if (info) return info;
  const ing = r.ingredients.map((i) => i.name).join(" "),
    tags = [r.kind, r.time, r.origin];
  if (r.id === "bowl")
    tags.push("grain bowl warm savory plant based lunch dinner");
  if (r.kind === "Lunch") tags.push("lunch dinner supper main meal");
  if (r.title.toLowerCase().includes("salad"))
    tags.push("cold chilled fresh side salad");
  if (r.id === "overnight-oatmeal")
    tags.push("make ahead chilled creamy no cook porridge morning");
  if (r.kind === "Drink") tags.push("drink beverage blender fruit breakfast");
  const label = [r.title, ing, ...tags].join(" "),
    a = calculateRecipe({ ...r, servings: 1 });
  info = {
    label,
    terms: new Set(words(label)),
    title: norm(r.title),
    vector: embed(label),
    text: norm(ing),
    analysis: a,
  };
  recipeMemo.set(r, info);
  return info;
}
const dairy = /\b(milk|cream|cheese|whey|yogurt|butter)\b/;
const meat =
  /\b(chicken|beef|pork|ham|turkey|fish|salmon|cod|tuna|shrimp|gelatin)\b/;
const animal = /\b(egg|eggs|honey)\b/;
const grains = /\b(wheat|bulgur|barley|couscous|rye)\b/;
const plantMilk = /\b(soy|almond|oat|coconut|rice) milk\b/g;
export function constraints(text) {
  const t = normalize(text)
    .replace(/dairyfree/g, "dairy free")
    .replace(/glutenfree/g, "gluten free");
  return {
    vegan: /\bvegan\b|plant based/.test(t),
    veg: /vegetarian|meatless/.test(t),
    dairyfree: /dairy free|without dairy|no dairy/.test(t),
    glutenfree: /gluten free|without gluten|no gluten/.test(t),
    exclude: [
      ...t.matchAll(
        /(?:without|excluding|no|avoid)\s+([a-z]+(?:\s+(?:milk|rice|oil|beans))?)/g,
      ),
    ]
      .map((m) => norm(m[1]))
      .filter((s) => !["cook", "dairy", "gluten", "meat"].includes(s)),
  };
}
export function allowed(text, c) {
  const t = norm(text),
    plain = t.replace(plantMilk, "plant drink");
  return (
    !((c.vegan || c.veg) && meat.test(t)) &&
    !(c.vegan && (animal.test(t) || dairy.test(plain))) &&
    !(c.dairyfree && dairy.test(plain)) &&
    !(c.glutenfree && grains.test(t)) &&
    !c.exclude.some((x) => (" " + t + " ").includes(" " + x + " "))
  );
}
const numWords = {
  five: 5,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  sixty: 60,
};
function parse(q) {
  let s = normalize(q)
    .replace(/half (?:an? )?hour/g, "30 minutes")
    .replace(/quarter (?:of )?(?:an? )?hour/g, "15 minutes")
    .replace(/\b(five|ten|fifteen|twenty|thirty|forty|sixty)\b/g, (w) =>
      String(numWords[w]),
    );
  const mark = (n) =>
    new RegExp(
      "(?:(under|below|less than|fewer than|up to|within|at most|over|more than|at least|minimum|above)\\s*)?(\\d+(?:\\.\\d+)?)\\s*(?:" +
        n +
        ")\\b",
    );
  const time = s.match(mark("min(?:ute)?s?|hours?|hrs?")),
    energy = s.match(mark("kcal|calories?"));
  const gram = s.match(
    /(?:(at least|over|more than|under|less than|up to|at most)\s*)?(\d+(?:\.\d+)?)\s*(?:g|grams?)\s*(?:of )?(protein|fiber|fibre)\b/,
  );
  const spec = (m, unit) =>
    m ? { op: m[1] || "at most", n: +m[2] * unit } : null;
  const low =
    /\b(?:low|lower|lowest|less|anti)\b.*\b(?:inflam\w*|index|fii)\b|\bantiinflammatory\b/.test(
      s,
    );
  const high =
    /\b(?:high|more|most|rich|packed|higher|highest)\b.*\b(protein|fiber|fibre)\b|\b(protein|fiber|fibre) (?:rich|packed)\b/.test(
      s,
    );
  const meal = /breakfast|morning/.test(s)
    ? "breakfast"
    : /lunch|dinner|supper|evening/.test(s)
      ? "main"
      : "";
  const mine =
    /\bmy (?:own |saved )?(?:recipes?|collection|cookbook|library)\b|\b(?:i saved|i created|ive saved|my saved)\b/.test(
      s,
    );
  const c = constraints(s);
  let text = s
    .replace(
      /(?:without|excluding|avoid|no)\s+[a-z]+(?:\s+(?:milk|rice|oil|beans))?/g,
      " ",
    )
    .replace(/food hero/g, " ")
    .replace(
      /\b(?:i saved|i created|ive saved|cookbook|collection|library)\b/g,
      " ",
    );
  const terms = [
    ...new Set(
      words(text).filter(
        (w) =>
          !stop.has(w) && !stop.has(alias[w]) && !/^\d+(?:\.\d+)?$/.test(w),
      ),
    ),
  ];
  return {
    s,
    terms,
    c,
    mine,
    low,
    high,
    meal,
    hero: /food hero/.test(s),
    time:
      spec(time, time && /h(?:our|r)/.test(time[0]) ? 60 : 1) ||
      (/\b(?:quick|speedy|fast)\b/.test(s) ? { op: "at most", n: 30 } : null),
    energy: spec(energy, 1),
    gram: gram
      ? {
          ...spec(gram, 1),
          op: gram[1] || "at least",
          k: gram[3] === "protein" ? 1003 : 1079,
        }
      : null,
    sortK: /protein/.test(s) ? 1003 : 1079,
    plainRecipe: /\b(recipe|recipes|dish|dishes)\b/.test(s),
    plainFood:
      /\b(ingredient|ingredients|nutrition facts|nutrients|food code|usda)\b/.test(
        s,
      ),
  };
}
function fits(value, limit) {
  if (!limit) return true;
  if (!Number.isFinite(value)) return false;
  if (["under", "below", "less than", "fewer than"].includes(limit.op))
    return value < limit.n;
  if (["over", "above", "more than"].includes(limit.op)) return value > limit.n;
  if (["at least", "minimum"].includes(limit.op)) return value >= limit.n;
  return value <= limit.n;
}
const timeMinutes = (r) =>
  r.time?.includes("chilling") ? Infinity : parseInt(r.time) || NaN;
const foodNames = new Set(foods.flatMap((o) => [...o.words]));
function ranking(doc, queryVector, terms, searchable, isRecipe) {
  const hits = terms.filter((t) => doc.terms.has(t)).length,
    phrase = terms.length && doc.title.includes(terms.join(" "));
  if (!terms.length) return 1;
  const cov = hits / terms.length,
    sim = cosine(doc.vector, queryVector),
    hasFoodTerm = searchable.length > 0;
  if (hasFoodTerm && searchable.some((t) => !doc.terms.has(t))) return -1;
  if (!hits && sim < (isRecipe ? 0.46 : 0.61)) return -1;
  if (!hits && terms.every((t) => t.length < 3)) return -1;
  return (
    (phrase ? 1.5 : 0) +
    cov * 1.9 +
    sim +
    (doc.title === terms.join(" ") ? 1 : 0)
  );
}
const culinary = new Set(
  "chickpea rice lentil oat quinoa salmon tofu milk yogurt egg banana apple berry blueberry raspberry chicken beef pork carrot bean spinach broccoli butter broccoli tomato soup salad pasta noodle potato barley almond walnut cheese oil cucumber chicken lemon orange sugar eggplant".split(
    " ",
  ),
);
export function searchCatalog(query, recipes, isMine, savedOnly) {
  const { vals, rest } = extract(query);
  const intent = parse(rest);
  intent.s = normalize(query);
  intent.time = vals.time ?? intent.time;
  intent.energy = vals.energy ?? intent.energy;
  intent.meal = vals.meal ?? intent.meal;
  intent.hero = vals.source === "hero" || intent.hero;
  intent.low = vals.sort === "index" || intent.low;
  if (vals.sort === "protein" || vals.sort === "fiber") {
    intent.high = true;
    intent.sortK = vals.sort === "protein" ? 1003 : 1079;
  }
  intent.c = {
    ...intent.c,
    veg: vals.diet === "vegetarian" || intent.c.veg,
    vegan: vals.diet === "vegan" || intent.c.vegan,
    dairyfree: !!vals.dairy || intent.c.dairyfree,
    glutenfree: !!vals.gluten || intent.c.glutenfree,
    exclude: [...intent.c.exclude, ...(vals.exclude || []).map(norm)],
  };
  const code = normalize(query).match(
    /^(?:(?:usda|fndds|food|code|record|id)\s+)*(\d{8})$/,
  )?.[1];
  if (code) {
    const f = foodsByCode.get(+code);
    return {
      recipes: [],
      ingredients: f && !savedOnly ? [{ f, relevance: 100 }] : [],
      intent,
      mine: savedOnly,
    };
  }
  const terms = intent.terms,
    vec = embed(terms.length ? terms.join(" ") : query),
    effectiveMine = savedOnly || intent.mine;
  const constrained =
    intent.time ||
    intent.energy ||
    intent.gram ||
    intent.meal ||
    intent.hero ||
    vals.protein ||
    vals.fiber ||
    vals.source;
  const requested = terms.filter((w) => culinary.has(w) && foodNames.has(w));
  const unknown =
    terms.length &&
    terms.every((t) => !foodNames.has(t)) &&
    terms.every((t) => /[^aeiou]{5}/i.test(t) || /(.)\1{3}/.test(t));
  const results = [];
  for (const r of recipes) {
    if (
      (effectiveMine && !isMine(r)) ||
      (intent.hero && r.origin !== "Food Hero") ||
      (vals.source === "kitchen" &&
        (r.origin === "Food Hero" || r.origin === "Chow Chow")) ||
      unknown
    )
      continue;
    const d = recipeInfo(r);
    if (!allowed(d.text, intent.c) || !fits(timeMinutes(r), intent.time))
      continue;
    if (
      (intent.meal === "main" && !["Dinner", "Lunch"].includes(r.kind)) ||
      (intent.meal === "breakfast" && !["Breakfast", "Drink"].includes(r.kind))
    )
      continue;
    if (
      (intent.meal === "lunch" && r.kind !== "Lunch") ||
      (intent.meal === "dinner" && r.kind !== "Dinner")
    )
      continue;
    if (
      (intent.meal === "drink" && r.kind !== "Drink") ||
      (intent.meal === "snack" && r.kind !== "Snack")
    )
      continue;
    const n = (k) =>
      d.analysis.ready
        ? nutrientBreakdown(r.ingredients, d.analysis.partsByRow, k).total
        : null;
    if (
      !fits(n(1003), vals.protein) ||
      !fits(n(1079), vals.fiber) ||
      !fits(n(1008), intent.energy) ||
      !fits(intent.gram ? n(intent.gram.k) : null, intent.gram)
    )
      continue;
    if ((intent.low || intent.high) && !d.analysis.ready) continue;
    const relevance = ranking(d, vec, terms, requested, true);
    if (relevance < 0) continue;
    results.push({
      r,
      relevance,
      rank: d.analysis.index?.rank ?? Infinity,
      nutrient: intent.high ? n(intent.sortK) : 0,
      protein: vals.protein ? n(1003) : null,
      fiber: vals.fiber ? n(1079) : null,
      energy: vals.energy ? n(1008) : null,
    });
  }
  results.sort((a, b) =>
    intent.low
      ? a.rank - b.rank || b.relevance - a.relevance
      : intent.high
        ? b.nutrient - a.nutrient || b.relevance - a.relevance
        : b.relevance - a.relevance,
  );
  const ingredientResults = [];
  if (
    !effectiveMine &&
    !constrained &&
    !intent.hero &&
    !unknown &&
    (!intent.plainRecipe || intent.plainFood) &&
    (terms.length || intent.low || intent.high || Object.keys(vals).length)
  ) {
    if (!vectors) vectors = foods.map((o) => embed(o.f.name));
    for (let i = 0; i < foods.length; i++) {
      const o = foods[i];
      if (!allowed(o.f.name, intent.c)) continue;
      const exactCode = String(o.f.code) === intent.s;
      let relevance = exactCode
        ? 100
        : ranking(
            { title: o.name, terms: o.words, vector: vectors[i] },
            vec,
            terms,
            requested,
            false,
          );
      if (
        (terms.length === 1 && /^\d+$/.test(terms[0]) && !exactCode) ||
        relevance < 0
      )
        continue;
      if (o.name.startsWith(terms.join(" "))) relevance += 0.55;
      if (!exactCode) relevance -= Math.min(o.name.length / 200, 0.5);
      ingredientResults.push({ f: o.f, relevance });
    }
    ingredientResults.sort((a, b) =>
      intent.low
        ? a.f.raw - b.f.raw || b.relevance - a.relevance
        : intent.high
          ? b.f.amounts[intent.sortK === 1003 ? 0 : 6] -
              a.f.amounts[intent.sortK === 1003 ? 0 : 6] ||
            b.relevance - a.relevance
          : b.relevance - a.relevance,
    );
  }
  return {
    recipes: results,
    ingredients: ingredientResults,
    intent,
    mine: effectiveMine,
  };
}
export { norm, words };
