import {
  bloatingCheckIn,
  insightIntent,
} from "../chow-chow-host/dietitian/evidence.mjs";

const purposes = {
  opportunity: ["Worth a look", "search"],
  pattern: ["Pattern spotted", "chart"],
  question: ["A question for you", "question"],
};
const categories = {
  goal: ["Protein goal", "utensils"],
  "usual-meal": ["Recipe idea", "utensils"],
  "follow-up": ["Recipe follow-up", "history"],
  "recipe-comparison": ["Recipe comparison", "utensils"],
  "care-plan": ["Formula check-ins", "bottle"],
  "symptom-pattern": ["Symptom pattern", "activity"],
  "comfortable-meal": ["Symptom pattern", "activity"],
  "missing-detail": ["Missing check-in", "clock"],
  "sleep-context": ["Sleep & symptoms", "moon"],
  preparation: ["Kitchen notes", "book"],
  research: ["Research", "book"],
};
const reviewGroups = [
  ["follow-up", "Suggested follow-up"],
  ["context", "Good to know"],
  ["optional", "Optional check-ins"],
];

function isGoalFollowUp(f) {
  return f.kind === "goal" && insightIntent(f) === "opportunity";
}

export function feedFindings(report) {
  // Individual lab results and the general index explainer belong with their source entries.
  const visible = (report?.findings ?? []).filter(
    (f) =>
      f.kind !== "lab-review" &&
      f.key !== JSON.stringify(["research", "food-index"]),
  );
  const byKey = new Map(visible.map((f) => [f.key, f]));
  const selected = (report?.highlights ?? [])
    .map((k) => byKey.get(k))
    .filter(Boolean);
  const ranked = [...new Set([...selected, ...visible])];
  const featured = [];
  // Surface tracked goal gaps first, then use the review ranking within each purpose.
  for (const intent of ["opportunity", "pattern", "question"]) {
    const first =
      (intent === "opportunity" ? ranked.find(isGoalFollowUp) : null) ??
      selected.find((f) => insightIntent(f) === intent) ??
      (intent === "pattern"
        ? visible.find((f) => f.kind === "symptom-pattern")
        : null) ??
      ranked.find((f) => insightIntent(f) === intent);
    if (!first) continue;
    featured.push(first);
  }
  for (const f of selected)
    if (featured.length < 3 && !featured.includes(f)) featured.push(f);
  return { featured, more: visible.filter((f) => !featured.includes(f)) };
}

const methods = {
  goal: "Each measured portion contributes its estimated grams of protein. Sum the portion estimates and divide by the number of measured meals in this meal period since the goal began. Count a target hit when a portion meets or exceeds the target. Meals without a usable estimate are excluded.",
  "usual-meal": "Start with the logged portion, add the indicated grams of the ingredient, and recalculate estimated protein in the resulting portion.",
  "follow-up": "Count meals logged against the saved variation since the follow-up date. Average protein over only the portions with estimates.",
  "recipe-comparison": "Use the original logged portion as the baseline. Recalculate once with the ingredient added, then with it replacing the original ingredient. Protein is per portion and composition rank is per 100 g.",
  "symptom-pattern": "Group lunches by their recorded title. Within each group, divide check-ins reporting bloating by linked check-ins with a yes or no rating. Missing and unsure ratings are excluded from the denominator.",
  "comfortable-meal": "Count linked check-ins reporting no bloating among those with a bloating rating for this lunch. A missing check-in does not count as a comfortable evening.",
  "sleep-context": "Use lunches with both a recorded sleep duration and a linked bloating rating. Convert minutes to hours, group by rating, and average the recorded hours within each group.",
  "care-plan": "Group recorded bottle check-ins by school or home and tally each reported amount. Unknown intake stays in its own category.",
  "missing-detail": "The review looked for a linked bloating check-in for this lunch and found none.",
  preparation: "Count the shared-equipment notes in the review period.",
};

export function insightSnapshot(report, key) {
  const {featured, more} = feedFindings(report);
  const findings = [...featured, ...more];
  return (key ? findings.filter(f => f.key === key) : findings).slice(0,40).map(f => ({
    title:heading(f), summary:f.summary, evidenceIds:f.evidenceIds,
    calculation:[methods[f.kind], f.calculation, f.reference].filter(Boolean).join(" "),
  }));
}

function heading(f) {
  const v = f.visual;
  switch (f.kind) {
    case "care-plan": {
      const home = v?.groups.find((g) => g.label === "Home")?.counts;
      return home?.All === 2 && home.Half + home.None + home.Unknown === 0
        ? "Both home bottles were finished"
        : "Formula at school and home";
    }
    case "goal": {
      if (!v?.period) return f.title;
      const meal = v.period[0].toUpperCase() + v.period.slice(1);
      const relation =
        v.average < v.target ? "below" : v.average > v.target ? "above" : "on";
      return meal + " protein averaged " + relation + " target";
    }
    case "follow-up":
      return v?.average != null
        ? f.title + " averaged " + fmt(v.average) + " g of protein"
        : f.title;
    case "comfortable-meal":
      return v ? "Comfort after " + v.meal.toLowerCase() : f.title;
    case "missing-detail":
      return "Was there bloating after this lunch?";
    default:
      return f.title;
  }
}

function bottles(groups, esc) {
  const labels = {
    All: "Full",
    Half: "Half",
    None: "None",
    Unknown: "Unknown",
  };
  const shape = (key) =>
    `<span class="rv-bottle rv-bottle-${key}" aria-hidden="true"><i></i></span>`;
  const legend = Object.entries(labels)
    .map(([k, name]) => `<span>${shape(k)}${name}</span>`)
    .join("");
  return `<div class="rv-bottles">${groups
    .map(({ label, counts }) => {
      const keys = Object.keys(labels);
      const total = keys.reduce((sum, k) => sum + counts[k], 0);
      const marks = keys
        .filter((k) => counts[k] > 0)
        .map((k) =>
          total <= 8
            ? shape(k).repeat(counts[k])
            : `<span class="rv-tally">${shape(k)} × ${counts[k]}</span>`,
        )
        .join("");
      const description = keys
        .map((k) => counts[k] + " " + labels[k].toLowerCase())
        .join(", ");
      return `<div class="rv-bottle-row"><div><strong>${esc(label)}</strong><small>${total} ${total === 1 ? "check-in" : "check-ins"}</small></div><div class="rv-marks" role="img" aria-label="${esc(description)}">${marks}</div></div>`;
    })
    .join(
      "",
    )}<div class="rv-legend" aria-label="Amount consumed">${legend}</div></div>`;
}

const fmt = (n) =>
  Number(n).toLocaleString(undefined, { maximumFractionDigits: 1 });
function visual(f, esc, date) {
  const v = f.visual;
  const stat = (n, unit, caption) =>
    `<div class="rv-stat"><b>${esc(n)}<small>${esc(unit)}</small></b><span>${esc(caption)}</span></div>`;
  const pair = (a, b) =>
    `<div class="rv-pair">${a}<span aria-hidden="true">→</span>${b}</div>`;
  if (!v) return "";
  switch (f.kind) {
    case "care-plan":
      return bottles(v.groups, esc);
    case "goal": {
      const fill = Math.max(0, Math.min(100, (100 * v.average) / v.target));
      return `<div class="rv-goal"><div class="rv-ring" style="--progress:${fill}%"><div><strong>${fmt(v.average)}<small> g</small></strong><span>avg. protein</span></div></div>
        <div class="rv-target"><strong>${fmt(v.target)} g target</strong><span>${v.met} of ${v.count} logged meals reached it</span></div></div>`;
    }
    case "usual-meal":
      return `${pair(stat(fmt(v.before), "g", "Logged portion"), stat(fmt(v.after), "g", "With addition"))}<p class="rv-caption">Estimated protein with ${fmt(v.grams)} g extra ${esc(v.ingredient.toLowerCase())}.</p>`;
    case "follow-up": {
      const logged =
        v.count === 1 ? "1 meal logged" : fmt(v.count) + " meals logged";
      if (v.average == null)
        return stat(
          v.count,
          "",
          v.count === 1 ? "meal logged" : "meals logged",
        );
      const revised = stat(fmt(v.average), "g", "Variation average");
      return `${v.before == null ? revised : pair(stat(fmt(v.before), "g", "Original portion"), revised)}<p class="rv-caption">Estimated protein · ${logged}</p>`;
    }
    case "recipe-comparison":
      return `<div class="rv-metrics">${[
        ["Original", v.before],
        ["Added", v.added],
        ["Swapped", v.swapped],
      ]
        .map(([l, m]) => stat(fmt(m.protein), "g", l))
        .join(
          "",
        )}</div><p class="rv-caption">Estimated protein per portion. Each variation uses ${fmt(v.grams)} g of ${esc(v.ingredient.toLowerCase())}.</p>`;
    case "symptom-pattern":
      return `<div class="rv-bars">${v.groups.map((g) => `<div><span>${esc(g.label)}</span><strong>${g.count} of ${g.rated}</strong><i><b style="width:${(100 * g.count) / g.rated}%"></b></i></div>`).join("")}</div><p class="rv-caption">Linked check-ins reporting bloating.</p>`;
    case "comfortable-meal":
      return stat(
        v.comfortable + " of " + v.rated,
        "",
        "linked check-ins reported no bloating",
      );
    case "sleep-context":
      return `<div class="rv-metrics">${stat(fmt(v.with), "h", "With bloating")}${stat(fmt(v.without), "h", "Without bloating")}</div><p class="rv-caption">Average sleep before those lunches.</p>`;
    case "missing-detail":
      return `<p class="rv-caption">${esc(v.meal)} · ${esc(date(v.date))}</p>`;
    case "preparation":
      return stat(v.count, "", "shared-equipment notes");
    default:
      return "";
  }
}

export function nextStep(f, report, entries = [], drafts = []) {
  if (!report?.findings?.some((item) => item.key === f.key)) return null;
  const v = f.visual;
  if (f.kind === "missing-detail") {
    const meal = entries.find(
      (e) =>
        e.type === "Meal" &&
        e.id === f.evidenceIds[0] &&
        (!v || e.date === v.date),
    );
    if (!meal) return null;
    const response = bloatingCheckIn(meal, entries);
    return response
      ? { action: "entry", id: response.id, label: "See your answer" }
      : {
          action: "review-question",
          key: f.key,
          meal,
          label: "Answer check-in",
        };
  }
  const option =
    f.kind === "usual-meal"
      ? f
      : f.kind === "goal" && v?.average < v?.target
        ? report.findings.find(
            (other) =>
              other.kind === "usual-meal" &&
              other.evidenceIds[0] === f.evidenceIds[0],
          )
        : null;
  if (option?.visual?.rows?.length) {
    const { meal, ingredient, grams, after } = option.visual;
    const quantities = new Map();
    for (const [code, weight] of option.visual.rows)
      quantities.set(code, (quantities.get(code) || 0) + weight);
    const rows = Array.from(quantities);
    const name = meal + " with extra " + ingredient.toLowerCase();
    const alreadySaved = drafts.find(
      (d) =>
        d.insightKey === option.key &&
        JSON.stringify(d.rows) === JSON.stringify(rows),
    );
    const kitchen = `Add ${fmt(grams)} g more ${ingredient.toLowerCase()} to your usual ${meal.toLowerCase()}.`;
    const hint = `Try ${fmt(grams)} g more ${ingredient.toLowerCase()} in your ${meal.toLowerCase()} for an estimated ${fmt(after)} g of protein.`;
    return alreadySaved
      ? {
          action: "home-recipe",
          id: alreadySaved.id,
          label: "Open saved recipe",
          hint,
        }
      : {
          action: "review-save-recipe",
          key: f.key,
          label: "Save this recipe variation",
          hint,
          draft: { recipe: name, rows, kitchen, insightKey: option.key },
        };
  }
  if (["symptom-pattern", "comfortable-meal"].includes(f.kind))
    return {action:"check-in-trend", key:f.key, label:"View check-in trend"};
  if (f.kind === "goal" && v?.average < v?.target) {
    const goal = entries.find(
      (e) => e.type === "Goal" && e.id === f.evidenceIds[0],
    );
    if (goal)
      return { action: "entry", id: goal.id, label: "Review my protein goal" };
  }
  return null;
}

function primaryButton(step, ui) {
  return `<button type="button" class="rv-action" data-a="${step.action}" ${step.key ? 'data-key="' + ui.esc(step.key) + '"' : 'data-id="' + ui.esc(step.id) + '"'}><span>${ui.esc(step.label)}</span>${ui.icon("right")}</button>`;
}

export function reviewFeed(report, ui) {
  const { esc, icon, shortDate, entries, drafts } = ui;
  const { featured, more } = feedFindings(report);
  if (!featured.length)
    return `<div class="rv-empty">${icon("book")}<p>${report ? "No patterns to highlight in this review." : "Your first dietitian review will appear here."}</p></div>`;
  const describe = (f) => {
    const intent = insightIntent(f);
    const [label, glyph] = purposes[intent];
    const step = nextStep(f, report, entries, drafts);
    const answered = intent === "question" && step?.action === "entry";
    const group = isGoalFollowUp(f)
      ? "follow-up"
      : intent === "question" && !answered
        ? "optional"
        : "context";
    return { f, glyph, label: answered ? "Answered" : label, step, group };
  };
  const card = ({ f, glyph, label, step, group }) => {
    const detail = {
      action: "review-detail",
      key: f.key,
      label: btnText(f.kind),
    };
    const status =
      group === "follow-up" ? " · Follow-up" : group === "optional" ? " · Optional" : "";
    return `<article class="rv-card" data-kind="${esc(f.kind)}" data-review-group="${group}">
      <div class="rv-card-inner"><div class="rv-kind">${icon(glyph)}${label}${status}</div>
      <h2>${esc(heading(f))}</h2>${step?.hint ? `<p class="rv-hint">${esc(step.hint)}</p>` : ""}
      <div class="rv-graphic">${visual(f, esc, shortDate)}</div></div>
      <div class="rv-footer">${primaryButton(step || detail, ui)}${step ? `<button class="rv-evidence" data-a="review-detail" data-key="${esc(f.key)}">Evidence</button>` : ""}</div></article>`;
  };
  const row = ({ f, label }) => {
    const [category, glyph] = categories[f.kind] || ["Journal finding", "book"];
    return `<button class="rv-row" data-a="review-detail" data-key="${esc(f.key)}"><span class="rv-row-icon">${icon(glyph)}</span><span><small>${label} · ${category}</small><strong>${esc(heading(f))}</strong></span>${icon("chevron")}</button>`;
  };
  const additional = more.map(describe);
  const groups = reviewGroups.map(([group, label]) => {
    const items = additional.filter((item) => item.group === group);
    return items.length
      ? `<section class="rv-more-group" data-review-group="${group}"><h2>${label}</h2>${items.map(row).join("")}</section>`
      : "";
  }).join("");
  const at =
    report?.at &&
    new Date(report.at).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  return `<div class="rv-period">${icon("calendar")}<span>${esc(shortDate(report.since))} – ${esc(shortDate(report.through))}</span>${at ? `<span class="rv-updated">Reviewed ${esc(at)}</span>` : ""}</div>
    <div class="rv-grid">${featured.map(describe).map(card).join("")}</div>
    ${groups ? `<details class="rv-more"><summary>Explore more insights <span>${more.length}</span>${icon("chevron")}</summary>${groups}</details>` : ""}`;
}
function btnText(kind) {
  switch (kind) {
    case "care-plan":
      return "See lunch check-ins";
    case "usual-meal":
    case "recipe-comparison":
      return "Compare portions";
    case "follow-up":
      return "See the meals";
    case "goal":
      return "See the breakdown";
    default:
      return "View evidence";
  }
}

export function reviewDetail(f, ui) {
  const { esc, shortDate, sources, ids } = ui;
  const reference = f.reference?.startsWith("https://")
    ? `<a href="${esc(f.reference)}" target="_blank" rel="noopener noreferrer">Read the study</a>`
    : esc(f.reference || "");
  const step = nextStep(f, ui.report, ui.entries, ui.drafts);
  return {
    title: heading(f),
    body: `<div class="rv-detail stack"><small>${purposes[insightIntent(f)][0]}</small>${visual(f, esc, shortDate)}<p>${esc(f.summary)}</p>
    <button type="button" class="rv-evidence" data-a="ask-insight" data-key="${esc(f.key)}">Ask about this insight</button>
    ${f.previousSummary && f.previousSummary !== f.summary ? `<details><summary>Previous review</summary><p>${esc(f.previousSummary)}</p></details>` : ""}
    ${step ? `<div>${step.hint ? `<p class="rv-hint">${esc(step.hint)}</p>` : ""}${primaryButton(step, ui)}</div>` : ""}
    ${ids.length ? `<section><h3>Journal entries</h3>${sources(ids, 6)}</section>` : ""}${reference ? `<small>${reference}</small>` : ""}</div>`,
  };
}
