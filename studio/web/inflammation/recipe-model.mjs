import {foodsByCode, estimate, exactRecipeIndex, version} from './model.mjs';
import {portions} from './portions.mjs';
import {parseItem} from './recognition.mjs';
import {recipeExamples} from './recipe-examples.mjs';

export {recipeExamples};
export const foodHero = 'https://foodhero.org';
export const usda = 'https://fdc.nal.usda.gov/download-datasets/';
export const method = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12302825/';

const suggestions = {
  'overnight-oatmeal': [
    ['Rolled oats', 57602100],
    ['Yogurt', 11411200, 11432000, 11435020],
    ['Milk', 11113000, 11112210],
    ['Berries', 63203010, 63203600, 63223020, 63223610, 63219000, 63201600, 63223110],
    ['Apple', 63101000],
  ],
  'stovetop-oatmeal': [
    ['Water', 94000100, 94100100],
    ['Rolled oats', 57602100],
  ],
  'baked-berry-oatmeal': [
    ['Rolled oats', 57602100], ['Baking powder'], ['Cinnamon'], ['Salt'],
    ['Eggs', 31101010], ['Brown sugar', 91102010], ['Vanilla'],
    ['Milk', 11113000, 11112210], ['Butter or margarine', 81101000, 81102010],
    ['Cane berries', 63219000, 63201010, 63201600], ['Walnuts', 42116000],
  ],
  'banana-berry-smoothie': [
    ['Banana', 63107010],
    ['Frozen berries', 63203600, 63223610, 63201600],
    ['Milk', 11113000, 11112210],
    ['Orange juice', 61210000, 61210010, 61210220],
  ],
};
const simplify = value => String(value).normalize('NFKC').toLowerCase();
const words = value => simplify(value).match(/[a-z0-9]+/g) ?? [];
const fractions = {'⅛':'1/8','⅓':'1/3','⅔':'2/3','⅜':'3/8','⅝':'5/8','⅞':'7/8','½':'1/2','¼':'1/4','¾':'3/4'};
const expandFractions = value => value.replace(/[⅛⅓⅔⅜⅝⅞½¼¾]/g, (ch, i) => (/\d/.test(value[i - 1] ?? '') ? ' ' : '') + fractions[ch]);
const valid = value => Number.isFinite(value) && value >= 0.001 && value <= 100_000;

export function findExamples(query) {
  const tokens = words(query);
  return recipeExamples.filter(recipe => {
    const searchable = words(recipe.title);
    if (recipe.slug === 'overnight-oatmeal') searchable.push('oats', 'blueberry', 'blueberries', 'berry', 'berries');
    return searchable.some(word => word.length > 3 && tokens.includes(word));
  });
}

export function searchTitle(value) {
  const name = parseItem(expandFractions(value)).name || value;
  const words = name.match(/[\p{L}\p{N}%'-]+/gu) ?? [];
  return words.join(' ').slice(0, 100).trim();
}

export function findIngredient(query, limit = 12) {
  const terms = words(query);
  if (!terms.length) return [];
  return [...foodsByCode.values()]
    .filter(food => {
      const label = simplify(food.name + ' ' + food.code);
      return terms.every(term => label.includes(term) || (term.length > 3 && label.includes(term.replace(/ies$/, 'y').replace(/s$/, ''))));
    })
    .sort((a, b) => {
      const queryStart = terms[0].replace(/s$/, '');
      return Number(simplify(b.name).startsWith(queryStart)) - Number(simplify(a.name).startsWith(queryStart))
        || a.name.length - b.name.length || a.name.localeCompare(b.name);
    })
    .slice(0, limit).map(food => food.code);
}

function ingredientSuggestions(name) {
  const clean = name.split(/[,(]/)[0]
    .replace(/\b(?:chopped|diced|sliced|shredded|melted|uncooked|packed|divided|peeled|drained|beaten|optional|finely)\b/gi, '')
    .trim();
  return findIngredient(clean, 5);
}
export function newIngredient(line = '', hint = null, suggest = true) {
  const spec = parseItem(expandFractions(line));
  const name = hint?.[0] || spec.name || line || 'Ingredient';
  const candidates = hint ? hint.slice(1).filter(code => foodsByCode.has(code)) : suggest ? ingredientSuggestions(name) : [];
  const code = hint && candidates.length === 1 ? candidates[0] : null;
  const amount = spec.counted && valid(spec.qty) ? spec.qty : '';
  const optional = /\boptional\b/i.test(line);
  return {name, line, code, candidates, amount, unit:spec.unit || (line ? 'count' : 'g'), optional, omitted:optional};
}

export function newRecipe(recipe, title, { suggest = true } = {}) {
  const hints = suggestions[recipe?.slug];
  const yieldText = String(recipe?.yieldText ?? '');
  const qty = parseItem(expandFractions(yieldText));
  // A volume range or multiple units requires the visitor to enter the batch size.
  const parsedYield = qty.counted && valid(qty.qty) && !/^\s*\d+\s*[-–]/.test(yieldText) ? qty.qty : '';
  const unitLabel = yieldText.match(/^\s*[\d\s.¼½¾⅓⅔/]+([a-z]+)/i)?.[1]?.toLowerCase();
  return {
    title:recipe?.title || title || 'My recipe',
    source:recipe ? foodHero + '/recipes/' + recipe.slug : '',
    sourceHash:recipe?.sourceHash || '',
    yieldText,
    yield:recipe ? parsedYield : 1,
    servings:1,
    servingUnit:unitLabel === 'cups' || unitLabel === 'cup' ? 'cups' : 'servings',
    ingredients:recipe?.ingredients.map((line, i) => newIngredient(line, hints?.[i], suggest)) ?? [newIngredient()],
  };
}

export function getUnits(code) {
  const source = portions.get(code) ?? [];
  return [
    ['g', 'grams', 1, 'weighed grams'],
    ['kg', 'kilograms', 1000, 'unit conversion'],
    ['oz', 'oz (weight)', 28.349523125, 'unit conversion'],
    ...source.filter(([label]) => !/\byields?\b|^juice of/i.test(label)).map(([label, grams]) =>
      ['usda:' + label, label.replace(/^1 /, ''), grams, 'USDA ' + label]),
  ];
}

function unitFor(row, units) {
  const direct = units.find(([key]) => key === row.unit);
  if (direct) return direct;
  const measures = units.filter(([key]) => key.startsWith('usda:'));
  if (row.unit === 'count')
    return measures.find(([key]) => /(?:egg|banana|apple|medium|clove|slice|whole|fruit)\b/i.test(key.split(',')[0]) && !/cup|container|ounce|oz/i.test(key));
  const unit = measures.find(([key]) => key === 'usda:1 ' + row.unit)
    || measures.find(([key]) => key.startsWith('usda:1 ' + row.unit + ','));
  if (unit) return unit;
  if (row.unit === 'cup' && /^orange juice/i.test(foodsByCode.get(row.code)?.name)) {
    const flOz = measures.find(([key]) => key === 'usda:1 fl oz');
    if (flOz) return ['cup', 'cup', 8 * flOz[2], '8 US fl oz per cup × USDA ' + flOz[2] + ' g per fl oz'];
  }
  const cup = measures.find(([key]) => key === 'usda:1 cup');
  if (cup && ['tablespoon','teaspoon'].includes(row.unit)) {
    const divisor = row.unit === 'tablespoon' ? 16 : 48;
    return [row.unit, row.unit, cup[2] / divisor, 'USDA ' + cup[2] + ' g per cup ÷ ' + divisor];
  }
  const tsp = measures.find(([key]) => key === 'usda:1 teaspoon');
  if (tsp && row.unit === 'tablespoon') return ['tablespoon', 'tablespoon', tsp[2] * 3, '3 teaspoons × USDA ' + tsp[2] + ' g per teaspoon'];
}
export function ingredientAmount(row) {
  const units = getUnits(row.code ?? row.referenceCode);
  const unit = row.fdcId && row.unit==="label-serving" && valid(row.labelGrams) ? ["label-serving","label serving",row.labelGrams,"USDA branded food label"] : unitFor(row, units);
  if (unit && !units.some(([key]) => key === unit[0])) units.push(unit);
  const amount = Number(row.amount);
  const grams = unit && valid(amount) && valid(amount * unit[2]) ? amount * unit[2] : null;
  return {units, unit, grams};
}

export function calculateRecipe(recipe, description = recipe.title) {
  const ingredients = recipe.ingredients.filter(row => !row.omitted);
  const matched = ingredients.flatMap(row => {
    const {grams} = ingredientAmount(row);
    return Number.isFinite(foodsByCode.get(row.code ?? row.referenceCode)?.raw) && grams !== null ? [{row, grams}] : [];
  });
  const open = ingredients.length - matched.length;
  const draft = {version, mode:'recipe', title:recipe.title, description, source:recipe.source,
    recipe:structuredClone(recipe), yield:Number(recipe.yield), servings:Number(recipe.servings), complete:open === 0,
    rows:matched.map(({row, grams}) => ({code:row.code ?? row.referenceCode, low:grams, high:grams, label:row.name}))};
  const result = valid(draft.yield) && valid(draft.servings)
    ? estimate({...draft, complete:true}) : {need:'Enter the batch yield and the amount you ate.'};
  const index = exactRecipeIndex(result);
  const partsByRow = new Map(matched.map(({row}, i) => [row, result.parts?.[i]]));
  return {draft, index, open, result, partsByRow, ready:!!index && open === 0};
}

export function recipeInflammation(recipe, portion) {
  const batch = !(Number(recipe.yield) > 0);
  const current = calculateRecipe(batch ? { ...recipe, yield: 1, servings: 1 } : { ...recipe, servings: portion });
  return { ...current, batch, ready: current.ready && !recipe.sourceGap };
}
