import { recipeFromEntry, recipeSnapshot, recipePortion } from "../recipes.mjs";
import { cookingSteps } from "../home-context.mjs";
import { newRecipe } from "../../web/inflammation/recipe-model.mjs";
import { catalogIngredients, catalogSourceGap } from "./catalog-ingredients.mjs";

function fromSnapshot(snapshot, extra = {}) {
  return {
    origin: "My kitchen",
    kind: "Recipe",
    time: "",
    steps: [],
    ...extra,
    id: snapshot.id,
    version: snapshot.version || 1,
    title: snapshot.name,
    yield: snapshot.yield,
    ingredients: snapshot.ingredients,
  };
}

export function libraryRecipe(draft, foodName) {
  return fromSnapshot(recipeSnapshot(draft, foodName), {
    ...draft.library,
    steps: cookingSteps(draft),
    kitchen: draft.kitchen,
    cookingStep: draft.step,
  });
}

export function libraryMeal(entry, foodName) {
  const snapshot = recipeFromEntry(entry, foodName);
  const portion = entry.portion ?? 1;
  const expected = entry.revised && entry.recipeSnapshot && entry.rows?.length
    ? recipePortion(snapshot, portion) : null;
  const adjusted = entry.compositionAdjusted || (expected && (
    expected.length !== entry.rows.length ||
    expected.some(([code, grams], index) =>
      entry.rows[index][0] !== code || Math.abs(entry.rows[index][1] - grams) > 0.000001)
  ));
  if (adjusted) {
    const recorded = recipeFromEntry({ ...entry, recipeSnapshot: null }, foodName);
    snapshot.ingredients = recorded.ingredients.map(item => ({
      ...item, amount: item.amount == null ? null : item.amount * snapshot.yield,
    }));
  }
  return {
    id: entry.id,
    portion,
    meal: entry.meal || entry.type,
    editable: Boolean(entry.rows?.length),
    adjusted: Boolean(adjusted),
    nutrition: adjusted ? null : entry.nutritionSnapshot,
    recipe: fromSnapshot(snapshot, { steps: snapshot.steps || [], source: snapshot.source }),
  };
}

export function libraryCatalogRecipe(document, options) {
  const parsed = newRecipe(document, undefined, options);
  const ingredients = catalogIngredients(document, parsed);
  for (const [index, code, grams] of document.inflammationMatches || []) {
    const row = ingredients[index];
    if (!row || row.choices) continue;
    ingredients[index] = { ...row, code, amount: grams, unit: "g", match: "reference estimate" };
  }
  for (const line of document.lines || []) {
    const index = line.position - 1;
    if (!ingredients[index] || line.raw !== document.ingredients[index] || line.links?.length !== 1) continue;
    const [link] = line.links;
    const food = document.foods?.[link.food_id];
    if (!food || link.evidence?.assumption || ["optional", "alternative"].includes(link.evidence?.relation)) continue;
    const ingredient = ingredients[index];
    ingredient.catalogId = food.id;
    ingredient.catalogRevision = food.revision;
    if (food.references?.[0]?.fdc_id) ingredient.fdcId = Number(food.references[0].fdc_id);
    if (Number.isFinite(line.grams_min) && line.grams_min > 0 && line.grams_min === line.grams_max) {
      ingredient.amount = line.grams_min;
      ingredient.unit = "g";
    }
  }
  const quarterCups = ingredients.some(row => row.choices) && parsed.yield === 2.25;
  return {
    ...parsed,
    id: "catalog:" + document.slug,
    catalogId: document.slug,
    foodId: document.food_id,
    origin: document.publisher || document.source,
    source: document.url || (document.source === "Food Hero" ? parsed.source : ""),
    kind: "Recipe",
    time: document.minutes != null ? `${document.minutes} min total` : "",
    ingredients,
    sourceGap: catalogSourceGap(document.source, document.title, document.ingredients),
    yield: quarterCups ? 9 : document.servingsMin > 0 && document.servingsMin === document.servingsMax
      ? document.servingsMin
      : !/^\s*\d+\s*(?:[-–—]|to\b)/i.test(parsed.yieldText) ? parsed.yield : "",
    portionUnit: quarterCups ? "¼ cup" : parsed.servingUnit === "cups" ? "cup" : "serving",
    version: 1,
    steps: document.steps || [],
    image: document.image,
    sourceLines: document.ingredients,
    publishedIndex: document.composition?.fiiPercentile,
  };
}

export function storeLibraryRecipe(db, r) {
  let draft = db.drafts.find((d) => d.id === r.id && d.p === db.profile);
  if (!draft) {
    draft = { id: r.id, p: db.profile };
    db.drafts.unshift(draft);
  }
  const {
    id,
    title: recipe,
    version: recipeVersion,
    yield: servings,
    ingredients,
    steps,
    kitchen,
    cookingStep,
    ...library
  } = structuredClone(r);
  Object.assign(draft, {
    recipe,
    recipeVersion,
    yield: servings,
    ingredients,
    steps,
    library,
    rows: recipePortion(r, 1),
    touchedAt: Date.now(),
  });
}

export function libraryMealRecord(r, portion, meal) {
  const snapshot = {
    id: r.id,
    name: r.title,
    version: r.version,
    yield: r.yield,
    ingredients: structuredClone(r.ingredients),
    steps: [...r.steps],
    ...(r.source ? { source: r.source } : {}),
  };
  return {
    type: "Meal",
    title: r.title,
    portion,
    meal,
    recipeSnapshot: snapshot,
    rows: recipePortion(snapshot, portion),
  };
}
