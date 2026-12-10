import { portions } from "../../web/inflammation/portions.mjs";
import { method as fiiSource } from "../../web/inflammation/recipe-model.mjs";
import { nutrientComponent, nutrientPer100g } from "../../web/inflammation/recipe-nutrients.mjs";

export const recipeMethods = [
  {
    id: "fii",
    label: "FII",
    name: "Food Inflammation Index",
    source: fiiSource,
    context:
      "Each bar is an ingredient’s signed contribution to the raw points in your portion.",
  },
  {
    id: "dis",
    label: "DIS",
    name: "Dietary Inflammation Score",
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6887697/",
    kind: "food",
    context:
      "Ingredients are mapped to the study’s food groups. The full score uses usual intake across these groups and standardizes it against a reference population.",
  },
  {
    id: "edip",
    label: "EDIP",
    name: "Empirical Dietary Inflammatory Pattern",
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4958288/",
    kind: "food",
    context:
      "Ingredients are mapped to the study’s weighted food groups. The full score uses usual servings across the diet.",
  },
  {
    id: "dii",
    label: "DII",
    name: "Dietary Inflammatory Index",
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3925198/",
    kind: "nutrient",
    context:
      "These amounts can feed into a day’s DII. The score uses total daily intake and compares each parameter to global reference values.",
  },
  {
    id: "edii",
    label: "E-DII",
    name: "Energy-adjusted Dietary Inflammatory Index",
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8062774/",
    kind: "nutrient",
    context:
      "This is the nutrient density of the matched ingredients. The full E-DII uses the nutrients and calories for the entire day.",
  },
  {
    id: "aidi",
    label: "AIDI-20",
    name: "Anti-Inflammatory Diet Index",
    source: "https://pubmed.ncbi.nlm.nih.gov/28877589/",
    kind: "food",
    context:
      "Ingredients are mapped to the questionnaire’s food groups. Its points depend on how often you usually eat foods in each group.",
  },
  {
    id: "medas",
    label: "MEDAS",
    name: "Mediterranean Diet Adherence Screener",
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3419206/",
    kind: "food",
    context:
      "Ingredients are mapped to questions about typical intake. The full screener needs answers about your usual eating habits.",
  },
  {
    id: "nova",
    label: "NOVA",
    name: "NOVA food-processing classification",
    source: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10260459/",
    kind: "processing",
    context:
      "Bars show calories in your portion. A packaged food may need its ingredient list before a group can be assigned.",
  },
  {
    id: "siga",
    label: "Siga",
    name: "Siga food-processing classification",
    source: "https://doi.org/10.1039/C9FO02271F",
    kind: "processing",
    context:
      "Bars show calories in your portion. Packaged foods can require details on processing, additives, and added salt, sugar, or fat.",
  },
  {
    id: "unc",
    label: "UNC",
    name: "UNC food-processing classification",
    source: "https://pubmed.ncbi.nlm.nih.gov/25948666/",
    kind: "processing",
    context:
      "Bars show calories in your portion. Packaged foods can require details about ingredients and how they were made.",
  },
];

// Exact overlaps with published DII parameters. Omit approximate proxies such as alpha-carotene for beta-carotene.
export const diiNutrientIds = [
  1079, 1008, 1003, 1004, 1005, 1018, 1057, 1089, 1090, 1095, 1103, 1109, 1114,
  1162, 1165, 1166, 1167, 1175, 1178, 1253, 1258, 1292, 1293,
];
export const energyId = 1008;

const rawVegetableGroups = {
  Carrots: "Deep yellow or orange vegetables and fruit",
  Onions: "Other vegetables",
  "Other vegetables and combinations": "Other vegetables",
  Tomatoes: "Tomatoes",
};

function foodGroup(id, { name, group }) {
  const berries = group === "Blueberries and other berries" &&
    /^(?:blue|black|rasp|straw)berries, (?:raw|frozen(?:, unsweetened)?)$/i.test(name);
  const legumes =
    group === "Beans, peas, legumes" &&
    /^(chickpeas|lentils|black beans|kidney beans|pinto beans|white beans|navy beans)(?:,|$)/i.test(
      name,
    ) &&
    !/\b(?:with|added fat|soup|seasoned)\b/i.test(
      name.replace("no added fat", ""),
    );
  const carrots = group === "Carrots" && name === "Carrots, raw";
  const wholeGrainBread =
    /^(bread, whole wheat|bread, 100% whole wheat)$/i.test(name);
  const oliveOil = name === "Olive oil";
  const vegetable = name.endsWith(", raw")
    ? rawVegetableGroups[group]
    : undefined;
  if (id === "dis") {
    if (legumes) return "Legumes";
    if (wholeGrainBread) return "Whole grains";
    return vegetable;
  }
  if (id === "edip") {
    if (carrots) return "Dark yellow vegetables";
    if (name === "Cucumber, raw") return "Other vegetables";
    if (name === "Tomato, raw") return "Tomatoes";
    if (name === "Spinach, raw" || name === "Lettuce, raw")
      return "Leafy green vegetables";
    return undefined;
  }
  if (id === "aidi") {
    if (legumes) return "Beans and lentils";
    if (wholeGrainBread) return "Whole-grain bread";
    if (oliveOil || name === "Canola oil") return "Olive or canola oil";
    if (
      vegetable || berries ||
      (["Apples", "Citrus fruits"].includes(group) && name.endsWith(", raw"))
    )
      return "Fruit and vegetables";
    return undefined;
  }
  if (legumes) return "Legumes";
  if (oliveOil) return "Olive oil";
  if (berries || (["Apples", "Citrus fruits"].includes(group) && name.endsWith(", raw"))) return "Fruit";
  return vegetable ? "Vegetables" : undefined;
}

function processingGroup(id, { name, group }) {
  const plain =
    name === "Water, tap" ||
    (name.endsWith(", raw") &&
      (Object.hasOwn(rawVegetableGroups, group) ||
        ["Other dark green vegetables", "Apples", "Citrus fruits", "Blueberries and other berries"].includes(
          group,
        ) ||
        name === "Parsley, raw"));
  const oil = /^(Olive oil|Canola oil|Sunflower oil|Corn oil)$/.test(name);
  if (plain)
    return {
      nova: "Group 1 · Unprocessed or minimally processed",
      siga: "A0 · Unprocessed",
      unc: "Unprocessed",
    }[id];
  if (oil)
    return {
      nova: "Group 2 · Processed culinary ingredient",
      siga: "A2 · Culinary ingredient",
      unc: "Basic processed",
    }[id];
  return undefined;
}

export function ingredientMethodMask(food) {
  if (!food) return 0;
  return recipeMethods.reduce((mask, method, index) => {
    const energy = nutrientPer100g(food, nutrientComponent(energyId));
    const available = method.kind === "food" ? foodGroup(method.id, food) :
      method.kind === "processing" ? Number.isFinite(energy) && processingGroup(method.id, food) :
      method.kind === "nutrient" ? (method.id !== "edii" || energy > 0) && diiNutrientIds.some(id => Number.isFinite(nutrientPer100g(food, nutrientComponent(id)))) :
      Number.isFinite(food.raw);
    return available ? mask | (1 << index) : mask;
  }, 0);
}

export function methodBreakdown(
  method,
  ingredients,
  current,
  nutrient,
  energy,
) {
  const rows = [];
  const unresolved = [];
  const energyByRow = new Map(
    energy.sources.map((row) => [row.index, row.amount]),
  );
  const nutrientByRow = nutrient?.measured || new Map(nutrient?.sources.map(row => [row.index, row.amount]));
  const density =
    method.id === "edii" && energy.total > 0 && !energy.missing ? 1000 / energy.total : null;
  for (const [index, row] of ingredients.entries()) {
    if (row.omitted) continue;
    const name = row.name || "New ingredient";
    const part = current.partsByRow.get(row);
    if (method.kind === "nutrient") {
      const value = nutrientByRow.get(index);
      if (value > 0 && (method.id === "dii" || density)) rows.push({name, value: value * (density ?? 1)});
      else if (value == null) unresolved.push({name, reason: "No measurement for this parameter."});
      continue;
    }
    if (!part) {
      unresolved.push({
        name,
          reason: "No usable reference match or weight.",
      });
      continue;
    }
    const { food, low: grams } = part;
    if (method.kind === "food") {
      const group = foodGroup(method.id, food);
      if (group) {
        const cupGrams =
          group === "Legumes" &&
          portions.get(food.code)?.find(([label]) => label === "1 cup")?.[1];
        rows.push({
          name,
          value: grams,
          group,
          cups: cupGrams ? grams / cupGrams : null,
          servings:
            method.id === "medas" && group === "Legumes" ? grams / 150 : null,
        });
      } else {
        unresolved.push({
          name,
          reason: "No food-group mapping for this USDA match.",
        });
      }
    } else if (method.kind === "processing") {
      const group = processingGroup(method.id, food);
      if (group) rows.push({ name, value: energyByRow.get(index) ?? 0, group });
      else
        unresolved.push({
          name,
          reason: "Check the product label and preparation.",
          kcal: energyByRow.get(index) ?? 0,
        });
    } else {
      rows.push({ name, value: part.range[0] });
    }
  }
  rows.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  return { rows, unresolved, density };
}
