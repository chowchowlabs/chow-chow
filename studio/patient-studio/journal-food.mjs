import {foodsByCode, foodInflammationPercentile} from "../web/inflammation/model.mjs";
import {factors} from "../web/inflammation/catalog.mjs";
import {ingredientAmount, findIngredient} from "../web/inflammation/recipe-model.mjs";
import {nutrientComponent, nutrientPer100g} from "../web/inflammation/recipe-nutrients.mjs";
import {catalogRequest} from "./library/database-client.mjs";
import {productServing, servingsEaten} from "./product-serving.mjs";
import {hosted} from "./persistence.mjs";

const finite = Number.isFinite;
const ids = [...factors.map(([id]) => id), 1092];
export const nutrientName = id => nutrientComponent(Number(id)) || {
  name: ({"1093":"Sodium","2000":"Total sugars","2047":"Energy (general factors)","2048":"Energy (specific factors)"})[id] || "Nutrient " + id,
  unit: ({"1093":"mg","2000":"g","2047":"kcal","2048":"kcal"})[id] || "",
};
export function journalFoods(entry) {
  if (entry.foodLog?.foods?.length) return entry.foodLog.foods;
  if (entry.reportedFoods?.length) return entry.reportedFoods;
  if (entry.recipeSnapshot?.ingredients?.length && !entry.compositionAdjusted) {
    const ratio = (entry.portion ?? 1) / (entry.recipeSnapshot.yield || 1);
    return entry.recipeSnapshot.ingredients.filter(row => !row.omitted).map(row => {
      const weight = ingredientAmount(row).grams;
      const grams = finite(weight) ? weight * ratio : null;
      const ref = row.code || row.referenceCode;
      const kind = row.catalogId ? "catalog" : row.fdcId ? "fdc" : "ref";
      const id = row.catalogId || row.fdcId || ref;
      return {name:row.name, grams, amount:finite(grams) ? grams+" g" : row.amount!=null ? (row.amount*ratio)+" "+row.unit : "",
        reference:id ? {kind,id,name:kind==="ref" ? foodsByCode.get(Number(id))?.name || row.name : row.name} : null};
    });
  }
  if (entry.rows?.length) return [...entry.rows.map(([id,grams]) => {
    const name=foodsByCode.get(Number(id))?.name || String(id);
    return {name,grams,amount:grams+" g",reference:{kind:"ref",id,name}};
  }), ...(entry.unmatched || []).map(name => ({name,amount:""}))];
  return [{name:entry.title,amount:entry.ml != null ? entry.ml+" ml" : ""}];
}
export const formatAmount = (n, digits=2) => finite(n) ? n.toLocaleString(undefined,{maximumFractionDigits:digits}) : "—";
const weightOf = f => [f.eatenGrams,f.grams].find(finite);
function portionWeight(f, code) {
  const known = weightOf(f);
  if (known!=null) return known;
  const m = /^(\d+(?:\.\d+)?)\s*(.+)$/i.exec(f.amount || "");
  return m ? ingredientAmount({code,amount:Number(m[1]),unit:m[2]}).grams : null;
}
function localReference(code) {
  const r=foodsByCode.get(Number(code));
  if (!r) return null;
  return {...r,percentile:foodInflammationPercentile(r.raw),
    nutrients:Object.fromEntries(ids.map(id=>[id,nutrientPer100g(r,nutrientComponent(id))]))};
}
export async function jsonRequest(path, init) {
  const res=await fetch(path,init);
  if (!res.ok) throw Error((await res.json().catch(()=>({}))).error || "The food record could not be loaded. Try again.");
  return res.json();
}
export async function searchJournalFoods(query,entry) {
  if (query.length<2) return [];
  if (entry.intakeProfileId) {
    const base="/api/profiles/"+encodeURIComponent(entry.intakeProfileId)+"/usda/foods";
    if (/^\d+$/.test(query)) {
      const row=await jsonRequest(base+"/"+query);
      return [{kind:"usda",id:row.fdc_id,name:row.description}];
    }
    const {items}=await jsonRequest(base+"?q="+encodeURIComponent(query));
    return items.map(r=>({kind:"usda",id:r.fdc_id,name:r.description}));
  }
  if (!hosted) return findIngredient(query,30).map(id=>({kind:"ref",id,name:foodsByCode.get(id).name}));
  const {foods}=await catalogRequest("foods?q="+encodeURIComponent(query));
  const results=foods.filter(r=>r.fdc_id || r.code).map(r=>({
    kind:r.fdc_id ? "fdc" : "ref",id:r.fdc_id || r.code,name:r.name || r.description}));
  if (/^\d{1,9}$/.test(query) && !results.some(r=>String(r.id)===query)) {
    for (const kind of ["fdc","ref"]) {
      const record=await catalogRequest("food/"+kind+"/"+query).catch(()=>null);
      if (record) results.push({kind,id:Number(query),name:record.name});
    }
  }
  return results;
}
function portionFacts(f, record, grams, label, servings, saved, preview) {
  const reported=f.amount || f.reportedAmount;
  const per100=record.nutrients || {}, units={...saved?.units};
  for (const n of record.measurements || []) units[n.id]={name:n.name,unit:n.unit};
  const values={};
  for (const [id,v] of Object.entries(per100)) {
    if (!finite(v)) continue;
    if (finite(grams)) values[id]=v*grams/100;
    else if (v===0 && /^\d/.test(reported || "")) values[id]=0;
  }
  if (finite(servings)) {
    for (const [id,v] of Object.entries(label.nutrients)) values[id]=v*servings;
  }
  const fact = f.foodDbNutrition;
  const sameFood = !f.reference || (fact?.reference?.kind === f.reference.kind && String(fact.reference.id) === String(f.reference.id));
  if (!preview && sameFood && fact?.portion && fact.portion === reported) {
    for (const n of f.foodDbNutrition.nutrients || []) if (finite(n.amount)) {values[n.id]=n.amount;units[n.id]={name:n.name,unit:n.unit};}
  }
  for (const [id,value] of Object.entries(saved?.nutrients || {})) {
    if (finite(value)) values[id]=value;
  }
  return {values,units,per100};
}

// Resolve facts already present in the journal or bundled food reference synchronously.
export function recordedFoodFacts(food) {
  const ref=food.reference, label=productServing(ref);
  const local=ref?.kind==="ref" && localReference(ref.id);
  const grams=portionWeight(food,local?.code);
  const servings=label ? servingsEaten(food.amount || food.reportedAmount,label) : null;
  return portionFacts(food,local || {},grams,label,servings,food.itemNutrition,false);
}

export function usdaPortionGrams(row, amount) {
  if (row.portion_grams != null && finite(Number(row.portion_grams))) return Number(row.portion_grams);
  const match = /^(one|a|\d+\/\d+|\d+(?:\.\d+)?)\s+servings?$/i.exec(String(amount || "").trim());
  if (!match) return null;
  const [numerator,denominator=1] = match[1].toLowerCase().replace(/^(one|a)$/, "1").split("/");
  const quantity = Number(numerator) / Number(denominator);
  const weights = new Set();
  for (const p of row.portions || []) {
    const name = p.modifier || p.portion_description || p.unit || "";
    if (/^(nlea )?serving$/i.test(name.trim()) && Number(p.amount)>0 && Number(p.gram_weight)>0) {
      weights.add(Number(p.gram_weight)/Number(p.amount));
    }
  }
  return finite(quantity) && quantity > 0 && weights.size === 1 ? quantity * [...weights][0] : null;
}

export async function journalFoodFacts(f,entry,{preview=false}={}) {
  const ref=f.reference, label=productServing(ref), local=ref?.kind==="ref" && localReference(ref.id);
  const reported=f.amount || f.reportedAmount;
  const servings=label ? servingsEaten(reported,label) : null;
  let record=local || {}, grams=portionWeight(f,local?.code), saved=preview ? null : f.itemNutrition;
  if (!saved && !preview && journalFoods(entry).length===1) saved=entry.nutritionSnapshot;
  const labels=Object.fromEntries(Object.entries(saved?.labels || {}).map(([id,[name,unit]])=>[id,{name,unit}]));
  if (ref && hosted && !local) {
    if (ref.kind==="usda" && entry.intakeProfileId) {
      const row=await jsonRequest("/api/profiles/"+encodeURIComponent(entry.intakeProfileId)+"/usda/foods/"+encodeURIComponent(ref.id)+
        ((preview || !finite(grams)) && reported ? "?amount="+encodeURIComponent(reported) : ""));
      if (preview || !finite(grams)) grams=usdaPortionGrams(row,reported);
      const measurements=row.nutrients.map(n=>({id:n.id,amount:n.amount==null?null:Number(n.amount),unit:n.unit_name,name:n.name}));
      const score=await catalogRequest("food/fdc/"+encodeURIComponent(ref.id)).catch(()=>null);
      record={name:row.description,measurements,nutrients:Object.fromEntries(measurements.map(n=>[n.id,n.amount])),
        raw:score?.raw,percentile:score?.percentile};
    } else {
      try {
        record=await catalogRequest("food/"+encodeURIComponent(ref.kind)+"/"+encodeURIComponent(ref.id));
      } catch (error) {
        if (!label) throw error;
      }
    }
  }
  if (ref && hosted && !finite(grams) && servings==null && ref.kind!=="usda" && f.amount && record.name) {
    const result=await catalogRequest("confirmed-log",{foods:[{reference:ref,amount:f.amount}]});
    grams=result.items[0].grams;
  }
  const {values,units,per100}=portionFacts(f,record,grams,label,servings,saved,preview);
  for (const [id,meta] of Object.entries(labels)) units[id] ??= meta;
  const exactIndex=record.percentile ?? saved?.index;
  const estimate=label && !finite(exactIndex) ? localReference(label.compositionCode) : null;
  return {record,values,per100,units,grams,index:exactIndex ?? estimate?.percentile ?? null,
    raw:record.raw,estimate,servingLabel:finite(servings) ? label : null};
}
export async function replacementRecord(entry,index,ref) {
  const items=journalFoods(entry).map((f,i)=>i===index ? {...f,reference:ref,itemNutrition:undefined,foodDbNutrition:undefined,options:[ref],known:true,declinedReference:false} : {...f});
  let nutrition;
  if (hosted) {
    const result=await catalogRequest("confirmed-log",{foods:items.map(f=>({
      amount:finite(weightOf(f)) ? weightOf(f)+" g" : f.amount || "",reference:f.reference}))});
    result.items.forEach((row,i)=>{
      if (i===index) Object.assign(items[i],row,{ml:items[i].ml ?? row.ml});
    });
    nutrition=result.nutrition;
  } else {
    nutrition={count:items.length,portion:1,nutrients:{},units:{},coverage:{},index:null};
    let raw=0,grams=0,complete=true;
    for (const food of items) {
      const facts=await journalFoodFacts(food,entry);
      if (food===items[index]) food.grams=facts.grams;
      for (const [id,value] of Object.entries(facts.values)) {
        nutrition.nutrients[id]=(nutrition.nutrients[id] || 0)+value;
        nutrition.coverage[id]=(nutrition.coverage[id] || 0)+1;
        const {name,unit}=facts.units[id] || nutrientName(id);
        nutrition.units[id]={name,unit};
      }
      if (!finite(facts.grams) || !finite(facts.raw)) complete=false;
      else {raw+=facts.raw*facts.grams;grams+=facts.grams;}
    }
    if (complete && grams>0) nutrition.index=foodInflammationPercentile(raw/grams);
  }
  const log={...entry.foodLog,type:entry.type,title:entry.title,version:2,foods:items};
  for (const key of ["dishReference","useSelectedRecipe","keepRecipe","portion"]) delete log[key];
  const next={...entry,foodLog:log,reportedFoods:items.map(f=>({...f})),nutritionSnapshot:nutrition,portion:1,revised:true};
  if (entry.recipeSnapshot) next.originalRecipeSnapshot=entry.originalRecipeSnapshot || entry.recipeSnapshot;
  if (entry.draftId) next.basedOnRecipeId=entry.draftId;
  for (const key of ["recipeSnapshot","rows","unmatched","draftId"]) delete next[key];
  if (entry.type==="Drink") {
    const complete=id=>nutrition.coverage[id]===items.length ? nutrition.nutrients[id] : undefined;
    next.calories=complete(1008);next.sugar=complete(2000) ?? complete(269);
  }
  next.matchUpdates=[...(entry.matchUpdates || []),{at:new Date().toISOString(),food:items[index].name,from:journalFoods(entry)[index].reference?.name,to:ref.name}];
  return next;
}
