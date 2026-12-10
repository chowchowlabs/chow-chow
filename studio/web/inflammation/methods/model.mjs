export const dietMethods = [
  {id: 'dis', name: 'DIS', full: 'Dietary Inflammation Score', color: '#36794f', reference: 'Higher published scores indicate a more pro-inflammatory dietary pattern.', detail: 'Weights 18 food and beverage groups and a supplement component against four inflammation biomarkers.', source: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6887697/'},
  {id: 'edip', name: 'EDIP', full: 'Empirical Dietary Inflammatory Pattern', color: '#7756a6', reference: 'Higher published scores indicate a more pro-inflammatory dietary pattern.', detail: 'Weights servings from 18 food groups using observed links with CRP, IL-6 and TNF-α receptor 2.', source: 'https://pubmed.ncbi.nlm.nih.gov/27358416/'},
  {id: 'dii', name: 'DII', full: 'Dietary Inflammatory Index', color: '#a8592d', reference: 'Higher published scores indicate a more pro-inflammatory dietary pattern.', detail: 'Uses literature-derived weights and a global intake reference for up to 45 dietary parameters.', source: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3925198/'},
  {id: 'edii', name: 'E-DII', full: 'Energy-adjusted DII', color: '#426fa1', reference: 'Higher published scores indicate a more pro-inflammatory dietary pattern.', detail: 'Measures dietary parameter intakes per 1,000 kcal using an energy-adjusted reference.', source: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8062774/'},
  {id: 'aidi', name: 'AIDI-20', full: 'Anti-Inflammatory Diet Index', color: '#9a4e77', reverse: true, reference: 'Higher published scores indicate a more anti-inflammatory dietary pattern. The comparison reverses its percentile.', detail: 'Uses intake thresholds for 20 food groups, developed against high-sensitivity CRP in a Swedish cohort.', source: 'https://pubmed.ncbi.nlm.nih.gov/28877589/'},
  {id: 'medas', name: 'MEDAS', full: 'Mediterranean Diet Adherence Screener', color: '#607527', reverse: true, reference: 'Higher published scores indicate greater adherence. The comparison reverses its percentile.', detail: 'Uses 14 questions to measure adherence to the Mediterranean dietary pattern used in PREDIMED.', source: 'https://pubmed.ncbi.nlm.nih.gov/21854893/'},
];

export const processingMethods = [
  {id: 'nova', name: 'NOVA', full: 'Group 4 calorie share', color: '#a36329', detail: 'Classifies food into four groups by the nature, extent and purpose of processing.', source: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10260459/'},
  {id: 'siga', name: 'Siga', full: 'Ultra-processed calorie share', color: '#8a5f9e', detail: 'Uses food structure, added salt, sugar and fat, and markers of ultra-processing.', source: 'https://doi.org/10.1039/C9FO02271F'},
  {id: 'unc', name: 'UNC', full: 'Highly processed calorie share', color: '#4f774f', detail: 'Classifies the degree of industrial processing and the level of convenience separately.', source: 'https://pubmed.ncbi.nlm.nih.gov/25948666/'},
];

export const inputs = [
  ...dietMethods,
  {id: 'novaRank', name: 'NOVA', full: 'Group 4 share percentile', color: '#a36329'},
];

export const ensembleMethod = {id: 'ensemble', name: 'Ensemble', color: '#223c31'};
export const comparisonMethods = [ensembleMethod, ...inputs, ...processingMethods];

export function comparisonOptions() {
  const option = ({id, name}) => `<option value="${id}">${id === 'novaRank' ? 'NOVA percentile' : name}</option>`;
  return option(ensembleMethod)
    + `<optgroup label="Reference percentiles">${inputs.map(option).join('')}</optgroup>
      <optgroup label="Calorie share">${processingMethods.map(option).join('')}</optgroup>`;
}

export const presets = [
  {id: 'baseline', label: 'DIS only', weights: {dis: 1}},
  {id: 'processing', label: 'DIS + NOVA', weights: {dis: 1, novaRank: 1}},
  {id: 'nutrients', label: 'DIS + NOVA + E-DII', weights: {dis: 1, novaRank: 1, edii: 1}},
  {id: 'cdi', label: 'DII + EDIP', weights: {dii: 1, edip: 1}},
];

const nutrientGroups = [
  ['Energy and macronutrients', 'Energy, protein, carbohydrates, fibre and fatty acids'],
  ['Vitamins and minerals', 'Examples include vitamins C and E, magnesium and iron'],
  ['Other dietary compounds', 'Flavonoids, tea, spices and other bioactive compounds'],
];

export const dietaryInputGroups = {
  dis: [
    ['Plant foods', 'Examples include fruit, vegetables, legumes and nuts'],
    ['Protein foods and dairy', 'Examples include fish, poultry, processed meat and dairy'],
    ['Other foods and supplements', 'Examples include added sugars, coffee or tea, and a vitamin and mineral supplement score'],
  ],
  edip: [
    ['Food groups', 'Examples include leafy vegetables, refined grains, processed meats and other fish'],
    ['Beverage groups', 'Examples include coffee, tea, fruit juice and sweetened drinks'],
  ],
  dii: nutrientGroups,
  edii: nutrientGroups,
  aidi: [
    ['Foods scored at higher intakes', 'Examples include fruit and vegetables, whole-grain bread, and nuts'],
    ['Foods scored at lower intakes', 'Examples include processed red meat and soft drinks'],
  ],
  medas: [
    ['Foods and drinks', 'Examples include vegetables, fruit, legumes, fish and nuts'],
    ['Cooking and meal habits', 'Examples include using olive oil as the main cooking fat and eating sofrito'],
  ],
};

// Invented weekly values for demonstrating the controls. Ranks and calorie shares are distinct inputs.
export const demoWeeks = [
  {dis: 69, edip: 63, dii: 65, edii: 61, aidi: 35, medas: 30, novaRank: 76, nova: 46, siga: 51, unc: 58},
  {dis: 63, edip: 61, dii: 60, edii: 56, aidi: 40, medas: 34, novaRank: 69, nova: 42, siga: 47, unc: 54},
  {dis: 65, edip: 56, dii: 61, edii: 64, aidi: 39, medas: 45, novaRank: 77, nova: 47, siga: 54, unc: 60},
  {dis: 50, edip: 52, dii: 55, edii: 47, aidi: 50, medas: 57, novaRank: 61, nova: 38, siga: 43, unc: 51},
  {dis: 49, edip: 41, dii: 51, edii: 46, aidi: 62, medas: 60, novaRank: 49, nova: 31, siga: 37, unc: 44},
  {dis: 42, edip: 46, dii: 49, edii: 39, aidi: 64, medas: 69, novaRank: 58, nova: 36, siga: 43, unc: 50},
];

export function validPercent(value) {
  return Number.isFinite(value) && value >= 0 && value <= 100;
}

export function alignedRank(week, method) {
  const value = week[method.id];
  if (!validPercent(value)) return null;
  return method.reverse ? 100 - value : value;
}

export function ensemble(week, weights) {
  const active = inputs.filter(({id}) => Number.isFinite(weights[id]) && weights[id] > 0);
  const total = active.reduce((sum, {id}) => sum + weights[id], 0);
  const components = active.map(method => {
    const rank = alignedRank(week, method);
    const share = weights[method.id] / total;
    return {...method, rank, share, points: rank === null ? null : rank * share};
  });
  const missing = components.filter(({rank}) => rank === null);
  const score = components.length && !missing.length
    ? components.reduce((sum, {points}) => sum + points, 0)
    : null;
  return {score, components, missing};
}
