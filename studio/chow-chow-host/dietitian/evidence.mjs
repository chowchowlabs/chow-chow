import { analyze, foodsByCode } from "../../patient-studio/journal.mjs";
import { version as catalogVersion } from "../../web/inflammation/model.mjs";
import { validDate } from "../../web/records.mjs";

const study = "https://pmc.ncbi.nlm.nih.gov/articles/PMC12302825/";
const composition = "USDA FNDDS 2017–18 · " + catalogVersion;
const rounded = (value) => Number(value.toFixed(1));
const mean = (values) =>
  rounded(values.reduce((a, b) => a + b, 0) / values.length);
const stamp = (entry) => entry.date + "T" + (entry.time || "00:00");
const safeLabel = (value) =>
  typeof value === "string" && value.length > 0 && value.length <= 160;
const positive = (n) => Number.isFinite(n) && n > 0;
const validTime = (time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
function groups(items, key) {
  const result = new Map();
  for (const item of items) {
    const k = key(item);
    if (!result.has(k)) result.set(k, []);
    result.get(k).push(item);
  }
  return result;
}
function period(entry) {
  if (["breakfast","lunch","dinner","snack"].includes(entry.mealPeriod)) return entry.mealPeriod;
  if (!validTime(entry.time)) return null;
  return entry.time < "04:00"
    ? "overnight"
    : entry.time < "10:30"
      ? "breakfast"
      : entry.time < "15:30"
        ? "lunch"
        : "dinner";
}
export function portion(meal) {
  if (
    !Array.isArray(meal?.rows) ||
    !meal.rows.length ||
    meal.unmatched?.length ||
    !meal.rows.every(
      (row) =>
        Array.isArray(row) && foodsByCode.has(row[0]) && positive(row[1]),
    )
  )
    return null;
  const result = analyze(meal.rows);
  if (!result.rank) return null;
  return {
    protein: rounded(result.result.nutrients.protein[0]),
    band: result.band.join("–"),
  };
}
function card(kind, subject, title, summary, entries, questions, extra = {}) {
  return {
    key: JSON.stringify([kind, subject]),
    kind,
    title,
    summary,
    evidenceIds: [...new Set(entries.map((e) => e.id))],
    questions,
    ...extra,
  };
}

// Compare ingredient amounts that this person has actually eaten at this meal.
// Prefer the observed portion change with the greatest estimated protein gain.
function familiarAddition(base, measured, avoid) {
  const amounts = (rows) => {
    const sums = new Map();
    for (const [code, grams] of rows)
      sums.set(code, (sums.get(code) || 0) + grams);
    return sums;
  };
  const original = amounts(base.rows);
  let best;
  for (const meal of measured) {
    for (const [code, total] of amounts(meal.rows)) {
      if (!original.has(code) || avoid.has(code)) continue;
      const grams = rounded(total - original.get(code));
      if (grams <= 0) continue;
      const gain = portion({ rows: [[code, grams]] }).protein;
      if (gain > (best?.gain ?? 0)) best = { code, grams, gain, meal };
    }
  }
  return best;
}

function recipeInsights(records, meals) {
  const cards = [];
  // Most recent explicit target replaces older goals in the same meal period.
  const goals = groups(
    records.filter((e) => e.type === "Goal" && e.nutrient === "protein"),
    (e) => e.mealPeriod,
  );
  for (const [when, list] of goals) {
    const goal = list.at(-1);
    if (!positive(goal.targetGrams) || goal.active === false) continue;
    const measured = meals.filter(
      (e) => period(e) === when && e.date >= goal.date && portion(e),
    );
    if (measured.length < 2) continue;
    const met = measured.filter(
      (e) => portion(e).protein >= goal.targetGrams,
    ).length;
    const average = mean(measured.map((e) => portion(e).protein));
    cards.push(
      card(
        "goal",
        when,
        "Protein at " + when,
        `Of ${measured.length} logged ${when} portions with estimates, ${met} reached your ${goal.targetGrams} g protein target. The average was ${average} g.`,
        [goal, ...measured],
        ["Which meals met my target?", "Which portions went into the average?"],
        {
          reference: composition,
          calculation: "Estimated protein per logged portion: " + measured.map(e => e.date + " " + e.title + " " + portion(e).protein + " g").join(", ") + ".",
          visual: {
            average,
            target: goal.targetGrams,
            met,
            count: measured.length,
            period: when,
          },
        },
      ),
    );
    const usual = [...groups(measured, (e) => e.title).values()].sort(
      (a, b) => b.length - a.length,
    )[0];
    const base = usual.at(-1);
    const avoid = new Set(
      Array.isArray(goal.excludedFoodCodes) ? goal.excludedFoodCodes : [],
    );
    const add = goal.addition || familiarAddition(base, measured, avoid);
    if (avoid.has(add?.code)) continue;
    if (usual.length < 2 || !foodsByCode.has(add?.code) || !positive(add.grams))
      continue;
    const before = portion(base).protein;
    const after = portion({
      rows: [...base.rows, [add.code, add.grams]],
    }).protein;
    if (after <= before || before >= goal.targetGrams) continue;
    cards.push(
      card(
        "usual-meal",
        goal.id,
        "A protein option for " + base.title,
        `Using the portion logged on ${base.date}, adding ${goal.addition ? "your selected " : ""}${add.grams} g of ${foodsByCode.get(add.code).name} changes estimated protein from ${before} to ${after} g. You logged this meal ${usual.length} times.${add.meal ? " The comparison uses an ingredient amount from your " + add.meal.date + " meal record." : ""}`,
        [goal, ...usual, ...(add.meal ? [add.meal] : [])],
        ["Compare the two portions", "Show my usual recipe"],
        {
          reference: composition,
          visual: {
            meal: base.title,
            rows: [...base.rows, [add.code, add.grams]],
            ingredient: foodsByCode.get(add.code).name.split(",")[0],
            grams: add.grams,
            before,
            after,
          },
        },
      ),
    );
  }
  for (const request of records.filter((e) => e.type === "Recipe comparison")) {
    const base = meals.find((e) => e.id === request.baseMealId);
    const before = portion(base);
    if (
      !before ||
      !positive(request.grams) ||
      !foodsByCode.has(request.ingredient) ||
      !base.rows.some(([code]) => code === request.replaceCode)
    )
      continue;
    const addition = [request.ingredient, request.grams];
    const added = portion({ rows: [...base.rows, addition] });
    const swapped = portion({
      rows: [
        ...base.rows.filter(([code]) => code !== request.replaceCode),
        addition,
      ],
    });
    const name = foodsByCode.get(request.ingredient).name;
    cards.push(
      card(
        "recipe-comparison",
        request.id,
        request.title,
        `Your logged portion has ${before.protein} g protein and a food composition rank of ${before.band} per 100 g. Adding ${request.grams} g of ${name} gives ${added.protein} g and rank ${added.band}. Replacing the ${foodsByCode.get(request.replaceCode).name} with that amount gives ${swapped.protein} g and rank ${swapped.band}.`,
        [request, base],
        ["Compare adding and replacing", "See the original portion"],
        {
          reference: composition,
          visual: {
            ingredient: name.split(",")[0],
            grams: request.grams,
            before,
            added,
            swapped,
          },
        },
      ),
    );
  }
  for (const follow of records.filter(
    (e) => e.type === "Follow-up" && safeLabel(e.variationId),
  )) {
    const tries = meals.filter(
      (e) => e.draftId === follow.variationId && stamp(e) >= stamp(follow),
    );
    if (!tries.length) continue;
    const estimated = tries.map(portion).filter(Boolean);
    const base = meals.find((e) => e.id === follow.baseMealId);
    const baseline = portion(base);
    const detail = estimated.length
      ? ` Estimated protein averaged ${mean(estimated.map((e) => e.protein))} g across ${estimated.length} measured portions.`
      : "";
    cards.push(
      card(
        "follow-up",
        follow.id,
        follow.title,
        `You logged the chosen variation ${tries.length} times since ${follow.date}.${detail}${baseline ? " The original logged portion had " + baseline.protein + " g." : ""}`,
        [follow, ...(base ? [base] : []), ...tries],
        ["Which meals used the variation?", "Review the original portion"],
        {
          reference: composition,
          visual: {
            count: tries.length,
            average: estimated.length
              ? mean(estimated.map((e) => e.protein))
              : null,
            before: baseline?.protein ?? null,
          },
        },
      ),
    );
  }
  return cards;
}

// A retrospective answer is recorded when given and linked to the evening it describes.
export function bloatingCheckIn(meal, entries) {
  if (!meal) return null;
  const linked = entries.filter(
    (e) =>
      e.meal === meal.id &&
      e.p === meal.p &&
      validTime(e.time) &&
      (e.aboutDate
        ? e.aboutDate === meal.date && e.date >= meal.date
        : e.date === meal.date && e.time >= meal.time),
  );
  return (
    linked.findLast(
      (e) =>
        e.type === "Symptom" &&
        ["bloating", "no bloating"].includes(e.title?.toLowerCase()),
    ) ??
    linked.findLast(
      (e) => e.type === "Check-in" && e.bloatingRecall === "unsure",
    ) ??
    null
  );
}

export function insightIntent(finding) {
  if (finding.kind === "missing-detail") return "question";
  if (
    ["usual-meal", "recipe-comparison"].includes(finding.kind) ||
    (finding.kind === "goal" &&
      finding.visual?.average < finding.visual?.target)
  )
    return "opportunity";
  return "pattern";
}

function pairedInsights(records, meals, through) {
  const cards = [];
  const checks = groups(
    records.filter(
      (e) => e.meal && (e.type === "Symptom" || e.type === "Check-in"),
    ),
    (e) => e.meal,
  );
  const lunches = meals.filter((e) => period(e) === "lunch" && !e.formula);
  const pairs = lunches.map((meal) => {
    const response = bloatingCheckIn(meal, checks.get(meal.id) ?? []);
    return {
      meal,
      response,
      check: response?.type === "Symptom" ? response : null,
    };
  });
  const evidence = (items) =>
    items.flatMap(({ meal, response }) =>
      response ? [meal, response] : [meal],
    );
  const bloated = (pair) => pair.check?.title.toLowerCase() === "bloating";
  const describe = (list) => {
    const rated = list.filter((p) => p.check).length;
    const unknown = list.filter(p => p.response && !p.check).length;
    const missing = list.filter(p => !p.response).length;
    return `${list[0].meal.title} had bloating at ${list.filter(bloated).length} of ${rated} linked check-ins, with ${missing} missing${unknown ? " and " + unknown + " unsure" : ""}.`;
  };
  const repeated = [...groups(pairs, (p) => p.meal.title).values()]
    .filter((list) => list.filter((p) => p.check).length >= 2)
    .sort((a, b) => b.length - a.length);
  if (repeated.length >= 2) {
    const two = repeated
      .slice(0, 2)
      .sort((a, b) => a[0].meal.title.localeCompare(b[0].meal.title));
    cards.push(
      card(
        "symptom-pattern",
        two.map((list) => list[0].meal.title),
        "Bloating after two familiar lunches",
        two.map(describe).join(" ") +
          " These small counts show reported timing. Ingredients and other circumstances may vary.",
        evidence(two.flat()),
        ["Which evenings had check-ins?", "Compare the meals on those days"],
        {
          visual: {
            groups: two.map((list) => ({
              label: list[0].meal.title,
              count: list.filter(bloated).length,
              rated: list.filter((p) => p.check).length,
              missing: list.filter((p) => !p.response).length,
            })),
          },
        },
      ),
    );
  }
  for (const group of repeated) {
    const comfortable = group.filter((p) => p.check && !bloated(p)).length;
    const rated = group.filter((p) => p.check).length;
    if (comfortable < 2 || comfortable <= rated / 2) continue;
    cards.push(
      card(
        "comfortable-meal",
        group[0].meal.title,
        "Comfortable evenings after " + group[0].meal.title,
        `You reported no bloating at ${comfortable} of ${rated} linked check-ins. ${group.length - rated} ${group.length - rated === 1 ? "lunch had" : "lunches had"} no bloating rating.`,
        evidence(group),
        ["See the comfortable evenings", "Review the other check-ins"],
        {
          visual: {
            meal: group[0].meal.title,
            comfortable,
            rated,
            missing: group.filter(p => !p.response).length,
          },
        },
      ),
    );
  }
  const hasRatedLunch = pairs.some((pair) => pair.check);
  const missing = pairs.filter(
    (p) =>
      !p.response &&
      p.meal.date < through &&
      (hasRatedLunch || p.meal.familyMeal),
  );
  if (missing.length) {
    const last = missing.at(-1).meal;
    cards.push(
      card(
        "missing-detail",
        last.id,
        "An evening check-in would complete this pair",
        `Your ${last.title} on ${last.date} has no linked bloating check-in. If you remember that evening, how did you feel?`,
        [last],
        ["Open that lunch", "Which lunches have check-ins?"],
        { visual: { meal: last.title, date: last.date } },
      ),
    );
  }
  const sleep = groups(
    records.filter(
      (e) =>
        e.metric === "sleep" &&
        ["h", "min"].includes(e.unit) &&
        positive(e.value),
    ),
    (e) => e.date,
  );
  const matched = pairs
    .filter((p) => p.check)
    .flatMap((p) => {
      const night = sleep
        .get(p.meal.date)
        ?.findLast((e) => validTime(e.time) && e.time <= p.meal.time);
      const hours =
        night && (night.unit === "min" ? night.value / 60 : night.value);
      return hours > 0 && hours <= 24 ? [{ ...p, night, hours }] : [];
    });
  const withSymptoms = matched.filter(bloated),
    without = matched.filter((p) => !bloated(p));
  if (withSymptoms.length >= 2 && without.length >= 2)
    cards.push(
      card(
        "sleep-context",
        "lunch",
        "Sleep recorded before lunch",
        `Average recorded sleep was ${mean(withSymptoms.map((p) => p.hours))} h for ${withSymptoms.length} lunches followed by bloating and ${mean(without.map((p) => p.hours))} h for ${without.length} followed by no bloating. Only lunches with both records are included.`,
        [...evidence(matched), ...matched.map((p) => p.night)],
        ["See the paired days", "Compare the lunch portions"],
        {
          visual: {
            with: mean(withSymptoms.map((p) => p.hours)),
            without: mean(without.map((p) => p.hours)),
          },
        },
      ),
    );
  return cards;
}

export function collectEvidence(state, profile, through, cutoff = "23:59") {
  if (!validDate(through)) throw Error("Invalid review date");
  const since = new Date(Date.parse(through) - 27 * 86400000)
    .toISOString()
    .slice(0, 10);
  const history = (state.entries || [])
    .filter(
      (e) =>
        e?.p === profile &&
        safeLabel(e.id) &&
        safeLabel(e.title) &&
        validDate(e.date) &&
        (e.date < through ||
          (e.date === through && (!validTime(e.time) || e.time <= cutoff))),
    )
    .sort(
      (a, b) => stamp(a).localeCompare(stamp(b)) || a.id.localeCompare(b.id),
    );
  const records = history.filter((e) => e.date >= since);
  // Goals and chosen changes persist beyond the rolling observation period.
  const plans = history.filter(
    (e) => e.date < since && ["Goal", "Follow-up"].includes(e.type),
  );
  const meals = records.filter((e) => e.type === "Meal");
  const cards = [
    ...recipeInsights([...plans, ...records], meals),
    ...pairedInsights(records, meals, through),
  ];
  const formula = meals.filter(
    (e) =>
      typeof e.school === "boolean" &&
      ["All", "Half", "None", "Unknown"].includes(e.formula),
  );
  if (formula.some((e) => e.school) && formula.some((e) => !e.school)) {
    const locations = [true, false].map((school) => {
      const counts = { All: 0, Half: 0, None: 0, Unknown: 0 };
      for (const entry of formula) {
        if (entry.school === school) counts[entry.formula]++;
      }
      return { label: school ? "School" : "Home", counts };
    });
    cards.push(
      card(
        "care-plan",
        "formula",
        "Formula recorded at school and home",
        locations
          .map(
            ({ label, counts }) =>
              `${label} had ${counts.All} full, ${counts.Half} half, ${counts.None} none, and ${counts.Unknown} unknown.`,
          )
          .join(" "),
        formula,
        ["Review school lunches", "Which entries have unknown intake?"],
        { visual: { groups: locations } },
      ),
    );
  }
  const prep = records.filter(
    (e) => e.type === "Preparation" && e.sharedEquipment === true,
  );
  if (prep.length)
    cards.push(
      card(
        "preparation",
        "shared",
        "Shared equipment in your prep notes",
        `Shared equipment was recorded on ${prep.length} occasions. Most recent note on ${prep.at(-1).date}: ${prep.at(-1).title}. The notes document equipment use.`,
        prep,
        ["Review the original prep notes", "What was recorded most recently?"],
        { visual: { count: prep.length, recent: prep.at(-1).title } },
      ),
    );
  const labs = history.filter(
    (e) =>
      e.type === "Measurement" &&
      (e.metric === "lab" ||
        (!e.metric && /^(crp|fecal calprotectin)$/i.test(e.title))) &&
      Number.isFinite(e.value) &&
      safeLabel(e.unit),
  );
  for (const [key, list] of groups(labs, (e) =>
    JSON.stringify([e.title.toLowerCase(), e.unit]),
  )) {
    if (list.at(-1).date < since) continue;
    const recent = list.slice(-2);
    cards.push(
      card(
        "lab-review",
        key,
        list.at(-1).title + " for your next visit",
        recent.map((e) => `${e.date}: ${e.value} ${e.unit}`).join(". ") +
          ". Keep the collection dates with your visit question.",
        recent,
        [
          "Compare the collection dates",
          "What question should I bring to my visit?",
        ],
      ),
    );
  }
  const questions = records.filter(
    (e) => e.type === "Question" && /food inflammation index/i.test(e.title),
  );
  if (questions.length)
    cards.push(
      card(
        "research",
        "food-index",
        "How researchers calculated the food index",
        "Wang and colleagues scored foods using their components. The study describes food composition. Your logged portion and your symptom check-ins answer different questions.",
        questions,
        ["What did the study measure?", "How is my logged portion scored?"],
        { reference: study },
      ),
    );
  return { since, through, cards };
}
