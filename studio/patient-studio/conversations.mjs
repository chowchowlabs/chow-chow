import {describesLeftovers} from "./meal-portions.mjs";
import { beanComparison } from "./label-foods.mjs";
import { household } from "./home-context.mjs";
import { reviewedHealthAnswer } from "./knowledge.mjs";
import { codes, analyze, shortDate, clockTime, profiles, foodsByCode } from "./journal.mjs";
const opts = (...items) => items;
export const ask = (label, intent, data = {}) => ({ label, intent, data });
const action = (label, act, data = {}) => ({ label, act, data });
const trace = action("Inspect ingredient contributions", "recipe");
export const titles = {
  shop: "Your can label",
  matched: "Your can label",
  labelGap: "Identify this food",
  memory: "Household memory",
  swap: "Comparing the beans",
  oil: "Olive oil or canola?",
  family: "Our family kitchen",
  drinks: "A drink with lunch",
  log: "Log my meal",
  een: "Packed versus eaten",
  pattern: "Bloating after lunch",
  chart: "What happened here?",
  gap: "What the records can tell us",
  mealCapture: "Log a meal",
  foodPhoto: "Ingredients in your photo",
  ingredientSwap: "Ingredient replacement",
  insight: "Your insight",
  knowledge: "Knowledge base",
  free: "Ask Chow Chow",
};
export function prepareTurn(question, kind, thread, db, data = {}) {
  const turn = reply(kind, thread, db, data);
  turn.q = question;
  if (kind === "knowledge") return turn;
  const guidance = reviewedHealthAnswer(question);
  if (guidance) Object.assign(turn, { text: guidance.text, ids: [], choices: [], visual: "", catalogSources: guidance.sources });
  else {
    const memory = household(db, thread.p);
    if (kind !== "memory" && memory.enabled && memory.text.trim()) turn.householdMemory = memory.text;
    if (kind === "free") turn.choices.unshift({ label: "Log a meal", act: "new-meal" });
  }
  if (kind === "file") {
    turn.text = "File attached. You can download it from this conversation.";
    turn.choices = [];
  }
  return turn;
}
export const correctsMeal = question => /^(?:actually\b|correction\b|(?:no[, ]+)?it was\b|make (?:it|that)\b|change\b|remove\b|add\b|I meant\b|at \d|\d|half\b)/i.test(question.trim());

const explicitKnowledge = /\b(?:knowledge[ -]?base|knowledge (?:library|and sources)|reviewed (?:guidance|articles?)|what (?:does|do) (?:the |your )?(?:guidance|articles?|sources?) say)\b/i;
export function composerTask(question, previous, {photo = false, insights = false, recipe = false} = {}) {
  const q = question.trim();
  const request = q.replace(/^(?:(?:please|hey)[ ,]+|(?:can|could|would) you\s+)+/i, "");
  if (previous?.mealDraft?.version === 2 && !previous.savedEntryId && !previous.superseded &&
      !/^(?:find|search|show me|what did I log|compare|why|does|can I|should I)\b/i.test(q) && !explicitKnowledge.test(q)) return "mealCapture";
  if (photo && (!q || describesLeftovers(q))) return "mealCapture";
  const mealLabel = /^(?:breakfast|lunch|dinner|snack)\s*[:–-]\s*\S/i;
  const mealStatement = /^(?:for (?:breakfast|lunch|dinner|a snack)[ ,]+)?(?:I (?:just |also )?(?:ate|had|drank|finished)|just (?:ate|had))\b/i;
  const mealRequest = /^(?:log|record|track)\b|^(?:add|save)\b.*\b(?:meal|breakfast|lunch|dinner|snack|journal|food log)\b/i;
  if (mealRequest.test(request) || mealStatement.test(q) || mealLabel.test(q) ||
      (previous?.kind === "mealCapture" && !previous.savedEntryId && correctsMeal(q))) return "mealCapture";
  const detailReply = !/\?|^(?:what|how|why|who|when|find|show|explain|replace|suggest|recommend|can|could|should|please)\b/i.test(q);
  if (previous?.kind === "mealCapture" && previous.needsMealDetails && detailReply) return "mealCapture";
  if (photo && !/\b(?:chart|graph|screenshot|nutrition facts|barcode)\b/i.test(q)) return "foodPhoto";

  if (explicitKnowledge.test(q)) return "knowledge";

  // Explicit topic changes outrank a previous food or insight discussion.
  if (/\b(?:find|recommend|show|suggest)\b.*\b(?:recipes?|dishes|dinner|breakfast|lunch)\b/i.test(q) &&
      !/\b(?:replacement|alternative|substitute|swap)\b/i.test(q)) return null;
  const changeIngredient = /\b(?:replacement|replace|substitut\w*|swap|alternative to)\b/i.test(q) ||
    (/\binstead\b/i.test(q) && /\b(?:use|try|buy|what|could|can)\b/i.test(q));
  if (changeIngredient) return "ingredientSwap";
  const followsSwap = (previous?.kind === "ingredientSwap" && detailReply) || (previous?.kind === "ingredientSwap" &&
      /^(?:how much|how (?:do|would)|which|why|would|can I|what (?:if|about))/i.test(q));
  if (/\binsights?\b/i.test(q)) return "insight";
  const journalQuestion = /\b(?:my|our|the|last|yesterday.s|today.s) (?:journal|entries|logs?|chart|trend|symptoms?)\b|\b(?:did (?:I|we)|I logged|household memory)\b/i.test(q);
  const aboutFood = ["mealCapture","foodPhoto","foodQuestion","ingredientSwap"].includes(previous?.kind) &&
    /\b(?:this|that|my|the) (?:dish|meal|bowl|plate|recipe|photo|lunch|breakfast|dinner)\b/i.test(q);
  if (!recipe && !aboutFood && !journalQuestion && /\b(?:co?eliac|(?:crohn|chron)(?:['’]?s)?|IBD|triticale|gluten|oats? (?:labels?|packag(?:e|ing))|(?:packag(?:e|ing)|label) of oats|cross[- ](?:contact|contamination)|choking hazards?|school (?:lunch|meals?)|(?:intestinal|bowel) (?:narrowing|stricture)|exclusive enteral nutrition|EEN|CDED|exclusion diet|food[- ]composition index)\b/i.test(q)) return "knowledge";
  if (followsSwap) return "ingredientSwap";
  if (insights) return "insight";
  if (previous?.kind === "knowledge" && !journalQuestion) return "knowledge";
  if (/\b(?:identify|list|what are|what were|which)\b.*\bingredients?\b/i.test(q) ||
      (["foodPhoto","mealCapture","ingredientSwap","foodQuestion"].includes(previous?.kind) &&
       /^(?:how|what|which|why|does|did|is|are|was|were|can|could|would|and)\b/i.test(q))) return "foodQuestion";
  return null;
}
export function findIntent(q, thread, profile) {
  const s = q.toLowerCase();
  if (
    /what.*(remember|memory)|household (memory|memories)|what do you know about (us|my household)/.test(
      s,
    )
  )
    return "memory";
  if (
    /cross[ -]?(?:contaminat|contact)|shared (?:pan|equipment)|(?:safe|safety).*celiac/i.test(
      s,
    )
  )
    return "outsideScope";
  if (/\bi ate\b|log (my |this )?(meal|plate)|before.and.after/i.test(s))
    return "log";
  if (
    /school|weekend|adherence/.test(s) &&
    (thread?.p === "leo" || profile === "leo")
  )
    return "formulaHistory";
  if (/formula|\been\b|reintroduc/.test(s)) return "een";
  if (/will .*affect|bloat|feel better|symptom|hurt/.test(s)) return "pattern";
  if (/what happened|this point|this chart|this range/.test(s)) return "chart";
  if (thread?.messages.at(-1)?.data?.base && /why|calculat|source/.test(s))
    return "canSource";
  if (
    thread?.messages.some((m) => m.data?.base) &&
    /lower|another option|alternative/.test(s)
  )
    return "swap";
  if (/contribut|usda|calculated|ingredient breakdown/.test(s))
    return "evidence";
  if (/olive|canola|oil|dressing/.test(s)) return "oil";
  const asksForAlternative = /\binstead\b/.test(s) &&
    (/\b(use|try|substitute|replace|ingredient|buy)\b/.test(s) || /\?$/.test(s));
  if (/substitut|swap|white bean|black bean/.test(s) || asksForAlternative)
    return thread?.topic === "family"
      ? "family"
      : thread?.topic === "oil"
        ? "oil"
        : "swap";
  if (/drink|beverage|juice|water|sugar/.test(s)) return "drinks";
  if (
    /idli|dosa|sambar|sundal|vegetarian|budget|mediterranean|family meal/.test(
      s,
    )
  )
    return "family";
  if (/\blog\b|calorie|portion|\bate\b|half|plate|before|after photo/.test(s))
    return "log";
  if (/index|can of|label|shop|grocery|chickpea|score/.test(s))
    return thread?.entryId ? "evidence" : "shop";
  if (/save.*(next time|variation|draft)/.test(s) && thread)
    return "keepVariation";
  if (
    /how much|same amount/.test(s) &&
    thread &&
    ["shop", "swap", "oil"].includes(thread.topic)
  )
    return "swapAmount";
  if (/how much|why|source|here|compare|other one/.test(s) && thread)
    return thread.messages.at(-1)?.kind || thread.topic;
  return "free";
}
export function reply(kind, thread, db, data = {}) {
  const p = thread.p;
  const entries = db.entries.filter((e) => e.p === p);
  const sources = entries.filter(
    (e) => e.date >= thread.start && e.date <= thread.end,
  );
  const meal = entries.find((e) => e.id === thread.entryId);
  const settings = household(db, p);
  const memory = settings.enabled ? settings.text : "";
  const priorFood = [...(thread.messages || [])]
    .reverse()
    .find((m) => m.data?.base?.code || m.data?.code);
  const code = Number(
    data.code ||
      priorFood?.data.base?.code ||
      priorFood?.data.code ||
      codes.chickpeas,
  );
  const result = {
    kind,
    text: "",
    ids: [],
    choices: [],
    visual: "",
    data: {},
    stamp: Date.now(),
  };
  const set = (text, choices = [], visual = "", ids = [], extra = {}) =>
    Object.assign(result, { text, choices, visual, ids, data: extra });
  switch (kind) {
    case "knowledge":
      return set("The knowledge base could not be reached. Please try again.");
    case "mealCapture":
      return set("Describe the food and how much you had. You can also enter the meal yourself.", [action("Enter meal", "new-meal")]);
    case "foodQuestion":
      return set("I couldn’t answer that food question. Try again with the name of the meal or ingredient.");
    case "foodPhoto":
      return set("I couldn’t read this photo. Try a clearer photo or type the foods you can see.");
    case "ingredientSwap":
      return set("Which ingredient are you replacing, and what are you making?");
    case "insight":
      return set(thread.insights?.length === 1 ? thread.insights[0].summary : "Open an insight to see its figures and the journal entries behind it.");
    case "memory":
      return set(
        memory
          ? memory
          : "Household notes are empty or switched off for this journal.",
        [action("Edit household memory", "settings")],
      );
    case "shop":
    case "matched":
    case "swap": {
      const comparison = beanComparison(code, memory, data.alternativeCode);
      if (!comparison) {
        return set(
          "This is the composition estimate for the USDA food you selected.",
          [action("Choose another food", "match-label")],
          "rank",
          [],
          {
            code,
            band: analyze([[code, 100]]).band,
            name: foodsByCode.get(code)?.name || "Reference food",
          },
        );
      }
      const { base, alternative } = comparison;
      const texture =
        alternative.name === "Lentils"
          ? "Canned lentils work in the same bowl and have a softer texture."
          : alternative.name +
            " can replace the same drained weight in a bowl.";
      const intro = comparison.preferred
        ? texture + " This swap uses your household preference."
        : texture;
      const recipe =
        alternative.name === "White beans"
          ? "White bean bowl"
          : (alternative.name === "Lentils"
              ? "Lentil"
              : alternative.name.replace(/ beans$/, " bean")) + " bowl";
      return set(
        intro,
        [
          ask("Why this estimate?", "canSource", { code }),
          action("Save " + alternative.name.toLowerCase() + " swap", "draft", {
            recipe,
            beanCode: alternative.code,
          }),
          action("Change food match", "match-label"),
        ],
        "scan",
        [],
        comparison,
      );
    }
    case "canSource": {
      const name = foodsByCode.get(code)?.name;
      return set(
        "The model compares the matched food per 100 g with 3,318 reference foods. The displayed band rounds its rank to five points. It describes food composition.",
        [
          ask("Compare a substitute", "swap", { code }),
          action("Change food match", "match-label"),
        ],
        "rank",
        [],
        { name, band: analyze([[code, 100]]).band, code },
      );
    }
    case "labelGap":
      return set(
        "I need a food match to estimate the composition of this item. Check the label, then choose the closest reference food.",
        [
          action("Choose a food match", "match-label"),
          ask("Use the sample chickpea label", "shop"),
        ],
        "gap",
      );
    case "oil":
      return set(
        "For one teaspoon (4.5 g) in the recipe, here is each oil’s contribution to the food model. Both work for cooking. Use the flavor and the oil you have at home to choose.",
        [
          action("Use olive oil", "draft", {
            recipe: "Rice bowl with olive oil",
          }),
          action("Use canola oil", "draft", {
            recipe: "Rice bowl with canola oil",
          }),
          ask("What about the dressing?", "dressing"),
        ],
        "oil",
        [],
        {
          rows: [
            ["Olive oil", analyze([[codes.olive, 4.5]]).rank.portionRaw],
            ["Canola oil", analyze([[codes.canola, 4.5]]).rank.portionRaw],
          ],
        },
      );
    case "dressing":
      return set(
        "For a tangy onion-free dressing, try lemon and olive oil. For a creamy version, try plain yogurt and lemon if dairy fits your preferences.",
        [
          action("Save lemon dressing", "draft", {
            recipe: "Bowl with lemon dressing",
          }),
          ask("Compare oils", "oil"),
        ],
      );
    case "family":
      return set(
        "Your family already makes idli, rice and rasam. Choose one change that fits the kitchen this week. A small change is easier to try for one meal.",
        [
          action("Idli with vegetable sambar", "draft", {
            recipe: "Idli with vegetable sambar",
          }),
          action("Rice, rasam and keerai kootu", "draft", {
            recipe: "Rice, rasam and keerai kootu",
          }),
          action("Sundal as a snack", "draft", { recipe: "Sundal snack" }),
          ask("What have we tried?", "familyHistory"),
        ],
        "",
        [],
        { detail: memory || "Try one variation at your next family meal." },
      );
    case "familyHistory": {
      const logs = sources.filter((e) => e.draftId);
      return set(
        logs.length
          ? "These saved variations were subsequently logged as eaten. Open a meal to record what made it easy or difficult."
          : "Your chosen variations are in Recipe drafts. Once you log one as eaten, it will appear here for your dietitian visit.",
        [action("Open recipe drafts", "drafts")],
        "adoption",
        logs.map((e) => e.id),
        {
          planned: db.drafts.filter((d) => d.p === p).length,
          logged: logs.length,
          scored: logs.filter((e) => e.rows && !e.unmatched?.length).length,
        },
      );
    }
    case "drinks":
      return set(
        "The fictional labels list 10 g of sugar and 42 kcal per 100 mL for juice. The sparkling water label lists zero for both. Choose the amount you expect to drink to compare like portions.",
        [action("Log this drink", "drink-log")],
        "drinks",
        [],
        { ml: 250 },
      );
    case "log":
      return set(
        "Start with the amount served. Add a before and after photo if you have them, then confirm how much you ate and drank. The calorie estimate follows your portion.",
        [action("Review my plate", "log-form")],
        "",
      );
    case "een":
      return set(
        "The sample lunch includes a packed formula bottle. How much did " +
          (db.profiles?.leo || profiles.leo.name) + " actually drink at school?",
        ["All", "Half", "None", "Unknown"].map((value) =>
          ask(value, "formulaAnswer", { value }),
        ),
        "",
        [],
        { detail: profiles.leo.detail },
      );
    case "formulaAnswer": {
      const value = data.value || "Unknown";
      return set(
        "Lunch check-in: " +
          (value === "Unknown"
            ? "amount unknown"
            : value.toLowerCase() + " of the bottle") +
          ". You can add a note about what happened at school.",
        [
          action("Save lunch check-in", "save-formula", { value }),
          ask("Compare school and weekend", "formulaHistory"),
        ],
        "",
      );
    }
    case "formulaHistory": {
      const logs = sources.filter((e) => e.formula);
      const rows = [true, false].map((school) => {
        const a = logs.filter((e) => e.school === school);
        return [
          school ? "School lunches" : "Weekend lunches",
          ...["All", "Half", "None", "Unknown"].map(
            (v) => a.filter((e) => e.formula === v).length,
          ),
        ];
      });
      return set(
        "These are lunch-bottle check-ins. The daily plan includes two bottles, so the lunch record alone gives a partial view.",
        [],
        "formula",
        logs.map((e) => e.id),
        { rows },
      );
    }
    case "chart": {
      if (!meal) return reply("pattern", thread, db);
      const related = entries.filter((e) => e.meal === meal.id);
      const rank =
        meal.rows && !meal.unmatched?.length ? analyze(meal.rows).rank : null;
      return set(
        "At " +
          clockTime(meal.time) +
          " on " +
          shortDate(meal.date) +
          ", you logged " +
          meal.title +
          ". " +
          (rank
            ? "Its composition rank of " +
              Math.round(rank.rank) +
              " comes from the matched ingredients. "
            : "") +
          (related.length
            ? "At " +
              clockTime(related[0].time) +
              " you recorded " +
              related[0].title.toLowerCase() +
              ". These records establish timing."
            : "There is no linked symptom check-in for this meal."),
        meal.rows ? [trace] : [],
        "",
        [meal.id, ...related.map((e) => e.id)],
      );
    }
    case "pattern": {
      const logs = sources.filter((e) => e.familyMeal);
      const eligible = logs.map((e) => ({
        e,
        s: sources.find((s) => s.meal === e.id && s.date === e.date),
      }));
      const rows = ["Chickpea bowls", "Other bowls"].map((name, i) => {
        const group = eligible.filter(
          ({ e }) =>
            Boolean(e.rows?.some(([c]) => c === codes.chickpeas)) === (i === 0),
        );
        return [
          name,
          group.filter((x) => x.s?.title === "Bloating").length,
          group.filter((x) => x.s).length,
          group.filter((x) => !x.s).length,
        ];
      });
      const ids = eligible.flatMap((x) => [x.e.id, ...(x.s ? [x.s.id] : [])]);
      return set(
        ids.length
          ? "These counts pair grain-bowl lunches with that evening’s check-in. Other ingredients varied, and this history is too limited to predict how the next bowl will feel."
          : "There are no paired grain-bowl lunches and evening check-ins for this person in the selected dates.",
        [action("Open the chart", "open-chart")],
        ids.length ? "pattern" : "gap",
        ids,
        { rows },
      );
    }
    case "evidence":
      return set(
        meal?.rows
          ? "Trace each ingredient’s signed raw points for the amount eaten. The recipe rank uses the combined composition per 100 g."
          : "Pick a logged recipe to inspect its ingredients and USDA matches.",
        [meal?.rows ? trace : action("Open Trends", "timeline")],
        "",
        meal ? [meal.id] : [],
      );
    case "swapAmount":
      if (priorFood?.data?.base && thread.topic !== "oil") {
        const { base, alternative } = priorFood.data;
        return set(
          "Start with the same drained weight of " +
            alternative.name.toLowerCase() +
            " as " +
            base.name.toLowerCase() +
            ". For example, use 90 g in place of 90 g.",
          [ask("See comparison", "swap", { code: base.code })],
        );
      }
      return set(
        thread.topic === "oil"
          ? "Keep the oil comparison at one teaspoon (4.5 g) per serving. The raw model points scale with the amount you use."
          : "For the sample bowl, start with the same drained weight: 90 g of white beans in place of 90 g of chickpeas. You can adjust the amount in the recipe evidence view.",
        [
          action("Save variation", "draft", {
            recipe:
              thread.topic === "oil"
                ? "Rice bowl with olive oil"
                : "White bean bowl",
          }),
        ],
      );
    case "keepVariation":
      if (priorFood?.data?.base && thread.topic !== "oil")
        return reply("swap", thread, db, { code: priorFood.data.base.code });
      return set(
        "Keep the proposed change in your recipe drafts. When you cook it, you can log how much you actually ate.",
        [
          action("Keep recipe draft", "draft", {
            recipe:
              thread.topic === "oil"
                ? "Rice bowl with olive oil"
                : thread.topic === "family"
                  ? "Idli with vegetable sambar"
                  : "White bean bowl",
          }),
        ],
      );
    case "imageContext":
      return set(
        "Which journal record goes with your screenshot? Choosing one gives me the date and source entries to explain the view.",
        [action("Link a journal record", "link-view")],
      );
    case "record":
      return set(
        meal
          ? "You recorded " +
              meal.title +
              " on " +
              shortDate(meal.date) +
              " at " +
              clockTime(meal.time) +
              "." +
              (meal.notes ? " " + meal.notes : "")
          : "Select an entry to ask about it.",
        [],
        "",
        meal ? [meal.id] : [],
      );
    case "profileExample": {
      const name = db.profiles?.leo || profiles.leo.name;
      return set(
        "This example uses " + name + "’s fictional care plan. Open their journal to explore the question with the right context.",
        [
          action("Open " + name + "’s example", "scenario", {
            id: "een",
          }),
        ],
      );
    }
    case "measurement":
      return set(
        meal
          ? meal.title +
              " was recorded as " +
              meal.value +
              " " +
              meal.unit +
              " on " +
              shortDate(meal.date) +
              ". Source: " +
              meal.source +
              "."
          : "Open a measurement to inspect its source.",
        [],
        "",
        meal ? [meal.id] : [],
      );
    case "outsideScope":
      return set(
        "I can help you compare ingredients and review your journal.",
        [ask("Compare a food", "shop")],
      );
    default:
      return set(
        "Which part would you like to explore? I can walk through food choices, meal logging, or patterns in this sample journal.",
        [
          ask("Compare a food", "shop"),
          ask("Review my meal", "log"),
          ask("Look at my records", p === "leo" ? "formulaHistory" : "pattern"),
        ],
      );
  }
}
