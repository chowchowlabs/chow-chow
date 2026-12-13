import { foodService } from "./food-service.mjs";
import {
  foodInflammationPercentile,
  foodsByCode,
} from "../web/inflammation/model.mjs";
import { recipeInflammation } from "../web/inflammation/recipe-model.mjs";
import {
  ingredientMethodMask,
  recipeMethods,
} from "../patient-studio/library/recipe-method-model.mjs";
import { inflammationSource } from "../patient-studio/library/inflammation-search.mjs";
const starterRecipes = () => foodService("patient-library/starters", {});
const methodIds = recipeMethods.map((method) => method.id);
const maskFor = (method) => 1 << methodIds.indexOf(method);
const tokens = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const singular = (word) =>
  word
    .replace(/ies$/, "y")
    .replace(/(?<=[eo])es$/, "")
    .replace(/s$/, "");
const aliases = {
  berry: [
    "berry",
    "blueberry",
    "blackberry",
    "raspberry",
    "strawberry",
    "cranberry",
  ],
  chickpea: ["chickpea", "garbanzo", "chana"],
};
function matches(text, search) {
  const words = new Set(tokens(text).map(singular));
  return tokens(search)
    .map(singular)
    .every((word) =>
      (aliases[word] || [word]).some((option) => words.has(option)),
    );
}

let foodsRequest;
function ingredientScores() {
  return (foodsRequest ||= foodService("patient-library/scored-foods", {})
    .then((rows) =>
      rows.map((food) => ({
        code: food.code,
        title: food.name,
        raw: food.raw,
        percentile: foodInflammationPercentile(food.raw),
        methods:
          ingredientMethodMask(foodsByCode.get(food.code)) |
          1 |
          (food.nutrients[1008] > 0 ? maskFor("edii") : 0) |
          (Object.values(food.nutrients).some(Number.isFinite)
            ? maskFor("dii")
            : 0),
        published: food.published_raw != null,
      })),
    )
    .catch((error) => {
      foodsRequest = undefined;
      throw error;
    }));
}

async function checkedRecipes(search) {
  const recipes = await starterRecipes();
  return recipes
    .filter((recipe) => {
      const ingredients = recipe.ingredients.map((i) => i.name).join(" ");
      return (
        matches(recipe.title + " " + ingredients, search.query) &&
        search.include.every((term) => matches(ingredients, term)) &&
        !search.exclude.some((term) => matches(ingredients, term)) &&
        (!search.soup || /soup|stew/i.test(recipe.title))
      );
    })
    .flatMap((recipe) => {
      const minutes = /^\d+ min$/.test(recipe.time)
        ? Number.parseInt(recipe.time, 10)
        : null;
      if (search.time != null && (minutes == null || minutes > search.time))
        return [];
      const model = recipeInflammation(recipe, 1);
      const mask = [...model.partsByRow.values()].reduce(
        (bits, part) => bits | ingredientMethodMask(part.food),
        0,
      );
      if (
        (search.method === "fii" && !model.ready) ||
        !(mask & maskFor(search.method))
      )
        return [];
      return [
        {
          title: recipe.title,
          source: recipe.origin,
          route: { type: "starter", id: recipe.id },
          minutes,
          percentile: model.ready ? model.index.rank : null,
          matched: model.result.parts.length,
          required: model.result.parts.length + model.open,
        },
      ];
    });
}

export async function searchInflammation(input) {
  const {
    type,
    query = "",
    sort = "low",
    method = "fii",
    detail = false,
    soup = false,
    time = null,
    include = [],
    exclude = [],
    limit = 20,
    offset = 0,
  } = input;
  if (
    !["ingredients", "recipes"].includes(type) ||
    !["low", "high", "scored", "all"].includes(sort) ||
    !methodIds.includes(method) ||
    typeof query !== "string" ||
    query.length > 170 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 40 ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > 5000 ||
    (time != null && (!Number.isFinite(time) || time < 0 || time > 999)) ||
    ![include, exclude].every(
      (list) =>
        Array.isArray(list) &&
        list.length <= 12 &&
        list.every((term) => typeof term === "string" && term.length < 80),
    )
  )
    throw new RangeError("Invalid inflammation filters.");
  if (type === "ingredients") {
    const candidates = (await ingredientScores()).filter(
      (food) => food.methods & maskFor(method) && matches(food.title, query),
    );
    const names =
      query &&
      candidates.filter((food) =>
        matches(food.title.split(/[,(]/, 1)[0], query),
      );
    const items = names?.length ? names : candidates;
    items.sort(
      method === "fii"
        ? (a, b) =>
            (sort === "high" ? b.raw - a.raw : a.raw - b.raw) ||
            a.title.localeCompare(b.title)
        : (a, b) => a.title.localeCompare(b.title),
    );
    return {
      type,
      method,
      sort,
      items: items.slice(offset, offset + limit),
      count: items.length,
      more: offset + limit < items.length,
    };
  }
  const search = {
    query,
    sort,
    method,
    time,
    include,
    exclude,
    soup,
    detail,
    limit,
    offset,
  };
  if (sort === "all" && method === "fii" && !detail) {
    const filters = {};
    if (include.length) filters.ingredients = include;
    if (exclude.length) filters.exclude = exclude;
    if (time != null) filters.max_total = time;
    if (soup) filters.soup = true;
    const page = await foodService("patient-library/query", {
      q: query,
      limit,
      offset,
      filters: JSON.stringify(filters),
    });
    return {
      type,
      method,
      sort,
      count: page.eligibleCount,
      more: page.more,
      items: page.items.map((d) => ({
        title: d.title,
        source: d.source,
        minutes: d.minutes,
        percentile: d.composition?.fiiPercentile ?? null,
        route: { type: "catalog", id: d.slug },
      })),
    };
  }
  const documents = await foodService("patient-library/scored-recipes", {});
  const records = documents
    .filter(
      (d) =>
        matches(d.title + " " + d.ingredients.join(" "), query) &&
        (time == null || (d.minutes != null && d.minutes <= time)) &&
        (!soup || /soup|stew/i.test(d.title)) &&
        include.every((x) => matches(d.ingredients.join(" "), x)) &&
        !exclude.some((x) => matches(d.ingredients.join(" "), x)),
    )
    .filter(
      (d) =>
        method === "fii" &&
        (sort === "all" || Number.isFinite(d.composition?.fiiPercentile)),
    )
    .map((d) => ({
      title: d.title,
      source: d.source,
      minutes: d.minutes,
      percentile: d.composition?.fiiPercentile ?? null,
      route: { type: "catalog", id: d.slug },
    }));
  const catalog = { items: records, count: records.length };
  // Reviewed recipes use their original weighed ingredient records.
  const checked = await checkedRecipes(search);
  const items = [...(catalog?.items || []), ...checked];
  if (detail)
    items.sort(
      (a, b) =>
        Number(b.title.toLowerCase() === query.toLowerCase()) -
          Number(a.title.toLowerCase() === query.toLowerCase()) ||
        a.title.length - b.title.length,
    );
  if (method === "fii" && !detail && sort !== "all")
    items.sort(
      (a, b) =>
        (sort === "high"
          ? b.percentile - a.percentile
          : a.percentile - b.percentile) || a.title.localeCompare(b.title),
    );
  const count = (catalog?.count || 0) + checked.length;
  return {
    type,
    method,
    sort,
    items: items.slice(offset, offset + limit),
    count,
    more: offset + limit < count,
  };
}

export function inflammationAnswer(page) {
  const target = page.type === "ingredients" ? "ingredients" : "recipes";
  const first = page.items[0];
  if (!first) return `I found no ${target} with usable data for those filters.`;
  const rank =
    first.percentile == null || page.method !== "fii"
      ? ""
      : ` ${first.title} is at ${Number(first.percentile.toFixed(1))} / 100.`;
  return (
    `I found ${page.count.toLocaleString("en-US")} ${page.count === 1 ? target.slice(0, -1) : target} with ${page.method === "fii" ? (page.sort === "all" ? "recipe and coverage information" : "Food Inflammation Index data") : "data for this method"}.${rank}` +
    (page.method === "fii"
      ? " The percentile compares equal weights with reference foods."
      : " Open a result to see the available inputs.")
  );
}

export function inflammationSources(id) {
  const method = recipeMethods.find((method) => method.id === id);
  return [
    !method || id === "fii"
      ? inflammationSource
      : { issuer: method.label, title: method.name, url: method.source },
  ];
}
