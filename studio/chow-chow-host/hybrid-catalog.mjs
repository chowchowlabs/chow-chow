import {foodService} from "./food-service.mjs";
import { household } from "../patient-studio/home-context.mjs";
import { normalizeConditionNames, reviewedHealthAnswer } from "../patient-studio/knowledge.mjs";
import { dietRecipePlan, recipeDisplayName } from "../patient-studio/recipe-context.mjs";
import {culinarySwap} from "../patient-studio/library/ingredient-roles.mjs";
import { answerTurn, rankCatalogRecipes } from "./patient-agents.mjs";
import { inflammationIntent } from "../patient-studio/library/inflammation-search.mjs";
import { searchInflammation, inflammationAnswer, inflammationSources } from "./inflammation-search.mjs";

async function catalogInflammation(question, previous, offset = 0, limit = 20, filters = {}) {
  const intent = inflammationIntent(question, previous);
  if (!intent) return null;
  const search = {...intent, time: filters.max_total ?? intent.time ?? null, soup: Boolean(filters.soup),
    include: filters.ingredients || intent.include, exclude: filters.exclude || intent.exclude };
  const { detail } = search;
  const prior = previous?.result;
  const reference = detail && !search.query && prior?.route;
  if (reference) return { search, result: prior, items: [prior], count: 1, more: false, answer: `Open the chart for ${prior.title} to see the ingredient contributions and method coverage.` };
  let page = await searchInflammation({ ...search, offset, limit });
  if (detail && !page.items.length && search.type === "recipes" && search.query && !/\b(?:recipe|dish|dinner|lunch)\b/i.test(question)) {
    search.type = "ingredients";
    page = await searchInflammation({...search, offset, limit});
  }
  return { ...page, search, result: page.items[0], answer: detail && page.items[0]?.route && page.items[0].percentile == null
    ? `${page.items[0].title} has a partial breakdown. Open the chart to see the matched ingredients and what’s missing.`
    : inflammationAnswer(page) };
}

export const hybridEnabled = true;
export async function catalogPage(path, params, signal) {
  if (path === "/v1/recipe") return foodService("recipes/" + encodeURIComponent(params.id), {}, signal);
  // Only send the food search and its catalog predicates to the shared service.
  const filters = JSON.parse(params.filters || "{}");
  if (filters.care_context) {
    // Keep only the vocabulary consulted by the pilot's guidance rules, in
    // order, including negation and whether an eating plan has ended.
    const terms = /^(?:no|not|without|negative|for|ruled|out|known|food|diet|disease|celiac|coeliac|crohn|s|ibd|inflammatory|bowel|gluten|free|stricture|stricturing|intestinal|narrowing|cded|exclusion|een|exclusive|enteral|nutrition|formula|only|sole|prescribed|on|the|a|is|as|all|from|of|comes|are|after|finished|completed|ended|off|stopped|reintroduc\w*|back|to|ordinary|regular|solid|unrestricted|currently|still|now|taking|using|feeding|my|his|her|their|child|children|son|daughter|school|lunch|meals?|packed|pack|toddler|baby|infant|pediatric|paediatric|kids?|young|texture|pur[eé]ed?|years?|old|allerg\w*|anaphyla\w*|safe|guarantee|diabet\w*|kidney|renal|dialysis|phenylketonuria|gastroparesis|vegetarian|meatless)$/i;
    const context=filters.care_context.toLowerCase().replace(/[a-zà-ÿ0-9]+/gi, w=>terms.test(w) ? w : "…");
    filters.care_context=context.replace(/[.…\s]+/g," ").trim().slice(0,500);
  }
  return foodService("patient-library/query", {...params, filters:JSON.stringify(filters)}, signal);
}

// Imported catalog entries include recipe roundups and occasionally join ingredients
// on one source line. Check what will appear on the card before returning a match.
async function recipePage(params, signal) {
  const page = await catalogPage("/v1/query", params, signal);
  const rules = page.rules || [];
  const prefix = "exclude listed ingredient: ";
  const filters = JSON.parse(params.filters || "{}");
  const excluded = [...(filters.exclude || []), ...rules.filter(rule => rule.startsWith(prefix)).map(rule => rule.slice(prefix.length))];
  const tokens = text => (text || "").toLowerCase().normalize("NFKC").match(/[\p{L}]+/gu)?.join(" ") || "";
  const phrases = excluded.map(tokens).filter(Boolean).map(term => " " + term + " ");
  const timeRule = rules.map(rule => /^total_min (<|<=) (\d+(?:\.\d+)?)$/.exec(rule)).find(Boolean);
  const cookingTime = /(?:^|[.!?]\s+)(?:bake|roast|simmer|boil|cook|steam|grill) (?:for )?(?:about )?(\d+(?:\.\d+)?)(?:\s*(?:to|[-–])\s*\d+(?:\.\d+)?)?\s*(minutes?|mins?|hours?|hrs?)\b/gi;
  function matches(recipe) {
    const firstStep = recipe.steps?.[0] || "";
    const numberedCollection = /^\d+\s+(?:[\w&;-]+\s+){0,7}(?:recipes|soups|dinners|breakfasts|ideas)\b/i.test(recipe.title);
    const referencesList = /^(?:(?:select|choose|find|pick) .{0,60}(?:favou?rite recipe|from (?:our|the|this) list)|have a look at our list)/i.test(firstStep);
    const refersToAnotherRecipe = /^what to serve with\b/i.test(recipe.title) && /using your favou?rite recipe/i.test(firstStep);
    if (numberedCollection || referencesList || refersToAnotherRecipe || /recipe roundup/i.test(recipe.category)) return false;
    // A single required cooking step can contradict an imported total. Use the
    // lower end of an explicit duration range so optional extra time is allowed.
    if (timeRule && (recipe.steps || []).some(step => Array.from(step.matchAll(cookingTime)).some(([, value, unit]) => {
      const minutes = Number(value) * (/^h/i.test(unit) ? 60 : 1);
      return timeRule[1] === "<" ? minutes >= Number(timeRule[2]) : minutes > Number(timeRule[2]);
    }))) return false;
    if (!phrases.length) return true;
    const source = " " + tokens(recipe.ingredients.join(" ")) + " ";
    return !phrases.some(term => source.includes(term));
  }
  if (!excluded.length && page.items.every(matches)) {
    return {...page, nextOffset: Number(params.offset || 0) + page.items.length};
  }
  const items = [];
  let batch = page, offset = Number(params.offset || 0), more;
  do {
    let consumed = 0;
    for (const recipe of batch.items) {
      consumed++;
      if (matches(recipe)) items.push(recipe);
      if (items.length === params.limit) break;
    }
    offset += consumed;
    more = consumed < batch.items.length || Boolean(consumed && batch.more);
    if (items.length === params.limit || !more) break;
    batch = await catalogPage("/v1/query", {...params, offset}, signal);
  } while (true);
  return {...page, items, more, nextOffset: offset, screenedMatches: true};
}

const followUp = /^(?:and\b|also\b|only\b|under\b|within\b|up to\b|at (?:most|least)\b|without\b|with\b|make (?:it|that|those)\b|(?:show |give me )?(?:a )?(?:quicker|faster)\b|how (?:long|many|do I make (?:it|that))\b|what(?:’s| is| are) (?:in|the ingredients|the cook time)\b|(?:why|which) (?:that|this|one)\b|(?:regular|ordinary) meals\b|(?:the (?:care |gi )?team |we (?:are|were) )?(?:cleared|prescribed)\b|formula only\b|pureed\b|puréed\b|soups? only\b)/i;
export function effectiveRecipeQuestion(question, previous="") {
  if (!previous || !followUp.test(question)) return question;
  if (/^soups? only[.!?]?$/i.test(question.trim())) return (previous.replace(/\s+recipes?[.!?]?$/i, "").trim() + " soup").slice(-600);
  // A revised time limit replaces the earlier value. Preserve ingredients and other predicates.
  let prior=previous;
  if (/^(?:make (?:it|that|those) |and |only )?(?:ready in |total time )?(?:under|within|at most|up to) \d+/i.test(question))
    prior=prior.replace(/(?:ready in |total time )?(?:under|within|at most|up to) \d+(?:\.\d+)?\s*(?:minutes?|hours?|mins?)/ig,"");
  return (prior.trim()+" "+question).slice(-600);
}

export function catalogProfile(state, profile, question="") {
  const memory=household(state,profile);
  const preferences=memory.enabled ? String(memory.text || "").slice(0,700) : "";
  const entries=(state.entries || []).filter(e=>e.p===profile);
  const byId=new Map(entries.map(e=>[e.id,e]));
  const ordered=[...entries].sort((a,b)=>(String(b.date||"")+String(b.time||"")).localeCompare(String(a.date||"")+String(a.time||"")));
  const planTexts=ordered.filter(e=>e.type==="Care plan").map(e=>[e.title,e.notes].filter(Boolean).join(". "));
  const plans=planTexts.slice(0,4).map(t=>t.slice(0,250));
  // Keep established diagnoses when newer care-plan entries concern other topics.
  // For therapy stage, use the most recently documented regimen.
  const conditions=[];
  for(const [label,pattern] of [["celiac",/\b(?:celiac|coeliac)\b/i],["Crohn’s disease",/\bcrohn/i],["symptomatic stricture",/\bstrictur/i]]){
    const note=planTexts.find(t=>pattern.test(t));
    if(note && !/(?:ruled out|negative for|no longer has|resolved|no (?:symptomatic )?(?:celiac|coeliac|crohn|stricture))/i.test(note))conditions.push(label);
  }
  const stage=/\been\b|enteral nutrition|reintroduc|formula[- ]only|regular (?:diet|meals)|\bcded\b/i;
  const latestStage=planTexts.find(t=>stage.test(t));
  const planContext=[...conditions,latestStage,...planTexts.filter(t=>!stage.test(t)).slice(0,4)].filter(Boolean).join(". ").slice(0,1300);
  const history=ordered.filter(e=>["Meal","Check-in","Symptom"].includes(e.type));
  const mealText=e=>{const meal=byId.get(e.meal);return meal ? [meal.title,meal.notes].join(" ") : "";};
  const terms=question.toLowerCase().match(/[\p{L}]{3,}/gu)||[];
  const matchingTerms=terms.filter(t=>!["recipe","recipes","dinner","dish","give","find","with","some","meal","lunch","something","please","would","what","make","recommend","under","minutes"].includes(t));
  if(matchingTerms.some(t=>/chickpea|garbanzo|chana/.test(t)))matchingTerms.push("chickpea","garbanzo","chana");
  const relevant=history.filter(e=>e.type!=="Meal" && e.meal && matchingTerms.some(t=>mealText(e).toLowerCase().includes(t))).slice(0,6);
  const recent=[...new Set([...relevant,...history.slice(0,10)])].map(e=>({
    type:e.type,title:String(e.title||"").slice(0,120),note:String(e.notes||"").slice(0,220),
    ...(e.meal && byId.has(e.meal) ? {recordedAfterMeal:String(byId.get(e.meal).title||"").slice(0,110)} : {})
  }));
  return {preferences,plans,planContext,recent};
}

function guidanceIds(guide) {
  if (!guide) return [];
  if (guide.used) return guide.used;
  // The pilot catalog can still return the guidance format used before passage IDs.
  if (guide.action === "guidance") return guide.cards.filter(card => guide.message.includes(card.text)).map(card => card.id);
  const text = guide.message || "";
  if (text.includes("exclusive enteral nutrition")) return ["crohn-een"];
  if (text.includes("stage of reintroduction") || text.includes("that limited food list"))
    return guide.tags.includes("cded") ? ["crohn-cded"] : ["crohn-een", "crohn-pediatric"];
  if (text.includes("for the narrowing") || text.includes("prescribed texture")) return ["crohn-stricture"];
  if (text.includes("formula only, or staged food reintroduction")) return ["crohn-pediatric"];
  if (guide.tags.includes("celiac") && text.includes("verified allergen or cross-contact")) return ["celiac-contact"];
  return [];
}

function medicalFit(winner, guide, used) {
  const card = id => {
    const passage = guide.cards.find(c => c.id === id);
    if (passage) used.add(id);
    return passage?.text || "";
  };
  const parts=[winner.title+" is a catalog match."];
  if(guide.tags.includes("celiac")) parts.push("Its reviewed ingredient list contains no identified gluten grains. "+card("celiac-contact"));
  if(guide.tags.includes("inflammation") && winner.composition) parts.push("Its food-composition index is at percentile "+winner.composition.fiiPercentile+" among the reference foods, compared at equal weight. This does not predict symptoms or inflammation for an individual.");
  if(guide.tags.includes("crohn")) parts.push(card("crohn-pattern"));
  if(guide.tags.includes("school_meals"))parts.push(card("child-school-meals"));
  return parts.join(" ");
}

export async function recommendFromCatalog(input, state, signal, {guidanceOnly = false} = {}) {
  const {question:rawQuestion="",previousQuestion="",previousRecipe="",profile,offset=0,limit=20,filters={},explain=true,mode="chat"}=input;
  if ([rawQuestion,previousQuestion].some(q=>typeof q!=="string"||q.length>600) || typeof previousRecipe!=="string" || previousRecipe.length>180 ||
      !["chat","keywords"].includes(mode)||!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>40||!filters||typeof filters!=="object"||Array.isArray(filters))
    throw new RangeError("Invalid recipe question.");
  const constraints={...filters};
  // Profile context always comes from the signed-in journal.
  delete constraints.care_context;
  if (mode === "keywords") {
    return recipePage({
      mode, q: rawQuestion, offset, limit, filters: JSON.stringify(constraints),
    }, signal);
  }
  const education = reviewedHealthAnswer(rawQuestion);
  if (education) return {answer:education.text, sources:education.sources, guidanceId:education.guidanceId, items:[], more:false, agentStatus:"guidance"};
  const previousChart = previousRecipe && /\b(?:chart|breakdown|contributions?)\b/i.test(rawQuestion) && {result: {title: input.previousTitle || previousRecipe.replaceAll("-", " "), route: {type: "catalog", id: previousRecipe}}};
  const inflammation = !guidanceOnly && await catalogInflammation(rawQuestion, input.previousInflammation || previousChart, offset, limit, constraints);
  if (inflammation) return { items: [], inflammation, answer: inflammation.answer, sources: inflammationSources(inflammation.search.method) };
  const question = normalizeConditionNames(rawQuestion).slice(0,600);
  const context=catalogProfile(state,profile,[previousQuestion,question].join(" "));
  const stored=[context.planContext,context.preferences].filter(Boolean).join(". ").slice(0,2000);
  if(question && stored) constraints.care_context=stored;
  if(question && /\b(?:vegetarian|meatless)\b/i.test(stored))constraints.meatless=true;
  const swapping=!!previousRecipe && /\b(?:swap|replace|substitute|instead of|in place of)\b/i.test(question);
  if(swapping)constraints.care_context=(stored+" "+question).trim().slice(-2000);
  const review = !swapping && dietRecipePlan(question, state, profile);
  const effective=swapping ? previousQuestion || question : effectiveRecipeQuestion(review?.query || question,previousQuestion);
  const result=await recipePage({q:effective,offset,limit,filters:JSON.stringify(constraints)},signal);
  result.agentStatus="retrieval";
  result.effectiveQuestion=effective;
  const guide=result.guidance;
  if (guidanceOnly && guide?.action !== "guidance") return null;
  const used = new Set(guidanceIds(guide));
  result.guidanceUsed = used;
  if(guide && guide.action!=="recommend"){
    result.answer=guide.message; result.agentStatus="guidance"; return result;
  }
  if(swapping) {
    const original=await catalogPage("/v1/recipe",{id:previousRecipe},signal);
    result.items=original ? [original] : [];
    if(guide){
      if(guide.tags.includes("celiac") && !original?.composition?.glutenScreened)result.items=[];
      if (guide.cards[0]) used.add(guide.cards[0].id);
      if (guide.tags.includes("celiac")) used.add("celiac-grains");
      result.answer="Changing an ingredient would require a new dietary review. "+(guide.cards[0]?.text||"Check the modification with your dietitian.");
      result.agentStatus="guidance";
    }else{
      const swap=original && culinarySwap(question,original.ingredients,stored);
      result.substitution=swap || null;
      result.answer=swap ? "For "+original.title+", you can replace "+swap.from+" with "+swap.to+". "+swap.method : "I couldn’t verify a like-for-like substitution for that ingredient in this recipe.";
    }
    return result;
  }
  if (guide?.tags.includes("celiac")) used.add("celiac-grains");
  if (guide?.tags.includes("inflammation")) used.add("composition-index");
  if (question && constraints.meatless && state.households?.[profile]?.enabled &&
      /\b(?:vegetarian|meatless)\b/i.test(context.preferences))
    result.householdReason = "Chow Chow applied the meatless filter from your household preferences.";
  if(!result.items.length){
    result.answer=guide ? "I couldn’t verify a recipe that meets both the dietary requirements and your other filters." : "I found no recipe meeting those filters. You can change the time limit or try another ingredient.";
    if (review) result.answer = review.summary + " " + result.answer;
    return result;
  }
  if(previousRecipe && previousQuestion && /^(?:how long|what(?:’s| is| are) (?:in|the ingredients|the cook time)|how do I make (?:it|that))/i.test(question)){
    const chosen=await catalogPage("/v1/recipe",{id:previousRecipe},signal);
    if(chosen && (!guide || result.items.some(x=>x.slug===chosen.slug))){
      result.items=[chosen];
      result.answer=/ingredients|what.*in/i.test(question) ? chosen.title+" uses "+chosen.ingredients.join(", ")+"."
        : /how do i make/i.test(question) ? chosen.steps.join(" ")
        : chosen.title+" — "+[["prep",chosen.prepMinutes],["cook",chosen.cookMinutes],["total",chosen.minutes]].filter(([,n])=>n!=null).map(([k,n])=>k+" "+n+" min").join(", ")+".";
      if(result.answer.endsWith("— ."))result.answer="The publisher did not provide usable times for "+chosen.title+".";
      return result;
    }
  }
  if (review && !offset) {
    const first = result.items[0];
    const name = recipeDisplayName(first.title);
    const suggestion = review.variety ? "For a change, try " : "A recipe to start with is ";
    result.answer = `${review.summary} ${suggestion}${name}.`;
    if (guide) result.answer += " " + medicalFit(first, guide, used);
    return result;
  }
  if(!explain||offset||!question) {
    if (guide) result.answer = medicalFit(result.items[0], guide, used);
    else if (!offset && /\bbloat(?:ed|ing)\b/i.test(question) && /\b(?:breakfast|lunch|dinner|meal|snack)\b/i.test(question)) {
      const meal = question.match(/\b(breakfast|lunch|dinner|snack)\b/i)?.[0].toLowerCase() || "meal";
      result.answer = `These are ${meal} ideas. To leave out an ingredient that usually bothers you, type “without” followed by its name.`;
    }
    return result;
  }
  let candidates=result.items.slice(0,6);
  if(guide?.tags.includes("inflammation") && /lowest|lower|least|best/i.test(effective))candidates=candidates.filter(x=>x.composition?.fiiPercentile===candidates[0].composition?.fiiPercentile);
  try {
    const {choice,reason}=await rankCatalogRecipes(effective,candidates,context,result.rules,signal);
    const index=candidates.findIndex(r=>r.slug===choice);
    if(index<0)throw Error("Unknown recipe choice");
    const position=result.items.findIndex(r=>r.slug===choice);
    const [winner]=result.items.splice(position,1);
    result.items.unshift(winner);
    const suggestsHealthEffect=/\b(?:digestib\w*|easier (?:on|to digest)|reduces? inflammation|anti-inflammatory|treats?|cures?|prevents? symptoms)\b/i.test(reason);
    result.answer=guide?medicalFit(winner, guide, used):suggestsHealthEffect ? winner.title+" is my first match. Its listed ingredients include "+winner.ingredients.slice(0,3).join(", ")+"." : reason;
    result.agentStatus="model";result.model=process.env.RECIPE_AGENT_UPSTREAM||"ollama_chat/qwen3.8:27b";
  }catch(error){
    if(signal?.aborted)throw error;
    result.agentStatus="unavailable";
    result.answer=guide?medicalFit(result.items[0], guide, used):"The recipe agent is unavailable. The results show the catalog ranking.";
  }
  return result;
}

export async function catalogConversation(state,input,signal) {
  const thread=state.threads?.find(t=>t.id===input.thread&&t.p===input.profile);
  const ix=thread?.messages?.findIndex(m=>m.turnId===input.turn)??-1;
  if(ix<0)return null;
  const turn = thread.messages[ix];
  const rawQuestion = String(turn.q || "").trim();
  if (!rawQuestion || ["mealCapture","foodPhoto","foodQuestion","insight","ingredientSwap"].includes(turn.kind) || reviewedHealthAnswer(rawQuestion)) return null;
  const q = normalizeConditionNames(rawQuestion);
  const earlier=thread.messages.slice(0,ix).at(-1);
  const previous=earlier?.reply||earlier?.response||earlier?.r||earlier;
  const inflammation = await catalogInflammation(rawQuestion, previous?.inflammationSearch ||
    (previous?.catalogRecipe && { result: { title: previous.catalogRecipe.title, route: { type: "catalog", id: previous.catalogRecipe.slug } } }), 0, 8);
  if (inflammation) return {text:inflammation.answer, ids:[], sources:inflammationSources(inflammation.search.method),
    inflammationSearch: {...inflammation.search, result: inflammation.result}, inflammationItems: inflammation.items.slice(0, 3)};
  const wantsRecipe=/\b(?:recommend|find|suggest|show|want|looking for|would like|give me)\b.*\b(?:recipe|dish|dinner|lunch|breakfast|supper|meal|soup|stew|curry)|\b(?:what (?:should|can|could) (?:we|i) (?:cook|make|eat)|(?:chickpea|garbanzo|pork loin).{0,24}(?:based|recipes?)|recipes? (?:with|for|using))\b/i;
  const clinical=/celiac|coeliac|crohn|exclusive enteral|gluten.free|\bcded\b|\been\b|(?:toddler|child).{0,30}(?:eat|meal|food)|\b(?:inflammation|inflammatory)\b/i;
  const continuing=previous?.catalogQuestion && (followUp.test(q) || /swap|replace|substitute|instead of/.test(q));
  const clinicalQuery = clinical.test(q);
  const recipeRequest = wantsRecipe.test(q) || continuing ||
    /\b(?:something|a dinner|a dish)\b.{0,36}\b(?:smoky|hearty|creamy|spicy|savory)\b/i.test(q) ||
    (clinicalQuery && !/^(?:why|explain|tell me about|what (?:is|are|does))\b/i.test(q) &&
      /\b(?:recipes?|dishes?|dinner|lunch|breakfast|meals?|soup|stew|curry)\b/i.test(q));
  if (!(recipeRequest || clinicalQuery) || /\b(?:my (?:saved|own) recipes?|from my library|did I (?:eat|cook))\b/i.test(q)) return null;
  const page=await recommendFromCatalog({question:rawQuestion.slice(0,600),profile:input.profile,limit:8,previousQuestion:previous?.catalogQuestion||"",previousRecipe:previous?.catalogRecipe?.slug||""},state,signal,{guidanceOnly:!recipeRequest});
  if (!page) return null;
  return {text:page.answer||"My first match is "+page.items[0].title+".",ids:[],catalogQuestion:page.effectiveQuestion,

    release:page.release,guidance:page.guidance,guidanceUsed:page.guidanceUsed,householdReason:page.householdReason,
    ...(page.items.length?{catalogRecipe:{slug:page.items[0].slug,title:page.items[0].title}}:{})};
}

export async function answerConversation(state, input, signal) {
  const recommendation = hybridEnabled ? await catalogConversation(state, input, signal) : null;
  return recommendation || answerTurn(state, input, signal);
}
