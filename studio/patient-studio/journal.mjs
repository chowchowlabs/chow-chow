import {
  foodsByCode,
  estimate,
  version,
  exactRecipeIndex,
  displayRange,
} from "../web/inflammation/model.mjs";
import { factors } from "../web/inflammation/catalog.mjs";

export { foodsByCode, factors };
export const codes = {
  chickpeas: 41302080,
  white: 41101180,
  black: 41102080,
  rice: 56205018,
  olive: 82104000,
  canola: 82105500,
  onions: 75117020,
};
export const bowl = () => [
  [codes.chickpeas, 90],
  [codes.rice, 110],
  [codes.onions, 12],
  [codes.olive, 5],
];
export function analyze(rows) {
  const result = estimate({
    version,
    mode: "recipe",
    rows: rows.map(([code, g]) => ({ code, low: g, high: g })),
    yield: 1,
    servings: 1,
    complete: true,
  });
  return { result, rank: exactRecipeIndex(result), band: displayRange(result) };
}
export const profiles = {
  mira: {
    name: "Mira",
    initial: "M",
    plan: "Vegetarian family kitchen",
    detail:
      "Familiar South Indian meals, a modest grocery budget, and a Mediterranean-style eating pattern discussed with the dietitian.",
  },
  leo: {
    name: "Leo",
    initial: "L",
    plan: "Food reintroduction after EEN",
    detail:
      "Fictional care plan after exclusive enteral nutrition. The care team recommended two bottles of formula daily. Track the amount actually consumed.",
  },
};
export const situations = [
  [
    "shop",
    "shopping-bag",
    "Grocery aisle",
    "Read a label or compare two cans.",
    "mira",
  ],
  ["oil", "bottle", "In the kitchen", "Try an oil or ingredient swap.", "mira"],
  [
    "log",
    "utensils",
    "At the table",
    "Capture the plate and portion eaten.",
    "mira",
  ],
  [
    "drinks",
    "cup",
    "Choosing a drink",
    "Compare labels at the same volume.",
    "mira",
  ],
  [
    "family",
    "book",
    "Familiar family meals",
    "Adapt idli, sambar, or a rice bowl.",
    "mira",
  ],
  [
    "een",
    "lunch",
    "School lunch after EEN",
    "Check what happened to the packed formula.",
    "leo",
  ],
  [
    "pattern",
    "chart",
    "Food and symptoms",
    "Trace a finding back to the journal.",
    "mira",
  ],
];
export function seed() {
  const entries = [];
  const add = (id, p, date, time, type, title, more = {}) =>
    entries.push({
      id,
      p,
      date: "2026-" + date,
      time,
      type,
      title,
      notes: "",
      ...more,
    });
  const days = [
    ["11-19", true, "Bloating"],
    ["11-20", false, "No bloating"],
    ["11-22", false, "Bloating"],
    ["11-23", true, "No bloating"],
    ["11-26", false, "No bloating"],
    ["11-29", true, "Bloating"],
    ["11-30", false, "No bloating"],
    ["12-01", false, ""],
  ];
  for (const [date, chickpea, symptom] of days) {
    const rows = bowl();
    if (!chickpea) rows[0] = [codes.white, 85];
    const id = "lunch-" + date;
    add(
      id,
      "mira",
      date,
      "12:20",
      "Meal",
      chickpea ? "Chickpea bowl" : "White bean bowl",
      {
        rows,
        portion: 1,
        drink: "Water",
        familyMeal: true,
        notes: chickpea
          ? "Brown rice, chickpeas and onion dressing."
          : "Brown rice, white beans and onion dressing.",
      },
    );
    if (symptom)
      add("check-" + date, "mira", date, "17:40", "Symptom", symptom, {
        meal: id,
      });
  }
  add("movement", "mira", "11-29", "18:00", "Measurement", "Walk duration", {
    value: 22,
    metric: "walking",
    unit: "min",
    source: "Patient-entered measurement",
  });
  for (const [date, time, value] of [
    ["11-26", "13:10", 25], ["11-27", "17:45", 29],
    ["11-30", "12:55", 16], ["12-01", "16:10", 34], ["12-02", "09:15", 21],
  ]) {
    add("walk-" + date, "mira", date, time, "Measurement", "Walk", {
      value, unit: "min", metric: "walking", source: "Fictional activity log",
    });
  }
  for (const [day, date] of ["11-26", "11-27", "11-28", "11-29", "11-30", "12-01", "12-02"].entries()) {
    for (let minute = 7 * 60; minute <= (day === 6 ? 11 : 21) * 60; minute += 15) {
      if (day === 2 && minute >= 600 && minute < 750) continue;
      const time = String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
      const peaks = [8.75, 13.4, 19.0].reduce((sum, mealHour, i) =>
        sum + (24 + (day * 13 + i * 7) % 21) * Math.exp(-((minute / 60 - mealHour) ** 2) / 1.25), 0);
      const value = Math.round(95 + 3 * Math.sin(minute / 26) + peaks);
      add("cgm-" + date + "-" + minute, "mira", date, time, "Measurement", "Glucose", {
        value, unit: "mg/dL", metric: "glucose", source: "Fictional CGM",
      });
    }
  }
  for (const [date, school, formula] of [
    ["11-25", true, "None"],
    ["11-27", true, "Half"],
    ["11-28", false, "All"],
    ["11-29", false, "All"],
    ["11-30", true, "Unknown"],
    ["12-01", true, "None"],
  ])
    add("formula-" + date, "leo", date, "12:15", "Meal", "Packed lunch", {
      school,
      formula,
      notes: "One bottle packed with lunch.",
    });
  add("lab-leo", "leo", "12-01", "09:00", "Measurement", "Fecal calprotectin", {
    value: 240,
    unit: "µg/g",
    source: "Fictional lab report",
  });
  return { profile: "mira", entries, threads: [], notes: [], drafts: [] };
}
export function personalJournal() {
  return { profile:"mira", entries:[], threads:[], notes:[], drafts:[], initialized:true,
    households:{mira:{text:"",enabled:false}} };
}

// Recognize the original automatically initialized journal. Keep its snapshot for recovery.
export function isUntouchedExample(state, revision) {
  if (revision !== 1 || !state?.initialized || state.profile !== "mira" ||
      Object.keys(state).some(k => !["profile","entries","threads","notes","drafts","initialized"].includes(k)) ||
      state.notes.length || state.drafts.length || state.threads.length !== 2) return false;
  const fixture = seed();
  const stable = value => JSON.stringify(value, (_, v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
  return stable(state.entries) === stable(fixture.entries) && ["pattern","family"].every((topic,i) =>
    state.threads[i].topic === topic && state.threads[i].messages.length === 1 &&
    state.threads[i].messages[0].q === ["What do my evening check-ins show?","What could we add to our usual idli breakfast?"][i]);
}

export const cents = (n) => Number(n).toFixed(2);
export const shortDate = (d) =>
  new Date(d + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
export const clockTime = (t) => {
  if (!t) return "Time not recorded";
  const [h, m] = t.split(":").map(Number);
  return (
    (h % 12 || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " am" : " pm")
  );
};
