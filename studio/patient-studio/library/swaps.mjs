import { extract } from "./facets.mjs";
import { nutrientBreakdown } from "../../web/inflammation/recipe-nutrients.mjs";
import {
  calculateRecipe,
  ingredientAmount,
} from "../../web/inflammation/recipe-model.mjs";
import { foodsByCode } from "../../web/inflammation/model.mjs";
import { allowed, constraints, norm } from "./search.mjs";
import { families } from "./ingredient-roles.mjs";
export const roles = new Map();
for (const [family, tip, items] of families)
  for (const [code, name, aliases] of items) {
    if (!foodsByCode.has(code)) throw Error("Missing source for " + name);
    roles.set(code, {
      code,
      name,
      family,
      tip,
      aliases: [...new Set(aliases.split("|").map(norm))],
    });
  }
const has = (s, t) => (" " + s + " ").includes(" " + t + " ");
function matches(q) {
  const text = norm(q);
  return [...roles.values()]
    .map((f) => ({
      f,
      n: Math.max(
        0,
        ...f.aliases.filter((a) => has(text, a)).map((a) => a.length),
      ),
    }))
    .filter((m) => m.n)
    .sort((a, b) => b.n - a.n);
}
export const isSwap = (q) =>
  /\bswaps?\b|substitut|replac|instead of|alternativ|exchange for|switch (?:from|out)|use in place of|use other than/i.test(
    q,
  );
export function swapRequest(q, recipes) {
  let target = q,
    replacement = null;
  const repl = q.match(
    /(?:swap|replace|switch|substitute)\s+(.+?)\s+(?:with|to)\s+(.+?)(?:\s+in\b|$)/i,
  );
  const inverse = q.match(
    /(?:use|try)\s+(.+?)\s+instead of\s+(.+?)(?:\s+in\b|$)/i,
  );
  if (repl) {
    target = repl[1];
    replacement = matches(repl[2])[0]?.f.code || -1;
  } else if (inverse && !/\b(what|could|can|should)\b/.test(inverse[1])) {
    target = inverse[2];
    replacement = matches(inverse[1])[0]?.f.code || -1;
  } else {
    const t = q.match(
      /(?:instead of|in place of|substitute for|substitutes for|swap for|alternative (?:to|for)|replacement for)\s+(.+?)(?:\s+in (?:my |the |a )?|$)/i,
    );
    target = t ? t[1] : q.split(/\s+in (?:my|the|a)\b/i)[0];
  }
  const match = matches(target)[0]?.f;
  const suffix =
    q
      .replace(/in place of/gi, "instead of")
      .match(/\bin (?:my |the |a |this )?(.+?)\??$/i)?.[1] || "";
  const qnames = norm(suffix)
    .split(" ")
    .filter(
      (w) =>
        w.length > 2 &&
        ![
          "recipe",
          "dish",
          "that",
          "the",
          "bowlful",
          "for",
          "rice",
          "index",
          "lower",
        ].includes(w),
    );
  const mentions = matches(target),
    specific =
      mentions[0]?.n > 1 &&
      mentions[0]?.f.aliases.some(
        (a) => a.includes(" ") && has(norm(target), a),
      );
  const generic = match?.aliases.filter((a) => has(norm(target), a)) || [];
  const matchRow = (r) =>
    match &&
    r.ingredients.find(
      (it) =>
        it.code === match.code ||
        (!specific &&
          roles.get(it.code)?.family === match.family &&
          generic.some((a) => has(norm(it.name), a))),
    );
  const candidates = qnames.length
    ? recipes
        .map((r) => ({
          r,
          n: qnames.filter((w) => has(norm(r.title), w)).length,
          contains: !!matchRow(r),
        }))
        .filter((x) => x.n)
        .sort(
          (a, b) =>
            b.n - a.n ||
            Number(b.contains) - Number(a.contains) ||
            a.r.title.length - b.r.title.length,
        )
    : [];
  const r = candidates[0]?.r,
    found = r && matchRow(r);
  return {
    code: found?.code || match?.code || 0,
    recipe: r,
    replacement,
    unmatchedRecipe: !!suffix && !r,
    missingInRecipe: !!(r && match && !found),
    selectedText: target,
    explicitRecipe: suffix,
  };
}
export function foodRecipe(code) {
  return {
    title: roles.get(code)?.name || foodsByCode.get(code)?.name || "Ingredient",
    yield: 1,
    ingredients: [
      { name: foodsByCode.get(code)?.name, code, amount: 100, unit: "g" },
    ],
    steps: [],
  };
}
function analyze(r) {
  return calculateRecipe({ ...r, servings: 1 });
}
export function substituteOptions(
  r,
  index,
  restrictions = "",
  specific = null,
) {
  const old = r.ingredients[index],
    m = roles.get(old?.code);
  if (!m)
    return {
      reason:
        "This ingredient has no reviewed culinary substitutes in the preview.",
      options: [],
    };
  const before = analyze(r),
    g = ingredientAmount(old).grams;
  if (!before.ready || !(g > 0))
    return {
      reason:
        "Confirm the ingredient matches and amounts before comparing this recipe.",
      options: [],
    };
  const v = extract(restrictions).vals,
    c = constraints(restrictions),
    options = [];
  if (v.exclude) c.exclude = v.exclude.map(norm);
  const protein = (rec, a) =>
    nutrientBreakdown(rec.ingredients, a.partsByRow, 1003).total;
  for (const dest of roles.values()) {
    if (
      dest.family !== m.family ||
      dest.code === m.code ||
      (specific && specific !== dest.code) ||
      !allowed(dest.name, c)
    )
      continue;
    if (
      m.family === "Cooking fats" &&
      r.steps?.some((s) => /\bbake\b/i.test(s))
    )
      continue;
    const variant = structuredClone(r),
      foodName = dest.name;
    variant.ingredients[index] = {
      ...variant.ingredients[index],
      name: foodName,
      code: dest.code,
      amount: g,
      unit: "g",
    };
    const after = analyze(variant);
    if (
      !after.ready ||
      (v.keepProtein && protein(variant, after) < protein(r, before)) ||
      after.index.rank >= before.index.rank ||
      after.index.per100g >= before.index.per100g
    )
      continue;
    const shortName = {
      56205008: "rice",
      56205018: "rice",
      11411410: "yogurt",
      11411200: "yogurt",
      11411400: "yogurt",
      63223020: "strawberries",
      63223610: "strawberries",
      63219000: "raspberries",
      63203600: "blueberries",
      63203010: "blueberries",
      61204010: "lemon",
      61207010: "lime",
    }[m.code];
    const unique =
      shortName &&
      !r.ingredients.some(
        (it, j) => j !== index && norm(it.name).includes(norm(shortName)),
      );
    const names = [m.name, ...m.aliases, old.name, unique ? shortName : ""]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    const rx = new RegExp(
      "\\b(?:" +
        names.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") +
        ")\\b",
      "gi",
    );
    variant.steps = variant.steps.map((s) =>
      s.replace(rx, foodName.toLowerCase()),
    );
    variant.title = r.title.replace(rx, foodName.toLowerCase());
    if (variant.title === r.title)
      variant.title = r.title + " with " + foodName.toLowerCase();
    options.push({
      candidate: dest,
      before,
      after,
      recipe: variant,
      grams: g,
      original: m,
      delta: before.index.rank - after.index.rank,
    });
  }
  options.sort(
    (a, b) =>
      b.delta - a.delta || a.candidate.name.localeCompare(b.candidate.name),
  );
  return {
    options,
    reason: specific
      ? "The specified replacement could not be verified as a lower-index culinary match."
      : "None of the comparable options tested gives a lower modeled index for this amount.",
  };
}
