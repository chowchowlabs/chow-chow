export const trackerGroups = {
  activity: "What I did or took",
  feeling: "How I felt",
  measurement: "What was measured",
};

export const fieldKinds = {
  number: "Number or amount",
  duration: "Duration",
  rating: "Rating (1–5)",
  choice: "Choices",
  text: "Text",
};

const field = (id, label, kind, extra = {}) => ({ id, label, kind, ...extra });

export const builtInTrackers = [
  { id: "meal", name: "Meal", group: "activity", fields: [] },
  { id: "water", name: "Water", group: "activity", fields: [field("amount", "Amount", "number", { unit: "mL", min: 1, repeat: true })] },
  { id: "walking", name: "Walk", group: "activity", metric: "walking", fields: [field("duration", "Duration", "duration", { unit: "min", min: 1, max: 1440, repeat: true })] },
  { id: "exercise", name: "Exercise", group: "activity", metric: "exercise", fields: [
    field("activity", "Activity", "text", { repeat: true }),
    field("duration", "Duration", "duration", { unit: "min", min: 1, max: 1440, repeat: true }),
  ] },
  { id: "sleep", name: "Sleep", group: "activity", metric: "sleep", fields: [field("duration", "Duration", "duration", { unit: "h", min: 0.01, max: 24 })] },
  { id: "symptom", name: "Symptom", group: "feeling", fields: [
    field("symptom", "Symptom", "text", { repeat: true }),
    field("severity", "Severity (1–5)", "rating", { optional: true }),
  ] },
  { id: "measurement", name: "Measurement", group: "measurement", fields: [
    field("name", "Measurement name", "text", { repeat: true }),
    field("value", "Value", "number"),
    field("unit", "Unit", "text", { repeat: true }),
  ] },
  { id: "lab", name: "Test result", group: "measurement", fields: [] },
  { id: "note", name: "Note", group: "note", fields: [] },
];

export function journalTrackers(state) {
  return [...builtInTrackers, ...(state.trackers || []).filter(tracker => tracker.p === state.profile && !tracker.archived)];
}

export function entryTrackerId(entry) {
  if (entry.trackerId) return entry.trackerId;
  if (entry.type === "Meal") return "meal";
  if (entry.type === "Symptom" || entry.type === "Check-in") return "symptom";
  if (entry.type === "Lab") return "lab";
  if (entry.type === "Measurement") {
    if (entry.metric === "lab" || /^(crp|fecal calprotectin)$/i.test(entry.title)) return "lab";
    if (["walking", "exercise", "sleep"].includes(entry.metric)) return entry.metric;
    const title = String(entry.title ?? "").trim().toLowerCase();
    if (/^(walk|walking)( duration)?$/.test(title)) return "walking";
    if (/^(exercise|workout|physical activity|running|cycling|swimming)( duration)?$/.test(title)) return "exercise";
    if (/^(sleep|asleep|time asleep|sleep duration|hours slept)$/.test(title)) return "sleep";
    return "measurement";
  }
  if (entry.type === "Note") return "note";
  return null;
}

export function entryGroup(entry, trackers) {
  const tracker = trackers.find(item => item.id === entryTrackerId(entry));
  return tracker?.group || entry.trackerGroup || (entry.type === "Drink" ? "activity" : null);
}

export function trackerFields(tracker, entry) {
  return tracker.fields.map(field => {
    const saved = entry?.trackerValues?.find(item => item.id === field.id);
    if (saved) return saved;
    const legacyValues = {
      duration: entry?.value, activity: entry?.title, symptom: entry?.title,
      amount: entry?.ml, name: entry?.title, value: entry?.value, unit: entry?.unit,
    };
    if (field.id === "duration" && field.unit === "min" && /^h(ours?|rs?)?$/i.test(entry?.unit || "")) {
      legacyValues.duration = Number(legacyValues.duration) * 60;
    }
    if (field.id === "duration" && field.unit === "h" && /^min(utes?|s)?$/i.test(entry?.unit || "")) {
      legacyValues.duration = Number(legacyValues.duration) / 60;
    }
    return { ...field, value: entry && !entry.trackerId ? (legacyValues[field.id] ?? "") : "" };
  });
}

export function repeatValues(tracker, entry) {
  const fields = trackerFields(tracker, entry);
  return Object.fromEntries(tracker.fields.filter(field => field.repeat).map(field => {
    const saved = fields.find(item => item.id === field.id);
    return [field.id, saved?.kind === field.kind && saved.unit === field.unit ? saved.value : ""];
  }));
}

export function readTrackerFields(fields, values) {
  return fields.map(field => {
    const raw = String(values[field.id] ?? "").trim();
    if (!raw) {
      if (field.optional) return { ...field, value: null };
      throw Error("Enter " + field.label.toLowerCase() + ".");
    }
    let value = raw;
    if (["rating", "number", "duration"].includes(field.kind)) {
      value = Number(raw);
      const min = field.kind === "rating" ? 1 : (field.min ?? -Infinity);
      const max = field.kind === "rating" ? 5 : (field.max ?? Infinity);
      if (!Number.isFinite(value) || value < min || value > max || (field.kind === "rating" && !Number.isInteger(value))) {
        throw Error("Check the value for " + field.label.toLowerCase() + ".");
      }
    }
    if (field.kind === "choice" && !field.options.includes(value)) throw Error("Choose a value for " + field.label.toLowerCase() + ".");
    if (raw.length > 160) throw Error("Keep " + field.label.toLowerCase() + " to 160 characters.");
    return { ...field, value };
  });
}

export function readLabResults(rows) {
  const results = rows.map(({ name, value, unit }) => ({
    name: String(name ?? "").trim(), value: String(value ?? "").trim(), unit: String(unit ?? "").trim(),
  })).filter(row => row.name || row.value || row.unit);
  if (!results.length || results.some(row => !row.name || !row.value)) throw Error("Enter a test name and result for each row.");
  return results;
}

export function repeatLab(entry) {
  return (entry?.labResults || (entry?.title && entry?.value != null ? [{ name: entry.title, unit: entry.unit }] : []))
    .map(({ name, unit }) => ({ name, unit, value: "" }));
}

export function trackerRecord(tracker, fields, { name, notes, date, time, labResults }) {
  const values = Object.fromEntries(fields.map(field => [field.id, field.value]));
  const record = {
    trackerId: tracker.id, trackerName: tracker.name, trackerGroup: tracker.group,
    trackerVersion: tracker.version || 1, trackerValues: fields,
    date, time, notes, title: tracker.name, type: "Tracker",
  };
  if (tracker.metric) Object.assign(record, {
    type: "Measurement", title: values.activity || tracker.name, metric: tracker.metric,
    value: values.duration, unit: fields.find(field => field.id === "duration").unit, source: "Patient-entered measurement",
  });
  if (tracker.id === "symptom") Object.assign(record, { type: "Symptom", title: values.symptom });
  if (tracker.id === "measurement") Object.assign(record, {
    type: "Measurement", title: values.name, value: values.value, unit: values.unit, source: "Patient-entered measurement",
  });
  if (tracker.id === "lab") Object.assign(record, {
    type: "Lab", title: name || labResults.map(row => row.name).join(", "), labResults,
  });
  if (tracker.id === "note") Object.assign(record, { type: "Note", title: name || "Note" });
  return record;
}
