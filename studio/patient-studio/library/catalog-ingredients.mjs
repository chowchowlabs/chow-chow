import { foodsByCode } from "../../web/inflammation/model.mjs";

// Exact ingredient descriptions only. A different preparation or multiple alternatives need review.
const reference = new Map([
  ["water", 94000100], ["cold water", 94000100],
  ["sugar", 91101010], ["granulated sugar", 91101010], ["white sugar", 91101010],
  ["brown sugar", 91102010], ["packed brown sugar", 91102010],
  ["olive oil", 82104000], ["honey", 91302010],
  ["old fashioned rolled oats", 57602100], ["uncooked old fashioned rolled oats", 57602100],
  ["rolled oats", 57602100],
  ["banana", 63107010], ["bananas", 63107010], ["sliced banana", 63107010],
  ["chopped apple", 63101000], ["fresh blueberries", 63203010], ["frozen blueberries", 63203600],
  ["fresh raspberries", 63219000], ["fresh blackberries", 63201010], ["fresh strawberries", 63223020],
  ["carrots", 73101010], ["chopped carrots", 73101010], ["sliced carrots", 73101010],
  ["chopped onion", 75117020], ["diced onion", 75117020],
  ["garlic", 75111500], ["minced garlic", 75111500],
  ["spinach", 72125100], ["fresh spinach", 72125100],
  ["chopped tomatoes", 74101000], ["diced fresh tomatoes", 74101000],
  ["apple", 63101000], ["apples", 63101000], ["avocado", 63105010],
  ["mango", 63129010], ["mangoes", 63129010], ["lemon juice", 61204000], ["fresh lemon juice", 61204010],
  ["lime juice", 61207000], ["fresh lime juice", 61207010], ["orange juice", 61210000],
  ["tomatoes", 74101000], ["tomato", 74101000], ["cucumber", 75111000],
  ["onion", 75117020], ["onions", 75117020], ["parsley", 75119000], ["fresh parsley", 75119000],
  ["egg", 31101010], ["eggs", 31101010], ["large egg", 31101010], ["large eggs", 31101010],
  ["whole milk", 11111000], ["canola oil", 82105500], ["butter", 81100500],
  ["unsalted almonds", 42101130], ["walnuts", 42116000], ["chopped walnuts", 42116000],
  ["blueberries", 63203010], ["raspberries", 63219000], ["blackberries", 63201010],
  ["strawberries", 63223020], ["sliced strawberries", 63223020],
  ["cilantro", 75109550], ["fresh cilantro", 75109550], ["fresh coriander leaves", 75109550],
  ["cauliflower", 75107000], ["cauliflower florets", 75107000], ["broccoli", 72201100], ["broccoli florets", 72201100],
  ["celery", 75109000], ["kale", 72119190], ["ghee", 81204000], ["clarified butter", 81204000],
  ["cooked chickpeas", 41302020], ["cooked garbanzo beans", 41302020], ["cooked lentils", 41305000],
  ["cooked white rice", 56205008], ["cooked brown rice", 56205018],
  ["fresh pineapple", 63141010], ["fresh mushrooms", 75115000], ["white mushrooms", 75115000],
  ["fresh lemons", 61113010], ["fresh limes", 61116010],
]);

export const supplementalFoodCodes = [91101010, 63219610, 75109000, 72119190, 41305000, 41302020, 72201100, 81204000];

const berryChoices = [
  [63203010, "Fresh blueberries"], [63219000, "Fresh raspberries"],
  [63201010, "Fresh blackberries"], [63223020, "Fresh sliced strawberries"],
  [63203600, "Frozen blueberries"], [63219610, "Frozen unsweetened raspberries"],
  [63201600, "Frozen blackberries"], [63223610, "Frozen strawberries"],
];

export function catalogIngredients(document, parsed) {
  return parsed.ingredients.map(row => {
    if (row.code) return row;
    if (document.source === "Food Hero" && row.name === "cornstarch" &&
      ["cup", "tablespoon", "teaspoon", "g"].includes(row.unit) && row.amount > 0) {
      // FoodData Central SR Legacy 169698: 128 g per cup.
      const conversion = {cup: 128, tablespoon: 8, teaspoon: 128 / 48, g: 1};
      return {...row, fdcId: 169698, amount: row.amount * conversion[row.unit], unit: "g"};
    }
    if (document.slug === "any-berry-sauce" && row.amount === 4 && row.unit === "cup" &&
        /^berries, fresh or frozen \(blackberries, raspberries, blueberries, sliced strawberries or (?:a )?mixture\)$/i.test(row.name)) {
      const choices = berryChoices.filter(([id]) => foodsByCode.has(id));
      return { ...row, code: choices[0][0], name: choices[0][1], choices, match: "berry option" };
    }
    return exactCatalogIngredient(row);
  });
}

const referenceNames = new Map();
export function refreshCatalogIngredientNames() {
  referenceNames.clear();
  for (const food of foodsByCode.values()) {
    if (!Number.isFinite(food.raw) || !/^[a-z ',/-]+$/i.test(food.name) || /\b(?:NS|NFS)\b/.test(food.name)) continue;
    const name = food.name.toLowerCase();
    referenceNames.set(name, referenceNames.has(name) ? null : food.code);
    if (name.endsWith(", raw")) referenceNames.set("raw " + name.slice(0, -5), food.code);
  }
}
refreshCatalogIngredientNames();

export function exactCatalogIngredient(row) {
  const name = row.name.toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim();
  const cut = name.replace(/\s*,\s*(?:(?:finely |coarsely )?(?:chopped|diced|minced|sliced|peeled|halved))\.?$/, "")
    .replace(/^(?:finely |coarsely )?(?:chopped|diced|minced|sliced|peeled) /, "");
  const code = reference.get(name) ?? reference.get(cut) ?? referenceNames.get(name);
  return code && foodsByCode.has(code) ? { ...row, code, match: "reference estimate" } : row;
}

// Detect recognizable ingredients named in a web recipe's title and missing from its extracted list.
const titleFoods = [
  /\bmushrooms?\b/i, /\blentils?\b/i, /\bcoconuts?\b/i, /\b(?:chickpeas?|garbanzos?|chana)\b/i,
  /\b(?:tofu|bean curd)\b/i, /\b(?:avocados?|guacamole)\b/i, /\bturkey\b/i, /\bgreen peas\b/i, /\bcucumbers?\b/i, /\bcauliflower\b/i,
  /\balmonds?\b/i, /\bwalnuts?\b/i, /\bpecans?\b/i, /\bpistachios?\b/i, /\bcashews?\b/i,
  /\b(?:blueberries|blueberry)\b/i, /\b(?:strawberries|strawberry)\b/i, /\b(?:blackberries|blackberry)\b/i,
  /\b(?:raspberries|raspberry)\b/i, /\b(?:sesame|tahini)\b/i, /\b(?:spinach|silverbeet|chard)\b/i,
  /\b(?:flax|alsi|linseed)\b/i, /\bchia\b/i,
];

export function catalogSourceGap(source, title, ingredients) {
  if (source !== "web") return false;
  const list = ingredients.join(" ");
  return titleFoods.some(group => group.test(title) && !group.test(list));
}
