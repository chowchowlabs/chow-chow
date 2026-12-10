export const families = [
  [
    "Cooked grains",
    "Use the same cooked weight as the base of the dish.",
    [
      [56205008, "White rice", "white rice|rice"],
      [56205018, "Brown rice", "brown rice"],
      [56204005, "Quinoa", "quinoa"],
      [56200400, "Pearled barley", "barley|pearled barley"],
      [56200500, "Buckwheat groats", "buckwheat|buckwheat groats"],
      [56207110, "Bulgur", "bulgur"],
      [56202000, "Millet", "millet"],
      [56207160, "Couscous", "couscous"],
    ],
  ],
  [
    "Cooked legumes",
    "Drain the legumes first. Use the same weight for a similar-sized portion.",
    [
      [41302080, "Chickpeas", "chickpeas|garbanzo beans|garbanzos"],
      [41305020, "Lentils", "lentils|dal"],
      [41102080, "Black beans", "black beans"],
      [41101180, "White beans", "white beans"],
      [41104080, "Pinto beans", "pinto beans"],
      [41106080, "Kidney beans", "kidney beans"],
    ],
  ],
  [
    "Cooked proteins",
    "Use pre-cooked portions as the protein in a bowl or salad.",
    [
      [24122131, "Roasted chicken breast", "chicken breast|chicken"],
      [26137123, "Baked salmon", "salmon"],
      [26109123, "Baked cod", "cod"],
      [41420010, "Plain tofu", "tofu|bean curd|soybean curd"],
    ],
  ],
  [
    "Milk",
    "Use for a drink, smoothie or oatmeal. Flavor and texture can change.",
    [
      [11111000, "Whole milk", "whole milk|milk"],
      [11112210, "1% milk", "1% milk|low fat milk|1 milk"],
      [11320000, "Soy milk", "soy milk|soymilk"],
      [11350020, "Unsweetened almond milk", "almond milk"],
    ],
  ],
  [
    "Plain yogurt and sour cream",
    "Suitable as a cold topping, dip or dressing.",
    [
      [12310100, "Sour cream", "sour cream"],
      [11411200, "Plain low-fat yogurt", "plain yogurt|yogurt|low fat yogurt"],
      [11411400, "Whole-milk Greek yogurt", "whole milk greek yogurt"],
      [11411410, "Low-fat Greek yogurt", "greek yogurt"],
    ],
  ],
  [
    "Cooking fats",
    "For a skillet or dressing. Baking substitutions can need a different ratio.",
    [
      [81101000, "Butter", "butter"],
      [82104000, "Olive oil", "olive oil"],
      [82105500, "Canola oil", "canola oil"],
      [81102010, "Stick margarine", "margarine"],
    ],
  ],
  [
    "Fruit",
    "Use as a topping or blend into smoothies. Sweetness and texture will differ.",
    [
      [63107010, "Banana", "banana"],
      [63101000, "Apple", "apple"],
      [63203010, "Fresh blueberries", "fresh blueberries|blueberries"],
      [63203600, "Frozen blueberries", "frozen blueberries"],
      [63219000, "Fresh raspberries", "raspberries"],
      [63223020, "Fresh strawberries", "strawberries"],
      [63223610, "Frozen strawberries", "frozen strawberries"],
    ],
  ],
  [
    "Citrus juice",
    "Use freshly squeezed juice in the dressing and adjust to taste.",
    [
      [61204010, "Lemon juice", "lemon juice|lemon"],
      [61207010, "Lime juice", "lime juice|lime"],
    ],
  ],
  [
    "Pasta",
    "Use the same cooked weight in the finished dish.",
    [
      [56130000, "Plain pasta", "pasta|plain pasta"],
      [56132990, "Whole-grain pasta", "whole grain pasta|whole wheat pasta"],
    ],
  ],
  [
    "Nuts",
    "Chop to a similar size for a topping or mix-in.",
    [
      [42101000, "Almonds", "almonds"],
      [42116000, "Walnuts", "walnuts"],
    ],
  ],
];

const words=s=>" "+String(s).toLowerCase().replace(/[^a-z0-9]+/g," ").trim()+" ";
function matchLength(text, entry) {
  const input=words(text);
  return Math.max(0,...entry[2].split("|").filter(alias=>input.includes(words(alias))||input.includes(words(alias.replace(/s$/,"")))).map(alias=>alias.length));
}
const namedIngredient=(text,entry)=>matchLength(text,entry)>0;
function strongest(text,entries){
  return entries.map(entry=>({entry,n:matchLength(text,entry)})).filter(x=>x.n>0).sort((a,b)=>b.n-a.n)[0]?.entry;
}
export function culinarySwap(question, ingredients, preferences="") {
  const requested=question.match(/(?:swap|replace|substitute)\s+(.+?)\s+(?:with|for)\s+(.+?)[?.!]?$/i);
  const inverse=question.match(/(?:use|try)\s+(.+?)\s+instead of\s+(.+?)[?.!]?$/i);
  const sourceText=requested?.[1] || inverse?.[2] || question;
  const targetText=requested?.[2] || inverse?.[1];
  for(const [family,method,entries] of families){
    const present=new Set(ingredients.map(line=>strongest(line,entries)).filter(Boolean));
    const source=strongest(sourceText,[...present]);
    const target=targetText ? strongest(targetText,entries) : null;
    if(!source)continue;
    const alternatives=entries.filter(e=>e!==source && (!targetText||target===e))
      .filter(e=>!(/vegetarian|meatless|vegan/i.test(preferences)&&/chicken|salmon|cod|turkey|beef|pork/i.test(e[1])))
      .filter(e=>!(/vegan/i.test(preferences)&&/yogurt|butter|cream|^whole milk|^1% milk/i.test(e[1])))
      .filter(e=>!preferences.split(/[.!?;\n]/).some(sentence=>/\b(?:avoid|dislike|exclude|never eat)\b/i.test(sentence)&&namedIngredient(sentence,e)));
    const substitute=alternatives[0];
    if(substitute)return {from:source[1],to:substitute[1],family,method};
  }
  return null;
}
