import { clockTime, codes } from "./journal.mjs";

export function localDay(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
}

export function household(db, p = db.profile) {
  if (p !== "mira" && p !== "leo") return db.households?.[p] ?? { text: "", enabled: false };
  const defaults = p === "leo"
    ? "We pack a bottle of formula with school lunch."
    : "We cook vegetarian South Indian meals and shop on a modest budget.";
  return db.households?.[p] ?? { text: defaults, enabled: true };
}

export function greeting(name, now) {
  const hour = now.getHours();
  const period = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  return "Good " + period + (name ? ", " + name : "") + ".";
}

export function isChickpeaBowl(draft) {
  return /bowl/i.test(draft.recipe) && draft.rows?.some(([code]) => code === codes.chickpeas);
}

// Only link an eaten meal when the description identifies the saved recipe.
export function referencesRecipe(message, draft) {
  if (!draft) return false;
  const description = message.toLowerCase().trim()
    .replace(/^i ate\s+/, "")
    .replace(/^(?:half|a quarter|three quarters|some|all)(?: of)?\s+/, "")
    .replace(/[.!?]+$/, "")
    .replace(/^(?:the|my|that|a|an)\s+/, "");
  const recipe = draft.recipe.toLowerCase().trim();
  return description === recipe ||
    (description === "bowl" && /\bbowl\b/.test(recipe)) ||
    (Number.isInteger(draft.step) && ["meal", "it"].includes(description));
}

export function cookingSteps(draft) {
  if (draft.steps?.length) return draft.steps;
  if (!isChickpeaBowl(draft)) return [];
  const kitchen = draft.kitchen || "";
  return [
    "Drain the cooked chickpeas, slice the onion and set out the cooked rice.",
    "Soften the onion in a little oil. Stir in the chickpeas and cooked rice and heat through." +
      (/spinach|greens|kale/i.test(kitchen) ? " Fold in the greens until wilted." : ""),
    "Spoon into a bowl and season to taste." +
      (/yogurt|yoghurt|curd/i.test(kitchen) ? " Add the yogurt after taking the bowl off the heat." : ""),
  ];
}

export function homeContext(db, now = new Date()) {
  const day = localDay(now), person = db.profile;
  const entries = db.entries.filter(e => e.p === person && e.date <= day && e.type !== "Measurement")
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const today = entries.filter(e => e.date === day);
  const drafts = db.drafts.filter(d => d.p === person);
  const active = drafts.find(d => Number.isInteger(d.step));
  const eaten = new Set(entries.map(e => e.draftId).filter(Boolean));
  const draft = active || drafts.find(d => !eaten.has(d.id));
  const meal = today.find(e => e.type === "Meal" && !e.formula);
  const bottle = today.find(e => e.formula);
  const symptom = today.find(e => e.type === "Symptom" && (!meal || e.meal === meal.id));
  const history = entries.filter(e => e.date < day && e.formula);
  const thread = db.threads.filter(t => t.p === person)
    .sort((a,b) => (b.messages?.at(-1)?.stamp || 0) - (a.messages?.at(-1)?.stamp || 0))[0];
  const dismissed = db.dismissed?.[person]?.[day] || [];
  const suggestions = [];
  if (draft) {
    const started = Number.isInteger(draft.step), steps = cookingSteps(draft);
    suggestions.push({
      id:(started ? "cooking-" : "draft-") + draft.id, section:started ? "Cooking now" : "From your saved recipes",
      title:started ? "Continue cooking " + draft.recipe + "?" : (draft.recipe === "Chickpea rice bowl" ? "Still up for that chickpea bowl?" : "Make " + draft.recipe + " today?"),
      text:started ? (steps.length ? "Continue at step " + (draft.step + 1) + " of " + steps.length + "." : "Your recipe is open and ready to finish.") : "You saved this recipe. Open it to cook, or show me what’s in your kitchen.",
      why:started ? "You started cooking this recipe and saved your place." : "This recipe is in your drafts and has no linked eaten-meal entry.",
      action:"home-recipe", label:started ? "Continue cooking" : "Open recipe", target:draft.id,
      art:isChickpeaBowl(draft) ? "bowl" : "", camera:"ingredients", glyph:"utensils"
    });
  }
  if (bottle) suggestions.push({
    id:"bottle-" + bottle.id, section:"Lunch check-in", title:"The lunch bottle is in your journal.",
    text:bottle.returned ? "At pickup you recorded “" + bottle.returned + "” for the amount returned." : "Amount consumed was recorded as “" + bottle.formula + "”.",
    why:"You saved a bottle check-in today.", action:"entry", label:"View check-in", target:bottle.id, art:"bottle", glyph:"lunch"
  });
  if (meal) suggestions.push({
    id:"meal-" + meal.id, section:"Today’s journal", title:meal.title + " is in your journal.",
    text:symptom ? "Your meal and how you felt are both recorded." : "You can add how you felt after eating while it’s fresh.",
    why:"You saved this meal today.", action:"entry", label:"View meal", target:meal.id, glyph:"book"
  });
  const schoolDay = now.getDay() > 0 && now.getDay() < 6;
  if (!bottle && history.some(e => Boolean(e.school) === schoolDay)) suggestions.push({
    id:"formula", section:schoolDay ? "School lunch" : "Weekend lunch", title:"How much came back in the lunch bottle?",
    text:"Record what came home, or add a photo to your check-in.",
    why:"Your journal has earlier " + (schoolDay ? "school" : "weekend") + " lunch bottle check-ins.",
    action:"home-bottle", label:"Check in", art:"bottle", camera:"bottle", glyph:"lunch"
  });
  const since = new Date(now);
  since.setDate(since.getDate() - 28);
  const recent = entries.filter(e => e.date >= localDay(since) && e.date < day);
  const eveningChecks = recent.filter(e => e.type === "Symptom" && e.time >= "16:00");
  if (!symptom && now.getHours() >= 16 && eveningChecks.length >= 2) suggestions.push({
    id:"evening", section:"Evening check-in", title:"How did you feel after eating today?",
    text:"Take a moment to add a check-in to your journal.", why:"You recorded " + eveningChecks.length + " evening check-ins over the past four weeks.",
    action:"home-symptom", label:"Add a check-in", glyph:"activity"
  });
  const lunches = recent.filter(e => e.type === "Meal" && e.rows?.length && !e.unmatched?.length && e.time >= "10:30" && e.time < "15:30");
  if (!meal && now.getHours() >= 10 && now.getHours() <= 15 && new Set(lunches.map(e => e.date)).size >= 2) suggestions.push({
    id:"lunch", section:"Around lunchtime", title:"Having " + lunches[0].title + " again?",
    text:"Start with the last entry and adjust today’s portion.", why:"You have several recent lunch entries. This one was logged at " + clockTime(lunches[0].time) + ".",
    action:"repeat-meal", label:"Review meal", target:lunches[0].id, glyph:"utensils"
  });
  const eligible = suggestions.filter(s => !dismissed.includes(s.id));
  const suggestion = eligible[0] || {
    id:"welcome", section:"Your journal", title:"What would help right now?",
    text:"Log what you ate, keep a recipe for later, or ask about something in front of you.",
    label:"Log a meal", action:"new-meal", glyph:"agent"
  };
  const candidates = [...eligible];
  if (thread?.messages?.length) {
    candidates.push({
      id:"thread-" + thread.id, section:"Recent conversation", title:"Pick up your conversation?",
      text:thread.messages.at(-1).q, why:"This is your most recent journal conversation.",
      action:"thread", target:thread.id, label:"Continue conversation", glyph:"history"
    }, {
      id:"log-meal", section:"Meal journal", title:"What did you end up eating?",
      text:"Add the meal in your own words.", why:"Your recent conversation is available to the assistant.",
      action:"new-meal", label:"Log a meal", glyph:"utensils"
    });
  }
  return { suggestion, candidates:candidates.filter(c => !dismissed.includes(c.id)), draft, meal, bottle, symptom, thread, latest:entries[0], dismissed };
}
