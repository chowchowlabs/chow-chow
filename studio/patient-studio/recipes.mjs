import {ingredientAmount} from '../web/inflammation/recipe-model.mjs';
export function recipeSnapshot(draft, foodName) {
  return {
    id: draft.id,
    version: draft.recipeVersion || 1,
    name: draft.recipe,
    yield: draft.yield || 1,
    ingredients: draft.ingredients?.map(item => ({ ...item })) ||
      (draft.rows || []).map(([code, amount]) => ({ name: foodName(code), amount, unit: "g", code })),
  };
}

export function ingredientsFromForm(rows, prior, matchFood) {
  return rows.map(row => ({
    name: String(row.name ?? "").trim(),
    amount: row.amount === "" || row.amount == null ? null : Number(row.amount),
    unit: String(row.unit ?? "").trim(),
  })).filter(row => row.name || row.amount !== null || row.unit).map(({ name, amount, unit }) => {
    if (!name || (amount !== null && (!Number.isFinite(amount) || amount <= 0 || !unit))) {
      throw Error("Give each ingredient a name. Include a unit when you enter an amount.");
    }
    const original = prior.find(item => item.name === name);
    if(original?.catalogId || original?.fdcId || original?.referenceCode)return {...original,name,amount,unit};
    const code = original?.code || matchFood(name);
    return { name, amount, unit, ...(code ? { code } : {}) };
  });
}

export function recipePortion(snapshot, portion) {
  if (!snapshot?.ingredients.length || !Number.isFinite(portion) || portion <= 0 || !Number.isFinite(snapshot.yield) || snapshot.yield <= 0) return null;
  const rows = [];
  for (const item of snapshot.ingredients) {
    if (!item.code || !item.amount) return null;
    const grams = item.unit?.toLowerCase() === "g" ? Number(item.amount) : ingredientAmount(item).grams;
    if (!(grams > 0 && Number.isFinite(grams))) return null;
    rows.push([item.code, grams * portion / snapshot.yield]);
  }
  return rows;
}

export function recipeFromEntry(entry, foodName) {
  if (entry.recipeSnapshot) return structuredClone(entry.recipeSnapshot);
  return {
    name: entry.title,
    yield: 1,
    ingredients: [
      ...(entry.rows || []).map(([code, grams]) => ({ name: foodName(code), amount: grams / (entry.portion || 1), unit: "g", code })),
      ...(entry.unmatched || []).map(name => ({ name, amount: null, unit: "" })),
    ],
  };
}
