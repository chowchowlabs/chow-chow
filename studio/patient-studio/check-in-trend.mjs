// Only explicit bloating observations can supply a rating. Other symptoms and
// general comfort check-ins do not tell us whether bloating occurred.
export function bloatingRating(entry) {
  if (entry.type === "Check-in" && entry.bloatingRecall === "unsure") return "unsure";
  if (entry.type !== "Symptom") return null;
  if (["yes", "no"].includes(entry.bloatingRecall)) return entry.bloatingRecall;
  const title = entry.title?.trim().toLowerCase();
  if (/^(?:(?:mild|moderate|severe) )?bloating$/.test(title)) return "yes";
  return title === "no bloating" ? "no" : null;
}

export function calendarDays(start, end) {
  const days = [];
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86400000)
    days.push(new Date(t).toISOString().slice(0, 10));
  return days;
}

const labels = {yes:"Bloating", no:"No bloating", unsure:"Unsure", missing:"No check-in"};
const marks = {yes:"●", no:"○", unsure:"?", missing:"–"};

function dayRating(entries) {
  const ratings = entries.map(bloatingRating);
  return ["yes", "no", "unsure"].find(value => ratings.includes(value)) || "missing";
}

export function checkInTrend(entries, range, selected, {btn, esc, shortDate}) {
  const days = calendarDays(range.start, range.end);
  const groups = new Map(days.map(day => [day, []]));
  const evidence = range.ids && new Set(range.ids);
  for (const entry of entries) {
    if (bloatingRating(entry) && (!evidence || evidence.has(entry.id))) {
      groups.get(entry.aboutDate || entry.date)?.push(entry);
    }
  }

  const ratings = days.map(day => dayRating(groups.get(day)));
  const positive = ratings.filter(value => value === "yes").length;
  const rated = positive + ratings.filter(value => value === "no").length;
  const summary = rated ? `${positive} of ${rated} rated days included bloating.` : "No days with a bloating rating in this period.";
  const latest = days.findLast(day => groups.get(day).length);
  const selectedDay = groups.has(selected) ? selected : latest || days.at(-1);
  const weekdayFormat = new Intl.DateTimeFormat("en-US", {weekday:"short", timeZone:"UTC"});
  const cells = days.map((day, i) => {
    const rating = ratings[i];
    return `<button type="button" class="trend-date" data-a="check-in-day" data-date="${day}"
      aria-pressed="${day === selectedDay}" aria-label="${esc(shortDate(day) + ", " + labels[rating])}">
      <small>${weekdayFormat.format(new Date(day))}</small><b>${Number(day.slice(-2))}</b>
      <span data-rating="${rating}">${marks[rating]}</span></button>`;
  }).join("");
  const legend = Object.entries(labels)
    .filter(([key]) => key !== "unsure" || ratings.includes(key))
    .map(([key, label]) => `<span>${marks[key]} ${label}</span>`).join("");

  const records = groups.get(selectedDay) || [];
  const sources = records.map(entry => btn(esc(entry.title), "entry", {id:entry.id}, "link-btn")).join("");
  // A retrospective check-in belongs to the day it describes. Its journal
  // link must still open the day on which the answer was actually logged.
  const sourceDates = records.length ? new Set(records.map(entry => entry.date)) : [selectedDay];
  const links = Array.from(sourceDates, date => btn(
    date === selectedDay ? "View day in Journal" : "View journal day from " + shortDate(date),
    "journal-day", {date}, "link-btn",
  )).join("");
  return `<section class="checkin-chart"><h2 id="health-detail-title" tabindex="-1">Bloating check-ins</h2>
    <p>${summary}</p><div class="checkin-days">${cells}</div><div class="checkin-legend">${legend}</div></section>
    <section class="checkin-source"><h3>${esc(shortDate(selectedDay))}</h3>
    ${sources || "<p>No check-in recorded.</p>"}${links}</section>`;
}
