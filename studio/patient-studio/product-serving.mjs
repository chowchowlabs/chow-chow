// Serving label for the US original Diet Coke can matched by FoodData Central ID.
// The FNDDS reference describes the food category and only supplies an estimated index.
const dietCoke = {
  label: "Coca-Cola · Diet Coke, 12 fl oz can",
  url: "https://www.coca-cola.com/us/en/brands/diet-coke/products/original",
  flOz: 12,
  nutrients: {1008:0,1003:0,1004:0,1005:0,1093:40,2000:0,1057:46},
  compositionCode: 92410320,
};

export function productServing(reference) {
  return ["usda","fdc"].includes(reference?.kind) && String(reference.id)==="346428" ? dietCoke : null;
}

export function servingsEaten(amount, label) {
  const reported=String(amount || "").trim().replace(/^(one|a)\s+/i,"1 ");
  const match=/^(\d+(?:\.\d+)?|\.\d+|\d+\/\d+)\s*(fl\.?\s*oz\.?|fluid ounces?|cans?|servings?|ml|l)$/i.exec(reported);
  if (!match) return null;
  const [num,den="1"]=match[1].split("/");
  const quantity=Number(num)/Number(den);
  if (!Number.isFinite(quantity)) return null;
  const unit=match[2].toLowerCase();
  if (unit.startsWith("can") || unit.startsWith("serving")) return quantity;
  if (unit==="ml" || unit==="l") return quantity*(unit==="l"?1000:1)/(29.5735295625*label.flOz);
  return quantity/label.flOz;
}
