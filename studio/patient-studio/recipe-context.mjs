import { homeContext, household, localDay } from "./home-context.mjs";
import { foodsByCode } from "./journal.mjs";

const recentDays = 14;
const reviewPrompt = {
  label: "Ideas from my meal journal",
  question: "What stands out in my recent meals, and what could I cook for variety?",
};

function recentMeals(state, profile, now) {
  const start = new Date(now);
  start.setDate(start.getDate() - recentDays + 1);
  const first = localDay(start), last = localDay(now);
  return (state.entries || [])
    .filter(entry => entry.p === profile && entry.type === "Meal" && !entry.formula &&
      entry.date >= first && entry.date <= last && entry.title?.trim())
    .sort((a, b) => (b.date + (b.time || "")).localeCompare(a.date + (a.time || "")));
}

const mealName = title => title.trim().replace(/\s+/g, " ").slice(0, 100);
export function recipeDisplayName(title) {
  const name = title.split("|", 1)[0].trim().replace(/\s+recipe$/i, "");
  return name ? name[0].toUpperCase() + name.slice(1) : title;
}
const memoryFor = (state, profile) => {
  const memory = household(state, profile);
  return memory.enabled ? memory.text || "" : "";
};

function kitchenRecipe(memory) {
  if (/\bsouth indian\b/i.test(memory)) return "South Indian dinner";
  if (/\b(?:vegan|plant-based)\b/i.test(memory)) return "vegan dinner";
  if (/\b(?:vegetarian|meatless)\b/i.test(memory)) return "vegetarian dinner";
  if (/\b(?:budget|affordable|inexpensive)\b/i.test(memory)) return "budget-friendly dinner";
  return "";
}

export function discoverStarter(state, profile, now = new Date()) {
  const recent = recentMeals(state, profile, now);
  const memory = memoryFor(state, profile);
  const kitchen = kitchenRecipe(memory);
  const backup = {label: "A quick dinner", question: "What could I make for dinner in under 30 minutes?"};
  const kitchenPrompt = kitchen ? {label: kitchen, question: `Find a ${kitchen} I can make this week.`} : backup;
  const {candidates, draft} = homeContext({...state, profile}, now);
  if (recent.length) {
    const name = mealName(recent[0].title);
    return {
      text: `You recently logged ${name}. Want something in the same vein, or an idea to change things up?`,
      prompts: [{label: `Something like ${name}`, question: `What could I make that’s similar to ${name}?`}, reviewPrompt],
    };
  }
  if (draft && candidates.some(card => card.action === "home-recipe" && card.target === draft.id)) {
    const name = mealName(draft.recipe);
    return {
      text: `You have ${name} saved. Want a dish to go with it, or a different dinner idea?`,
      prompts: [{label: `A side for ${name}`, question: `Suggest a side dish to serve with ${name}.`}, kitchenPrompt],
    };
  }
  if (/\bschool lunch\b/i.test(memory)) {
    return {
      text: "Planning school lunch? I can help you think through what to pack.",
      prompts: [{label: "Plan school lunch", question: "Can you suggest a school lunch that fits my care plan?"}],
    };
  }
  if (kitchen) {
    return {text: `Want an idea for a ${kitchen}?`, prompts: [kitchenPrompt, reviewPrompt]};
  }
  return {
    text: "What are you in the mood to cook? Tell me what you have on hand or how much time you have.",
    prompts: [backup, {label: "Something new for lunch", question: "Suggest a simple lunch I could make this week."}],
  };
}

const dietQuestion = /\b(?:my recent meals|my meal journal|my food logs?|(?:lacking|missing|low on|more of|enough)\b.{0,38}\b(?:diet|meals|nutrition|nutrients)|what (?:am i|do you think i(?: am|'m|’m)) (?:lacking|missing))\b/i;
const varietyIdeas = [
  {mentions: /\b(?:spinach|chard|kale|collards?|bok choy|greens)\b/i, food: "spinach", query: "spinach vegetable dinner"},
  {mentions: /\b(?:lentils?|chickpeas?|garbanzos?|beans?|dal|dhal|sambar|chana)\b/i, food: "lentils", query: "lentil vegetable dinner"},
  {mentions: /\b(?:oats?|oatmeal|whole[- ]grain|brown rice|barley)\b/i, food: "oats", query: "savory oat breakfast"},
];

export function dietRecipePlan(question, state, profile, now = new Date()) {
  if (!dietQuestion.test(question)) return null;
  const meals = recentMeals(state, profile, now);
  const kitchen = kitchenRecipe(memoryFor(state, profile)).replace(/ dinner$/, "");
  if (!meals.length) {
    return {
      query: `${kitchen} simple vegetable dinner`.trim(),
      summary: "Once you’ve logged a few meals, I can look for patterns.",
    };
  }
  const recorded = meals.map(meal => [
    meal.title,
    ...(meal.recipeSnapshot?.ingredients || []).map(ingredient => ingredient.name),
    ...(meal.rows || []).map(([code]) => foodsByCode.get(code)?.name),
  ].filter(Boolean).join(" "));
  const variety = varietyIdeas.find(idea => recorded.every(meal => !idea.mentions.test(meal)));
  const names = [...new Set(meals.map(meal => mealName(meal.title)))].slice(0, 2);
  const examples = names.join(" and ");
  return {
    query: `${kitchen} ${variety?.query || "vegetable dinner with a different preparation"}`.trim(),
    summary: `Over the last two weeks, you logged ${meals.length === 1 ? "one meal" : `${meals.length} meals`}, including ${examples}. Identifying a nutrient gap takes a fuller picture of what you eat over time.`,
    variety: variety?.food,
  };
}
