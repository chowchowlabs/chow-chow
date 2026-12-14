import { analyze, shortDate, clockTime } from "./journal.mjs";
import { nutrientComponent, nutrientPer100g } from "../web/inflammation/recipe-nutrients.mjs";

import { currentNutrition, trendNutrients } from "./trend-nutrients.mjs";

const hour = 3600000;
const day = 24 * hour;
const iso = (stamp) => new Date(stamp).toISOString().slice(0, 10);
const when = (date, time = "00:00") => Date.parse(`${date}T${time}Z`);
const timeOf = (stamp) => new Date(stamp).toISOString().slice(11, 16);
const describe = (stamp) => shortDate(iso(stamp)) + " · " + clockTime(timeOf(stamp));
const number = value => value > 0 && value < 0.1
  ? value.toLocaleString("en-US", {maximumSignificantDigits:2})
  : Number(value.toFixed(value >= 100 ? 0 : 1)).toLocaleString("en-US");
const nutrientIds = [1003, 1005, 1004, 1079, 1092, 1090, 1089];
const composition = new WeakMap();

const defaultMetrics = ["meal", "nutrients", "exercise", "sleep"];
export const healthMetrics = {
  meal: { title: "Meal inflammation score", label: "Meals", unit: "/100", icon: "utensils", color: "meal" },
  nutrients: { title: "Nutrients", label: "Nutrients", icon: "measure", color: "nutrient" },
  exercise: { title: "Exercise", label: "Exercise", unit: "min", icon: "activity", color: "walking" },
  sleep: { title: "Sleep", label: "Sleep", unit: "h", icon: "moon", color: "sleep" },
  glucose: { title: "Glucose", label: "Glucose", unit: "mg/dL", icon: "chart", color: "glucose" },
  walking: { title: "Walking", label: "Walking", unit: "min", icon: "timeline", color: "walking" },
  ...Object.fromEntries(nutrientIds.map((id) => {
    const { name, unit } = nutrientComponent(id);
    return [String(id), { title: name, label: name, unit, icon: "measure", color: "nutrient" }];
  })),
};

const sessionMetrics = ["walking", "exercise", "sleep"];
const chartKeys = [...defaultMetrics, "walking", "glucose", ...nutrientIds.map(String)];
const knownKeys = (keys) => [...new Set((Array.isArray(keys) ? keys : []).filter(k => chartKeys.includes(k) || typeof k === "string" && /^\d+$/.test(k)))];

export function chartLayout(saved, legacy) {
  if (saved) return { order: knownKeys(saved.order), pinned: knownKeys(saved.pinned), hidden: knownKeys(saved.hidden), nutrient: saved.nutrient };
  const pinned = knownKeys(legacy);
  // Previously customized layouts are explicit choices, including the empty layout.
  return { order: [...pinned], pinned, hidden: Array.isArray(legacy) ? defaultMetrics.filter(k => !pinned.includes(k)) : [] };
}

export function timelineModel(entries, view, layout) {
  const bounds = healthBounds(view), cache = new Map();
  const metrics = {...healthMetrics};
  const byNutrient = new Map();
  for (const entry of entries) {
    const at = entryMoment(entry);
    if (!Number.isFinite(at)) continue;
    for (const [id, reading] of trendNutrients(entry)) {
      metrics[id] ??= {title:reading.name, label:reading.name, unit:reading.unit, icon:"measure", color:"nutrient"};
      if (!byNutrient.has(id)) byNutrient.set(id, []);
      if (at >= bounds[0] && at < bounds[1]) byNutrient.get(id).push({at, entry, ...reading});
    }
  }
  function read(key) {
    if (!cache.has(key)) {
      const points = /^\d+$/.test(key) ? (byNutrient.get(key) || []).sort((a,b) => a.at-b.at) : metricPoints(entries,key,...bounds);
      cache.set(key,points);
    }
    return cache.get(key);
  }
  const hasReading = key => entries.some(entry => Number.isFinite(metricValue(entry, key)) && Number.isFinite(entryMoment(entry)));
  const keys = [...new Set([...chartKeys,...byNutrient.keys()])];
  const nutrients = keys.filter(key => byNutrient.has(key));
  const component = nutrients.includes(layout.nutrient) ? layout.nutrient : nutrients[0] || String(nutrientIds[0]);
  const records = key => read(key === "nutrients" ? component : key);
  const visible = new Set([...layout.pinned, ...defaultMetrics.filter(key => !layout.hidden.includes(key) && (key === "nutrients" ? nutrients.length : hasReading(key)))]);
  const enabled = [...new Set([...layout.order, ...visible])].filter(key => visible.has(key) && metrics[key]);
  return { bounds, nutrients, component, records, enabled, metrics, keys };
}

function mealAnalysis(entry) {
  if (!entry.rows?.length || entry.unmatched?.length) return null;
  if (!composition.has(entry.rows)) composition.set(entry.rows, analyze(entry.rows));
  return composition.get(entry.rows);
}

function nutrient(analysis, id) {
  const component = nutrientComponent(id);
  const amounts = analysis.result.parts.map((part) => {
    const value = nutrientPer100g(part.food, component);
    return Number.isFinite(value) ? value * part.low / 100 : null;
  });
  return !amounts.length || amounts.some((n) => n === null) ? null : amounts.reduce((sum, n) => sum + n, 0);
}

function measurement(entry, metric) {
  if (entry.type !== "Measurement" || entry.value == null || String(entry.value).trim() === "") return;
  const value = Number(entry.value);
  const title = String(entry.title || "").trim().toLowerCase(), unit = String(entry.unit || "").trim().toLowerCase();
  const name = entry.metric || (/^(walk|walking)( duration)?$/.test(title) ? "walking" :
    /^(exercise|workout|physical activity|running|cycling|swimming)( duration)?$/.test(title) ? "exercise" :
    /^(sleep|asleep|time asleep|sleep duration|hours slept)$/.test(title) ? "sleep" :
    title === "glucose" ? "glucose" : "");
  if (name !== metric && !(metric === "exercise" && name === "walking")) return;
  if (!Number.isFinite(value) || value < 0) return;
  if (metric === "glucose") return unit === "mg/dl" && value > 0 ? value : undefined;
  const minutes = /^(min|mins|minute|minutes)$/.test(unit) ? value :
    /^(h|hr|hrs|hour|hours)$/.test(unit) ? 60 * value : NaN;
  return metric === "sleep" ? minutes / 60 : minutes;
}

export function healthBounds(view) {
  const anchor = when(view.date);
  if (view.period === "day") return [anchor, anchor + day];
  if (view.period === "week") return [anchor - day * 6, anchor + day];
  const d = new Date(anchor);
  return [
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1),
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1),
  ];
}

export function shiftHealthPeriod(view, count) {
  const [start, end] = healthBounds(view);
  if (view.period === "month") return iso(count > 0 ? end : start - day);
  return iso(when(view.date) + count * day * (view.period === "week" ? 7 : 1));
}

export function fullHealthDay(date) {
  return new Date(when(date)).toLocaleDateString("en-US", {
    weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

function dateLabel(view, start, end) {
  const full = (options) => new Date(start).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
  if (view.period === "month") return full({ month: "long", year: "numeric" });
  if (view.period === "day") return full({ weekday: "long", month: "short", day: "numeric", year: "numeric" });
  return shortDate(iso(start)) + " – " + shortDate(iso(end - day));
}

function metricValue(entry, metric) {
  if (metric === "glucose" || sessionMetrics.includes(metric)) return measurement(entry, metric);
  if (entry.type !== "Meal" && entry.type !== "Drink") return;
  if (metric !== "meal") return trendNutrients(entry).get(String(metric))?.value;
  const snapshot = currentNutrition(entry);
  if (Number.isFinite(snapshot?.index)) return Math.round(snapshot.index);
  const estimate = mealAnalysis(entry);
  return estimate?.rank ? Math.round(estimate.rank.rank) : undefined;
}

function entryMoment(entry) {
  // A date-only meal belongs to its journal day. Keep the absent time in the source label.
  const food = entry.type === "Meal" || entry.type === "Drink";
  return when(entry.date, food && !entry.time ? "00:00" : entry.time);
}

function sourceTime(point) {
  return point.entry && !point.entry.time ? shortDate(point.entry.date) : describe(point.at);
}

function coverageText(point) {
  return point.covered < point.count ? ` · ${point.covered} of ${point.count} foods` : "";
}

export function metricPoints(entries, metric, start, end) {
  const rows = [];
  for (const entry of entries) {
    const at = entryMoment(entry);
    if (at < start || at >= end || !Number.isFinite(at)) continue;
    const value = metricValue(entry, metric);
    if (Number.isFinite(value)) rows.push({ at, value, entry });
  }
  return rows.sort((a, b) => a.at - b.at);
}

function groupsByDay(points) {
  const groups = new Map();
  for (const point of points) {
    const date = iso(point.at);
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(point);
  }
  return [...groups.entries()];
}

function periodPoints(points, metric, period) {
  if (period !== "month" || !(sessionMetrics.includes(metric) || metric === "glucose")) return points;
  return groupsByDay(points).map(([date, records]) => {
    const total = records.reduce((sum, p) => sum + p.value, 0);
    return { at: when(date, "12:00"), value: metric === "glucose" ? total / records.length : total, date };
  });
}

function findNearest(points, moment) {
  return points.reduce((best, point) =>
    !best || Math.abs(point.at - moment) < Math.abs(best.at - moment) ? point : best, null);
}

export function chartDayAt(times, moment) {
  if (!times || !Number.isFinite(moment)) return null;
  return iso(findNearest(times.split(" ").map(time => ({ at: Number(time) })), moment).at);
}

function lineChunks(points, gap) {
  const chunks = [];
  for (const point of points) {
    const last = chunks.at(-1);
    if (!last || point.at - last.at(-1).at > gap) chunks.push([point]);
    else last.push(point);
  }
  return chunks;
}

function plot(points, metric, range, period, focus = null) {
  const [start, end] = range;
  const values = points.map((p) => p.value);
  const floor = metric === "glucose" ? Math.min(60, Math.floor(Math.min(...values) / 20) * 20) : 0;
  const top = metric === "meal" ? 100 :
    metric === "glucose" ? Math.max(160, Math.ceil(Math.max(...values) / 20) * 20) :
      Math.max(metric === "walking" ? 40 : 1, Math.ceil(Math.max(...values) / 2) * 2);
  const y = (value) => 112 - (value - floor) * 100 / (top - floor);
  const x = (at) => 100 * (at - start) / (end - start);
  const axis = [top, (top + floor) / 2, floor];
  const guide = Number.isFinite(focus) && focus >= start && focus < end
    ? `<line class="health-guide" x1="${x(focus)}%" x2="${x(focus)}%" y1="1" y2="113"/>` : "";
  let marks;
  if (metric === "glucose") {
    marks = lineChunks(points, period === "month" ? 1.1 * day : 1.5 * hour).map((chunk) =>
      chunk.length === 1 ? dot(chunk[0]) : series(chunk),
    ).join("");
  } else if (sessionMetrics.includes(metric)) {
    marks = points.map((p) =>
      `<line class="health-bar" x1="${x(p.at)}%" x2="${x(p.at)}%" y1="${y(p.value)}" y2="112"/>`,
    ).join("");
  } else {
    marks = series(points) + points.map(dot).join("");
  }
  function series(points) {
    return points.slice(1).map((point, index) => {
      const previous = points[index];
      return `<line class="health-series" x1="${x(previous.at)}%" y1="${y(previous.value)}" x2="${x(point.at)}%" y2="${y(point.value)}"/>`;
    }).join("");
  }
  function dot(p) {
    return `<circle class="health-dot" cx="${x(p.at)}%" cy="${y(p.value)}" r="3.8"/>`;
  }
  const ticks = period === "day" ? ["12 am", "6 am", "Noon", "6 pm", "12 am"] :
    period === "meal" ? ["−1 h", "Meal", "+1 h", "+2 h", "+3 h"] :
      Array.from({ length: period === "week" ? 4 : 5 }, (_, i) => {
        const intervals = period === "week" ? 3 : 4;
        return shortDate(iso(Math.min(end - day, start + (end - start) * i / intervals)));
      });
  const hitTimes = period === "meal" || !points.length ? "" : ` data-health-times="${points.map(point => point.at).join(" ")}"`;
  return `<div class="health-plot${points.length ? "" : " no-data"}" data-health-plot="${metric}"><div class="health-axis" aria-hidden="true">${axis.map((v) => `<span>${number(v)}</span>`).join("")}</div><div class="health-drawing"><svg width="100%" height="120" aria-hidden="true"${hitTimes}>
    ${axis.map((v) => `<line class="health-gridline" x1="0" x2="100%" y1="${y(v)}" y2="${y(v)}"/>`).join("")}${marks}${guide}
    </svg>${points.length ? "" : '<span class="health-empty">No chart data in this period.</span>'}
    <div class="health-ticks" aria-hidden="true">${ticks.map((tick) => `<span>${tick}</span>`).join("")}</div></div></div>`;
}

function summary(metric, rows, period) {
  if (!rows.length) return "—";
  const values = rows.map((p) => p.value);
  if (metric === "glucose") return number(values.reduce((sum, n) => sum + n, 0) / values.length);
  if (sessionMetrics.includes(metric)) return number(values.reduce((sum, n) => sum + n, 0));
  const low = Math.min(...values), high = Math.max(...values);
  return low === high ? number(low) : `${number(low)}–${number(high)}`;
}

function description(key, period) {
  if (key === "meal") return "Composition rank per 100 g · higher means more estimated inflammatory potential";
  if (key === "glucose") return period === "month" ? "CGM · daily averages" : "CGM · recorded readings";
  if (key === "walking") return period === "month" ? "Logged minutes per day" : "Duration of each logged walk";
  if (key === "exercise") return period === "month" ? "Logged exercise minutes per day" : "Minutes per session, including walks";
  if (key === "sleep") return period === "month" ? "Hours asleep per logged day" : "Hours per sleep record";
  return "Estimated amount per portion";
}

function metricCard(key, rows, view, bounds, ui, model) {
  const { btn, icon, esc } = ui;
  const info = model.metrics[key];
  const points = periodPoints(rows, key, view.period);
  const at = view.focus;
  const nearest = Number.isFinite(at) ? findNearest(points, at) : null;
  const caption = key === "glucose" ? "average" : sessionMetrics.includes(key) ? "total" : "";
  const channel = key === "nutrients" ? model.metrics[model.component] : info;
  const picker = key === "nutrients" && model.nutrients.length ? `<label class="health-component"><span class="sr">Nutrient to chart</span><select id="health-nutrient">${model.nutrients.map(k => `<option value="${k}" ${k === model.component ? "selected" : ""}>${esc(model.metrics[k].label)}</option>`).join("")}</select> per logged portion</label>` : "";
  const controls = view.metric ? "" : `<details class="health-card-tools"><summary data-health-grip="${key}" aria-label="Drag ${esc(info.title)} or open chart options"><span aria-hidden="true">⠿</span></summary><div class="compact">${[["Move up","up"],["Move down","down"],["Remove chart","remove"]].map(([label,action]) => {
    const disabled = action === "up" && model.enabled[0] === key || action === "down" && model.enabled.at(-1) === key;
    return btn(label, "health-layout", { key, action }, "link-btn").replace("<button ", disabled ? "<button disabled " : "<button ");
  }).join("")}</div></details>`;
  return `<section class="health-card metric-${info.color}" ${view.metric ? "" : `data-health-card="${key}"`} aria-label="${esc(info.title)}"><div class="health-card-head">
    <div><h2${view.metric ? ' id="health-detail-title" tabindex="-1"' : ""}>${view.metric ? esc(info.title) : btn(icon(info.icon) + esc(info.title) + icon("chevron"), "health-metric", { key }, "health-card-link")}</h2>
    ${picker || `<p>${description(key, view.period)}</p>`}${rows.some(p => p.covered < p.count) ? "<p>Includes partial food totals</p>" : ""}</div><div class="health-value"><strong>${summary(key, rows, view.period)}</strong><small>${esc(channel.unit)}${caption ? " · " + caption : ""}</small></div></div>
    ${plot(points, key, bounds, view.period, at)}
    ${nearest ? `<div class="health-selected"><span>${esc(nearest.entry && key !== "glucose" ? nearest.entry.title + " · " : "")}${nearest.date ? shortDate(nearest.date) : sourceTime(nearest)} · <strong>${number(nearest.value)} ${esc(channel.unit)}</strong>${coverageText(nearest)}</span>
      <div class="compact">${btn("View day’s entries", "journal-day", { date: iso(nearest.at) }, "link-btn")}
      ${nearest.entry ? btn("View source entry", "entry", { id: nearest.entry.id }, "link-btn") : btn("Day chart", "health-day", { date: nearest.date }, "link-btn")}</div></div>` : ""}${controls}</section>`;
}

function metricRows(metric, records, view, ui, metrics) {
  const { btn, esc } = ui;
  if (!records.length) return '<p class="empty">There are no source entries in this period.</p>';
  if (metric === "glucose" && view.period !== "day") {
    return groupsByDay(records).reverse().map(([date, readings]) => {
      const values = readings.map((p) => p.value);
      return btn(`<span><strong>${shortDate(date)}</strong><small>${values.length} readings</small></span><strong>${number(Math.min(...values))}–${number(Math.max(...values))} mg/dL ›</strong>`,
        "health-day", { date }, "health-record");
    }).join("");
  }
  return records.slice().reverse().map(point => {
    const {entry,at,value} = point;
    const time = metric === "walking" ? `${describe(at)} – ${clockTime(timeOf(at + value * 60000))}` : sourceTime(point);
    return btn(`<span><strong>${esc(entry.title)}</strong><small>${time}${entry.source ? " · " + esc(entry.source) : ""}</small></span><strong>${number(value)} ${esc(metrics[metric].unit)}${coverageText(point)} ›</strong>`,
      "entry", { id: entry.id }, "health-record");
  }).join("");
}

const pressed = (btn, label, act, data, state) =>
  btn(label, act, data, state ? "soft" : "outline").replace("<button ", `<button aria-pressed="${state}" `);

export function journalPeriodControls(view, { btn, icon, esc }, action, customRange) {
  const [start, end] = healthBounds(view);
  const shift = (count, text, label) => btn(text, "health-shift", { count }, "outline")
    .replace("<button ", `<button aria-label="${label}" aria-describedby="journal-period-label" `);
  return `<div class="health-controls"><div class="compact" role="group" aria-label="Time period">
    ${["day", "week", "month"].map(period => pressed(btn, period[0].toUpperCase() + period.slice(1),
      "health-period", { period }, !customRange && view.period === period)).join("")}
    </div>${action}</div>
    <div class="health-date">${customRange ? "" : shift(-1, "‹", "Previous period")}
    <strong id="journal-period-label">${customRange ? shortDate(customRange.start) + " – " + shortDate(customRange.end) : dateLabel(view, start, end)}</strong>
    ${customRange ? "" : shift(1, "›", "Next period")}
    <label class="health-date-input">${icon("calendar")}<span class="sr">Go to date</span><input id="health-date" type="date" value="${esc(view.date)}"></label></div>`;
}

export function chartPicker({enabled, keys, metrics}, esc) {
  const available = keys.filter(key => !enabled.includes(key));
  return `<select id="health-add" aria-label="Add chart" ${available.length ? "" : "disabled"}><option value="">${available.length ? "+ Add chart" : "All charts added"}</option>${available.map(key => `<option value="${key}">${esc(metrics[key].title)}</option>`).join("")}</select>`;
}

export function entriesBrowse(view, model, { btn, icon, esc }) {
  const browserRow = (key) => {
    const m = model.metrics[key];
    const channel = key === "nutrients" ? model.metrics[model.component] : m;
    return btn(`<span class="health-symbol">${icon(m.icon)}</span><span><strong>${esc(m.label)}</strong><small>${key === "nutrients" ? esc(channel.label) + " per portion" : description(key, view.period)}</small></span><span>${summary(key, model.records(key), view.period)} <small>${esc(channel.unit)}</small></span>${icon("chevron")}`,
      "health-metric", { key }, `health-library-row metric-${m.color}`);
  };
  return `<section class="health-library" aria-label="Entry categories">${[...defaultMetrics, "walking", "glucose"].map(browserRow).join("")}</section>
      <details class="health-nutrients"><summary>Individual nutrients</summary><div class="health-library">${model.keys.filter(key => /^\d+$/.test(key)).map(browserRow).join("")}</div></details>`;
}

export function timelineView(view, model, ui, { fromEntries = false, mealEntries } = {}) {
  const { btn, icon } = ui;
  const { bounds, enabled, records: readMetric } = model;
  const [start, end] = bounds;
  const inspect = () => {
    const moment = view.focus ?? (start + (end - start) / 2);
    return `<details class="health-inspect" ${view.focus != null ? "open" : ""}><summary>${view.metric ? "Inspect a point in time" : "Inspect the same time across charts"}</summary>
      <div class="health-scrubber"><label for="health-time">Time</label><input id="health-time" type="range" min="${start}" max="${end - 15 * 60000}" step="${15 * 60000}" value="${moment}" aria-valuetext="${describe(moment)}"><output id="health-time-value" for="health-time">${describe(moment)}</output>${view.focus != null ? btn("Clear", "health-clear", {}, "quiet-link") : ""}</div></details>`;
  };
  if (!view.metric) {
    return enabled.length ? `<div class="health-cards">${enabled.map(key => metricCard(key, readMetric(key), view, bounds, ui, model)).join("")}</div>${inspect()}` :
      '<p class="empty">Choose Add chart to start tracking trends.</p>';
  }
  if (!Object.hasOwn(model.metrics, view.metric)) {
    return btn(icon("back") + " Trends", "health-back", {}, "back") +
      '<p class="empty">There are no source entries for this nutrient.</p>';
  }
  const rows = readMetric(view.metric);
  const pinned = enabled.includes(view.metric);
  const sources = `<section class="health-sources"><h2>${({walking:"Walk sessions",exercise:"Exercise sessions",sleep:"Sleep records",glucose:"Sensor readings"})[view.metric] || "Meals in this period"}</h2>
    ${mealEntries ?? metricRows(view.metric === "nutrients" ? model.component : view.metric, rows, view, ui, model.metrics)}</section>`;
  return `${btn(icon("back") + (fromEntries ? " Categories" : " Trends"), "health-back", { key: view.metric }, "back")}
    ${metricCard(view.metric, rows, view, bounds, ui, model)}
    ${fromEntries ? sources : ""}
    ${rows.length ? inspect() : ""}
    <div class="health-metric-options">${pressed(btn, "Show in Trends", "health-pin", { key: view.metric }, pinned)}
    ${pinned && enabled[0] !== view.metric ? btn("Move to top", "health-first", { key: view.metric }, "link-btn") : ""}
    ${view.metric === "meal" && rows.length > 1 ? btn("Compare two meals", "health-compare", {}, "outline") : ""}</div>
    ${fromEntries ? "" : sources}`;
}

export function healthTimeText(at) { return describe(at); }

export function mealHealthDetails(entry, entries) {
  const estimate = mealAnalysis(entry);
  if (!estimate?.rank) return "";
  const totals = nutrientIds.map((id) => [nutrientComponent(id), nutrient(estimate, id)]);
  const item = ([component, total]) => `<div><dt>${component.name}</dt><dd>${total == null ? "—" : number(total) + " " + component.unit}</dd></div>`;
  const at = when(entry.date, entry.time);
  const range = [at - hour, at + 3 * hour];
  const glucose = metricPoints(entries, "glucose", ...range);
  return `<section class="paper meal-nutrition"><h3>Nutrients per portion</h3><dl>${totals.slice(0, 4).map(item).join("")}</dl><details><summary>Micronutrients</summary><dl>${totals.slice(4).map(item).join("")}</dl></details></section>
    <section class="paper metric-glucose"><h3>Glucose around this meal</h3><p class="sub">CGM in mg/dL · ${glucose.length} readings</p>${plot(glucose, "glucose", range, "meal", at)}</section>`;
}

export function compareMealRows(first, second, escape) {
  const left = mealAnalysis(first), right = mealAnalysis(second);
  const value = (x, unit) => Number.isFinite(x) ? number(x) + " " + unit : "—";
  return `<table class="health-compare"><thead><tr><th scope="col">Per portion</th><th scope="col">${escape(first.title)}</th><th scope="col">${escape(second.title)}</th></tr></thead><tbody><tr><th scope="row">Score per 100 g</th><td>${Math.round(left.rank.rank)}/100</td><td>${Math.round(right.rank.rank)}/100</td></tr>
    ${nutrientIds.map((id) => {
      const { name, unit } = nutrientComponent(id);
      return `<tr><th scope="row">${name}</th><td>${value(nutrient(left, id), unit)}</td><td>${value(nutrient(right, id), unit)}</td></tr>`;
    }).join("")}</tbody></table>`;
}
