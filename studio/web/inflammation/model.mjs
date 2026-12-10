import {foods, factors, publishedFoods, recipeFoods} from './catalog.mjs';
import {entryDate, validDate, todayLocal} from '../records.mjs';

export const version = 'fii-raw-usda1718-v1';
function modelFood([code, name, group, ...amounts]) {
  const terms = amounts.map((amount, i) => amount * factors[i][3] / factors[i][4]);
  const raw = terms.reduce((sum, term) => sum + term, 0);
  return [code, {code, name, group, amounts, terms, raw}];
}
export const catalog = new Map(foods.map(modelFood));

export const foodsByCode = new Map([...catalog, ...recipeFoods.map(modelFood)]);
for (const [code,name,group,raw,...amounts] of publishedFoods) {
  const terms = amounts.map((a,i)=>a*factors[i][3]/factors[i][4]);
  foodsByCode.set(code,{code,name,group,raw,amounts,terms,published:true});
}
const bundledFoodCount = foodsByCode.size;

export function searchFoods(query) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  return [...catalog.values()].filter(food => {
    const label = (food.name + ' ' + food.code).toLowerCase();
    return terms.every(term => label.includes(term));
  }).sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name));
}

const positive = n => typeof n === 'number' && Number.isFinite(n) && n > 0;
const weightRange = (rate, low, high) => {
  const a = rate * low / 100, b = rate * high / 100;
  return [Math.min(a, b), Math.max(a, b)];
};
const sumRanges = (ranges) => ranges.reduce(([low, high], pair) => [low + pair[0], high + pair[1]], [0, 0]);

export function estimate(draft) {
  if (draft?.version !== version || !['food', 'recipe', 'menu'].includes(draft.mode)) return {need:'Choose a food, recipe or menu item.'};
  if (!Array.isArray(draft.rows) || !draft.rows.length) return {need:'Add at least one reference food.'};
  if (draft.mode === 'food' && draft.rows.length !== 1) return {need:'Choose one food.'};
  if (draft.unresolved?.length) return {need:'A food or portion still needs a match.'};
  const parts = [];
  let share = 1;
  if (draft.mode === 'recipe') {
    if (!positive(draft.yield) || !positive(draft.servings) || draft.servings > draft.yield)
      return {need:'How many equal portions did the recipe make, and how many did you eat?'};
    share = draft.servings / draft.yield;
  }
  for (const row of draft.rows) {
    const scenarios = row?.scenarios ?? [row];
    if (!Array.isArray(scenarios) || !scenarios.length) return {need:'Choose a reference food.'};
    const options = [];
    for (const scenario of scenarios) {
      const food = foodsByCode.get(scenario?.code);
      if (!food) return {need:'Choose a matching prepared food.'};
      if (!positive(scenario.low) || !positive(scenario.high) || scenario.high < scenario.low)
        return {need:'Check the portion range.'};
      const low = scenario.low * share, high = scenario.high * share;
      options.push({food, low, high, range:weightRange(food.raw, low, high)});
    }
    const range = [Math.min(...options.map(o=>o.range[0])), Math.max(...options.map(o=>o.range[1]))];
    parts.push({...options[0], options, range});
  }
  if (draft.mode !== 'food' && !draft.complete)
    return {need:'Are the main ingredients, fats, sauces and extras accounted for? Confirm the match or leave the estimate open.'};
  if (draft.mode === 'menu' && !draft.source?.trim())
    return {need:'Which restaurant or menu source describes this order, including substitutions?'};
  const range = sumRanges(parts.map(p => p.range));
  const nutrients = {};
  for (const [name, index] of [['protein', 0], ['energy', 3], ['fiber', 6]]) {
    nutrients[name] = sumRanges(parts.map(part => {
      const bounds = part.options.map(o => weightRange(o.food.amounts[index],o.low,o.high));
      return [Math.min(...bounds.map(b=>b[0])), Math.max(...bounds.map(b=>b[1]))];
    }));
  }
  if (![...range, ...Object.values(nutrients).flat()].every(Number.isFinite)) return {need:'Check the quantities and units.'};
  return {parts, range, nutrients, groups:[...new Set(parts.map(p => p.food.group))]};
}

export function periodSummary(meals, end, days) {
  if (!validDate(end) || ![1, 7, 30].includes(days)) throw new Error('Choose a valid period.');
  const startDate = new Date(end + 'T12:00:00');
  startDate.setDate(startDate.getDate() - days + 1);
  const start = todayLocal(startDate);
  const entries = meals.filter(m => validDate(entryDate(m)) && entryDate(m) >= start && entryDate(m) <= end)
    .map(meal => ({meal, date:entryDate(meal), result:estimate(meal.foodEstimate)}))
    .sort((a, b) => b.date.localeCompare(a.date));
  const matched = entries.filter(e => e.result.range);
  const sum = read => matched.length ? sumRanges(matched.map(e => read(e.result))) : null;
  return {start, end, days, entries, matched:matched.length, loggedDays:new Set(entries.map(e => e.date)).size,
    range:sum(r => r.range), protein:sum(r => r.nutrients.protein), fiber:sum(r => r.nutrients.fiber),
    energy:sum(r => r.nutrients.energy), groups:[...new Set(matched.flatMap(e => e.result.groups))].sort()};
}

// Public display scale: percentile of raw composition per 100 g in this catalog.
// We compare equal weights so eating more of a single food cannot improve its rank.
const reference = [...catalog.values()].map(f => f.raw).sort((a,b)=>a-b);
export function foodInflammationPercentile(value) {
  if (!Number.isFinite(value)) return null;
  let below=0, equal=0;
  for(const score of reference) {
    if(Math.abs(score-value)<1e-10) equal++;
    else if(score<value) below++;
    else break;
  }
  return 100*(below+equal/2)/reference.length;
}
export function exactRecipeIndex(result) {
  if (!result.parts?.length || result.parts.some(part => part.options.length !== 1 || part.low !== part.high)) return null;
  const grams = result.parts.reduce((sum, part) => sum + part.low, 0);
  const portionRaw = result.range[0];
  const per100g = portionRaw * 100 / grams;
  return {grams, portionRaw, per100g, rank:foodInflammationPercentile(per100g)};
}
function densityBound(parts, upper) {
  const rates=parts.flatMap(p=>p.options.map(o=>o.food.raw));
  let a=Math.min(...rates),b=Math.max(...rates);
  // At a trial density, the signed residual is additive. The optimizing option
  // and one of its two endpoint masses therefore suffice for each ingredient.
  for(let n=0;n<45;n++) {
    const middle=(a+b)/2;
    const residual=parts.reduce((total,p)=>{
      const candidates=p.options.flatMap(o=>[(o.food.raw-middle)*o.low,(o.food.raw-middle)*o.high]);
      return total+(upper?Math.max(...candidates):Math.min(...candidates));
    },0);
    if(residual>0)a=middle;else b=middle;
  }
  return (a+b)/2;
}
export function displayRange(result) {
  if(!result.parts?.length) return null;
  const low=foodInflammationPercentile(densityBound(result.parts,false)), high=foodInflammationPercentile(densityBound(result.parts,true));
  return [Math.min(95,5*Math.floor(low/5)),Math.min(100,5*(Math.floor(high/5)+1))];
}

// The standalone build starts with the bundled release. The hosted app obtains
// this same versioned reference from Postgres before opening the Library.
export function applyFoodReference(data) {
  if(data.version!==version || data.foods.length!==bundledFoodCount || !data.foods.every(row=>foodsByCode.has(row.code)))throw Error("Incompatible food reference");
  const weights=new Map(data.factors.map(row=>[row.nutrient,row]));
  for(const factor of factors){
    const row=weights.get(factor[0]);factor[3]=row.weight;factor[4]=row.reference_amount;
  }
  for(const row of [...data.foods, ...(data.supplemental || [])]){
    registerReferenceFood(row);
  }
  const scores=[...catalog.values()].map(f=>f.raw).sort((a,b)=>a-b);
  reference.splice(0,reference.length,...scores);
}

export function registerReferenceFood(row) {
  const food=foodsByCode.get(row.code) || {code:row.code,name:row.name,group:row.group,published:row.published_raw != null};
  food.amounts=factors.map(([id])=>row.nutrients[id]);
  food.terms=food.amounts.map((value,i)=>value*factors[i][3]/factors[i][4]);
  food.raw=row.raw;
  foodsByCode.set(row.code,food);
  return food;
}
