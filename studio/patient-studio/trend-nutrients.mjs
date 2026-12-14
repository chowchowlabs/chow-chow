import {journalFoodFacts, journalFoods, nutrientName, recordedFoodFacts} from "./journal-food.mjs";

const resolvedFoods = new WeakMap();
const loading = new WeakSet();

// Older matched items can have a USDA identity and a serving, with no saved nutrient amounts.
export async function loadTrendFoods(entries, lookup = journalFoodFacts) {
  const jobs = [];
  for (const entry of entries) {
    if (entry.type !== "Meal" && entry.type !== "Drink") continue;
    const foods = entry.foodLog?.foods || entry.reportedFoods || [];
    for (const food of foods) {
      if (!food.reference || food.reference.kind === "ref" || loading.has(food)) continue;
      if (Object.values(food.itemNutrition?.nutrients || {}).some(Number.isFinite)) continue;
      if (!entry.intakeProfileId && Object.values(currentNutrition(entry)?.nutrients || {}).some(Number.isFinite)) continue;
      const cached = resolvedFoods.get(food);
      if (cached?.facts || cached?.retryAfter > Date.now()) continue;
      loading.add(food);
      jobs.push({food,entry});
    }
  }
  let changed = false;
  async function worker() {
    while (jobs.length) {
      const {food,entry} = jobs.pop();
      try {
        const facts = await lookup(food,entry);
        resolvedFoods.set(food,{facts});
        if (Object.keys(facts.values).length) changed = true;
      } catch {
        resolvedFoods.set(food,{retryAfter:Date.now()+30000});
      } finally {
        loading.delete(food);
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(jobs.length,4)},worker));
  return changed;
}

export function currentNutrition(entry) {
  const snapshot = entry.nutritionSnapshot;
  // Intake projections already describe the quantity eaten and omit both serving fields.
  return snapshot && Number(entry.portion ?? 1) === Number(snapshot.portion ?? 1) ? snapshot : null;
}

export function trendNutrients(entry) {
  const readings = new Map();
  if (entry.type !== "Meal" && entry.type !== "Drink") return readings;
  const snapshot = currentNutrition(entry);
  // Stale recipe facts refer to the old serving. Reconstruct from the edited recipe or rows.
  const stale = entry.nutritionSnapshot && !snapshot;
  const foods = stale ? (entry.recipeSnapshot || entry.rows?.length
    ? journalFoods({...entry,foodLog:null,reportedFoods:null}) : []) : journalFoods(entry);
  const count = snapshot?.count || foods.length;
  function reading(id, amount, covered, meta) {
    if (!/^\d+$/.test(id) || !Number.isFinite(amount) || !Number.isInteger(covered) || covered < 1 || covered > count) return;
    const {name, unit} = meta || nutrientName(id);
    readings.set(id, {value:amount, covered, count, name, unit});
  }
  const totals = new Map();
  for (const food of foods) {
    const {values, units} = resolvedFoods.get(food)?.facts || recordedFoodFacts(food);
    for (const [id,value] of Object.entries(values)) {
      if (!Number.isFinite(value)) continue;
      const total = totals.get(id) || {amount:0, covered:0};
      total.amount += value;
      total.covered++;
      total.meta = units[id] || total.meta;
      totals.set(id, total);
    }
  }
  for (const [id,total] of totals) reading(id,total.amount,total.covered,total.meta);
  for (const [id,value] of Object.entries(snapshot?.nutrients || {})) {
    const covered = snapshot.coverage?.[id];
    if (covered < (readings.get(id)?.covered || 0)) continue;
    const label = snapshot.labels?.[id];
    reading(id,value,covered,snapshot.units?.[id] || (label && {name:label[0],unit:label[1]}) || readings.get(id));
  }
  return readings;
}
