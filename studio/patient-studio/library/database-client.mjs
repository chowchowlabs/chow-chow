import {applyFoodReference} from '../../web/inflammation/model.mjs';
import {portions} from '../../web/inflammation/portions.mjs';
import {potassiumByCode} from '../../web/inflammation/potassium-data.mjs';
import {recipeMethods} from './recipe-method-model.mjs';
import { refreshCatalogIngredientNames } from './catalog-ingredients.mjs';
import { ingredientAmount } from "../../web/inflammation/recipe-model.mjs";

export async function catalogRequest(path, body) {
  const res = await fetch(
    "/api/library/" + path,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!res.ok) throw Error("The food database could not be reached.");
  return res.json();
}
export function calculateServing(recipe, portion) {
  const ingredients = recipe.ingredients
    .filter((i) => !i.omitted)
    .map((i) => ({
      kind: i.catalogId ? "catalog" : i.fdcId ? "fdc" : i.code || i.referenceCode ? "ref" : "unknown",
      id: i.catalogId || i.fdcId || i.code || i.referenceCode || null,
      grams: ingredientAmount(i).grams,
    }));
  return catalogRequest("serving", {
    ingredients,
    portion,
    yield: recipe.yield,
  });
}

let referenceRequest;
export function loadChartReference(){
 if(!referenceRequest)referenceRequest=catalogRequest('reference').then(data=>{
   applyFoodReference(data);
   refreshCatalogIngredientNames();
   portions.clear();for(const [code,units] of data.portions)portions.set(code,units);
   for(const row of data.supplemental || []) portions.set(row.code, row.portions);
   for(const row of data.foods)if(row.nutrients[1092]!=null)potassiumByCode.set(row.code,row.nutrients[1092]);
   for(const method of recipeMethods){
     const stored=data.methods.find(m=>m.id===method.id);
     if(stored)Object.assign(method,stored);
   }
 }).catch(error=>{referenceRequest=null;throw error;});
 return referenceRequest;
}
