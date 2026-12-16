import { statedOccasion } from "./meal-occasion.mjs";
import { api } from "./gemini-session.mjs";

const rounded = (value) => Math.round(value * 10) / 10;
function grams(low, high) {
  return low === high ? rounded(low) + " g" : rounded(low) + "–" + rounded(high) + " g";
}

function reportedFood(food) {
  const { lowGrams: low, highGrams: high, consumed } = food;
  const bounded = Number.isFinite(low) && Number.isFinite(high) && low >= 0 && high >= low;
  const served = bounded ? grams(low, high) + " served (estimated)" : "served amount unknown";
  let eaten = "amount eaten unknown",
    eatenLowGrams = null,
    eatenHighGrams = null;
  if (consumed?.unit === "grams") {
    eatenLowGrams = eatenHighGrams = consumed.quantity;
    eaten = rounded(consumed.quantity) + " g eaten (reported)";
  } else if (consumed?.unit === "fraction") {
    if (bounded) {
      eatenLowGrams = rounded(low * consumed.quantity);
      eatenHighGrams = rounded(high * consumed.quantity);
    }
    const fraction =
      { 0: "none", 0.25: "a quarter", 0.5: "half", 0.75: "three quarters", 1: "all" }[consumed.quantity] ||
      (Math.abs(consumed.quantity - 1 / 3) < 0.001 ? "a third" : rounded(consumed.quantity * 100) + "%");
    eaten =
      fraction +
      " of the serving eaten" +
      (bounded ? " (about " + grams(eatenLowGrams, eatenHighGrams) + ")" : "");
  }
  return { ...food, eatenLowGrams, eatenHighGrams, amount: served + "; " + eaten, eaten };
}

export function mealSpecialist({
  thread,
  journal,
  db,
  storage,
  capture,
  request = api,
  signal,
  otherTool,
  manageJournal,
}) {
  const scope = journal.context();
  let queue = Promise.resolve();
  function check() {
    signal.throwIfAborted();
    if (!scope || scope !== journal.context() || db.profile !== thread.p)
      throw Error("The active journal changed.");
  }
  async function remember() {
    check();
    await storage.write(db);
    check();
    if (!storage.synced) throw Error("The meal draft has not synced. Check your connection.");
  }
  async function handle(words, image, progress) {
    check();
    let draft = thread.mealLoggingDraft;
    progress("Reading your request…");
    const plan = await request(
      "/api/live/meal",
      {
        profile: thread.p,
        words,
        foods: draft?.foods.map((f) => f.name) || [],
        lastFood: draft?.lastFood ?? null,
        retry: !!thread.mealCaptureFailed,
        attached: !!image,
        recentQuestions: (thread.messages || []).slice(-2).map(m => String(m.q || "").slice(0,300)),
      },
      signal,
    );
    check();
    if (["clarify", "general"].includes(plan.action)) return { text: plan.reply };
    if (plan.action === "explore_food") {
      progress("Checking recipe evidence…");
      const facts = await otherTool({name:"explore_food", args:plan.graph});
      check();
      return {facts};
    }
    if (plan.action === "journal_change" && manageJournal) {
      progress("Reviewing your journal request…");
      return manageJournal(words);
    }
    if (plan.action === "journal" || plan.action === "recipes") {
      progress(plan.action === "journal" ? "Checking your journal…" : "Searching recipes…");
      const result = await otherTool({
        name: plan.action === "journal" ? "search_journal" : "search_recipes",
        args: { query: plan.query },
      });
      return { facts: result };
    }
    const occasion = statedOccasion(plan.mealPeriod, words);
    let edits = plan.action === "correct" ? plan.edits : [];
    const inspecting = ["inspect", "describe"].includes(plan.action);
    if (inspecting) {
      // Once the user requests a new plate, a failed capture must never leave the old plate saveable.
      delete thread.mealLoggingDraft;
      thread.mealCaptureFailed = true;
      await remember();
      const source = image || plan.action === "inspect" ? "photo" : "description";
      if (source === "photo" && !image) progress("Taking a meal photo…", "meal_detail");
      const photo = source === "photo" ? image || (await capture()) : null;
      check();
      progress(source === "photo" ? "Looking at your meal photo…" : "Reading your meal description…", "meal_detail");
      const analysis = await request(
        "/api/live/analyze",
        { profile: thread.p, plate: words, source, photo, stream: true },
        signal,
      );
      check();
      if (!analysis.foods?.length)
        return { text: "I couldn’t identify the food. Hold the plate steady and ask me to try again." };
      draft = {
        id: crypto.randomUUID(),
        stamp: Date.now(),
        photo,
        ...(occasion && {mealPeriod:occasion}),
        foods: analysis.foods.map((f) => ({ ...f, consumed: null })),
        lastFood: null,
      };
      thread.mealLoggingDraft = draft;
      thread.mealCaptureFailed = false;
      await remember();
      // The first request can contain both a new meal and an amount already eaten.
      if (
        /\bI (?:only |just )?(?:ate|had|drank|finished|consumed)\b/i.test(words) &&
        /\b(?:\d+|half|third|quarter|some|none|all|grams?|ounces?|cups?|percent)\b/i.test(words)
      ) {
        progress("Checking your portions…", "meal_detail");
        const portions = await request(
          "/api/live/meal",
          { profile: thread.p, words, foods: draft.foods.map((f) => f.name), extractIntake: true },
          signal,
        );
        check();
        if (portions.action !== "correct")
          return { text: portions.reply || "How much of each food did you eat?" };
        edits = portions.edits;
      }
    }
    if (!inspecting && draft && occasion && draft.mealPeriod !== occasion) {
      draft.mealPeriod = occasion;
      await remember();
    }
    if (edits.length) {
      progress("Updating your portions…", "meal_detail");
      for (const edit of edits) {
        draft.foods[edit.index].consumed = {
          quantity: edit.quantity,
          unit: edit.unit,
          evidence: edit.evidence,
        };
      }
      draft.lastFood = edits.length === 1 ? edits[0].index : null;
      await remember();
    }
    const nutritionNotes = [];
    if (plan.action === "nutrition" || plan.nutrition) {
      const names = plan.query?.trim() ? [plan.query.trim()] : draft?.foods.map((f) => f.name) || [];
      if (!names.length) return { text: "Which food and amount would you like me to look up?" };
      progress("Looking up nutrition…");
      const facts = await Promise.all(
        names
          .slice(0, 8)
          .map((food) =>
            otherTool({ name: "ask_food_database", args: { food, keyword: food, amount: "100 g" } }),
          ),
      );
      if (!plan.save) return { facts: { references: facts, served: draft?.foods.map(reportedFood) || [] } };
      for (const [i, fact] of facts.entries()) {
        const nutrients = (fact.nutrients || []).filter(
          (n) => n.unit?.toLowerCase() === "kcal" || words.toLowerCase().includes(n.name.toLowerCase()),
        );
        if (fact.status !== "matched" || !nutrients.length) {
          nutritionNotes.push("I couldn’t verify nutrition for " + names[i] + ".");
          continue;
        }
        nutritionNotes.push(
          fact.reference.name +
            " has " +
            nutrients
              .slice(0, 4)
              .map((n) => n.amount + " " + n.unit + " " + n.name.toLowerCase())
              .join(", ") +
            " per 100 g.",
        );
      }
    }
    if (!draft) return { text: "Which meal would you like to log?" };
    const foods = draft.foods.map(reportedFood);
    if (plan.save || plan.action === "save") {
      check();
      const title = foods
        .map((f) => f.name)
        .join(" and ")
        .slice(0, 160);
      progress("Saving your meal…", "save_meal");
      await journal.save(draft.id, scope, draft.stamp, draft.photo, {
        title,
        reportedFoods: foods,
        ...(draft.mealPeriod && {mealPeriod:draft.mealPeriod}),
        revisePortions: true,
      });
      check();
      const saved = db.entries.find((e) => e.id === draft.id && e.p === thread.p);
      if (!saved || !storage.synced) throw Error("The journal hasn’t confirmed this meal.");
      return {
        id: saved.id,
        exact: true,
        text: [
          "Logged. " + saved.reportedFoods.map((f) => f.name + ", " + f.eaten).join(". ") + ".",
          ...nutritionNotes,
        ].join(" "),
      };
    }
    if (edits.length)
      return {
        exact: true,
        text: edits.map((e) => foods[e.index].name + ", " + foods[e.index].eaten).join(". ") + ".",
      };
    return {
      text:
        (plan.action === "describe" ? "From your description, " : "I see ") +
        foods
          .map(
            (f) =>
              f.name +
              (Number.isFinite(f.lowGrams) && Number.isFinite(f.highGrams)
                ? ", about " + grams(f.lowGrams, f.highGrams) + " served"
                : ""),
          )
          .join(", and ") +
        ".",
    };
  }
  return {
    run(words, image, progress = () => {}) {
      const pending = queue.then(() => handle(words, image, progress));
      queue = pending.catch(() => {});
      return pending;
    },
  };
}
