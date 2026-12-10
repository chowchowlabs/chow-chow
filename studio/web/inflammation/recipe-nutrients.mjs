import {factors} from './catalog.mjs';
import {potassiumByCode} from './potassium-data.mjs';
import {mountNutrientGraph} from './nutrient-graph.mjs';

export const potassiumId = 1092;
const shortNames = {1004:'Total fat', 1005:'Carbohydrate', 1079:'Fiber', 1089:'Iron', 1090:'Magnesium',
  1095:'Zinc', 1103:'Selenium', 1162:'Vitamin C', 1258:'Saturated fat'};
const components = new Map(factors.map(([id, name, unit, weight], index) =>
  [id, {id, name:shortNames[id] ?? name, unit, index, weight}]));
components.set(potassiumId, {id:potassiumId, name:'Potassium', unit:'mg'});
const featured = [potassiumId, 1090, 1079, 1258];
const alphabetic = [...components.values()].sort((a, b) => a.name.localeCompare(b.name));

export const nutrientComponent = id => components.get(id);
export function nutrientPer100g(food, component) {
  return component.id === potassiumId ? potassiumByCode.get(food.code) : food.amounts[component.index];
}

export function nutrientBreakdown(ingredients, partsByRow, id, additional = new Map()) {
  const component = components.get(id);
  let missing = 0;
  const rows = ingredients.flatMap((ingredient, index) => {
    if (ingredient.omitted) return [];
    const part = partsByRow.get(ingredient);
    const unresolved = additional.get(ingredient);
    const amountPer100g = part ? nutrientPer100g(part.food, component) : unresolved?.nutrients.get(id);
    if (!Number.isFinite(amountPer100g)) {
      missing++;
      return [];
    }
    const fraction = (part?.low ?? unresolved.grams) / 100;
    const points = !part || component.index === undefined || part.food.published ? null : part.food.terms[component.index] * fraction;
    return [{index, name:ingredient.name, amount:amountPer100g * fraction, points, published:!!part?.food.published}];
  });
  const total = rows.length ? rows.reduce((sum, row) => sum + row.amount, 0) : null;
  return {component, total, missing, measured: new Map(rows.map(row=>[row.index,row.amount])), sources:rows.filter(row => row.amount > 0).sort((a, b) => b.amount - a.amount)};
}

function effect(component) {
  if (component.weight === undefined) return {tone:'neutral', label:'Nutrition only'};
  if (component.weight < 0) return {tone:'lower', label:'− Lowers raw points'};
  if (component.weight > 0) return {tone:'higher', label:'+ Raises raw points'};
  return {tone:'neutral', label:'Zero model weight'};
}

export function mountNutrientDeck(element, {escape, format, signed, jumpToIngredient}) {
  let id = potassiumId;
  let ingredients = [], partsByRow = new Map(), title = '';
  element.innerHTML = `
    <header class="nutrient-deck-head"><h2 id="recipe-nutrients-heading">Nutrients in your portion</h2>
      <label>All components<select data-component>${alphabetic.map(component => `<option value="${component.id}">${escape(component.name)}</option>`).join('')}</select></label>
    </header>
    <div class="nutrient-cards" role="group" aria-label="Featured nutrients">
    ${featured.map(key => {
      const component = components.get(key);
      const {tone, label} = effect(component);
      return `<button type="button" data-nutrient="${key}" aria-pressed="false" aria-controls="nutrient-trace">
        <span>${escape(component.name)}</span><strong data-total></strong><small data-tone="${tone}">${label}</small>
      </button>`;
    }).join('')}</div>
    <button class="pill nutrient-graph-open" type="button" aria-haspopup="dialog" aria-controls="nutrient-map" data-open-graph>Open graph</button>
    <div class="nutrient-trace" id="nutrient-trace" aria-live="polite"></div>
    <dialog class="nutrient-map" id="nutrient-map" aria-labelledby="nutrient-map-heading"></dialog>`;
  const chooser = element.querySelector('[data-component]');
  const cards = [...element.querySelectorAll('[data-nutrient]')];
  const trace = element.querySelector('.nutrient-trace');
  const amountText = (amount, unit) => amount === null ? '—' : `${amount > 0 && amount < 0.001 ? '<0.001' : format(amount, 3)} ${unit}`;

  const graph = mountNutrientGraph(element.querySelector('.nutrient-map'), {
    components:alphabetic, featured, escape, format, amountText, signed,
    getData(ids) {
      const nutrients = ids.map(key => nutrientBreakdown(ingredients, partsByRow, key));
      const sources = ingredients.flatMap((row, index) => {
        const part = partsByRow.get(row);
        return part ? [{index, name:row.name, grams:part.low}] : [];
      }).sort((a, b) => b.grams - a.grams);
      return {title, ingredients:sources, nutrients, missing:Math.max(...nutrients.map(nutrient => nutrient.missing))};
    },
    jumpToIngredient(index, nutrient) {
      id = nutrient;
      render();
      jumpToIngredient(index, nutrient);
    },
  });

  function render() {
    chooser.value = String(id);
    for (const card of cards) {
      const key = Number(card.dataset.nutrient);
      const {total, component} = nutrientBreakdown(ingredients, partsByRow, key);
      card.querySelector('[data-total]').textContent = amountText(total, component.unit);
      card.setAttribute('aria-pressed', String(key === id));
    }
    const {component, total, sources, missing} = nutrientBreakdown(ingredients, partsByRow, id);
    const {tone, label} = effect(component);
    const hasNutrientTerm = component.index !== undefined;
    const breakdownTitle = `${escape(component.name)} by ingredient`;
    const sourceCount = `${sources.length} ${sources.length === 1 ? 'ingredient' : 'ingredients'}`;
    const missingText = missing ? `<p class="nutrient-trace-note">${total === null ? 'Match an ingredient and enter a valid portion to see sources.' : `Partial total · ${missing} ${missing === 1 ? 'ingredient is' : 'ingredients are'} missing a match, amount or nutrient value.`}</p>` : '';
    const rows = sources.map(row => {
      const share = row.amount / total * 100;
      const rowTone = row.points ? tone : 'neutral';
      const direction = row.points === null
        ? (hasNutrientTerm && row.published ? 'Published food score' : '')
        : `${signed(row.points)} raw pts`;
      return `<li><button type="button" data-nutrient-source="${row.index}" title="${escape(row.name)}" aria-label="View ${escape(component.name)} in ${escape(row.name)}, ${escape(amountText(row.amount, component.unit))}, ${format(share, 1)} percent${direction ? ', ' + direction : ''}">
        <span class="nutrient-source-name">${escape(row.name)}</span><strong>${escape(amountText(row.amount, component.unit))}</strong>
        <span class="nutrient-source-bar" data-tone="${rowTone}" aria-hidden="true"><i style="width:${share}%"></i></span>
        <span class="nutrient-source-share">${format(share, 1)}%</span>
        ${direction ? `<small class="nutrient-source-points" data-tone="${rowTone}">${direction}</small>` : ''}
      </button></li>`;
    }).join('');
    trace.innerHTML = `<div class="nutrient-trace-head"><h3>${breakdownTitle}</h3>
      ${total === null ? '' : `<span>${escape(amountText(total, component.unit))} · ${sourceCount}</span>`}</div>
      ${missingText}
      ${rows ? `<ol class="nutrient-source-list">${rows}</ol>` : total === 0 ? '<p class="nutrient-trace-note">The matched ingredients contain 0.</p>' : ''}
      ${rows ? `<p class="nutrient-trace-note">${hasNutrientTerm ? `<span data-tone="${tone}">${label}.</span> ` : ''}Choose an ingredient to see its USDA data.</p>` : ''}
      ${hasNutrientTerm && sources.some(row => row.published) ? '<p class="nutrient-trace-note">Published food scores are applied as a single coefficient.</p>' : ''}`;
  }

  element.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.nutrient) {
      id = Number(button.dataset.nutrient);
      render();
    } else if (button.hasAttribute('data-open-graph')) {
      graph.open(button, id);
    } else if (button.dataset.nutrientSource !== undefined) {
      jumpToIngredient(Number(button.dataset.nutrientSource), id);
    }
  });
  chooser.addEventListener('change', () => {
    id = Number(chooser.value);
    render();
  });
  return {
    update(recipe, current) {
      title = recipe.title;
      ingredients = recipe.ingredients;
      partsByRow = current.partsByRow;
      render();
    },
    focus(ingredientIndex) {
      const target = trace.querySelector(`[data-nutrient-source="${ingredientIndex}"]`)
        ?? cards.find(card => Number(card.dataset.nutrient) === id)
        ?? chooser;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center'});
    },
  };
}
