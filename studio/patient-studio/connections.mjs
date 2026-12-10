const columns = ["date", "time", "type", "title", "value", "unit", "source"];
export const connectionHeader = columns.join(",");

function readRows(text) {
  const rows = [];
  let row = [], field = "", quoted = false, closed = false;
  const endField = () => {
    row.push(field.trim());
    field = "";
    closed = false;
  };
  const endRow = () => {
    endField();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else field += char;
    } else if (char === ",") endField();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else if (char === '"' && !field && !closed) quoted = true;
    else if (closed || char === '"') throw Error("Check the CSV quotation marks.");
    else field += char;
  }
  if (quoted) throw Error("A quoted field is missing its closing quote.");
  endRow();
  return rows;
}

export function readConnectionFile(text) {
  const [header, ...rows] = readRows(text.replace(/^\uFEFF/, ""));
  if (header?.map((field) => field.toLowerCase()).join(",") !== connectionHeader) {
    throw Error("Use the column names shown in the CSV format.");
  }
  if (!rows.length) throw Error("The CSV has no measurement rows.");
  if (rows.length > 10000) throw Error("Import up to 10,000 rows at a time.");
  return rows.map(([date, time, metric, title, raw, units, source = ""], i) => {
    const type = metric?.toLowerCase();
    const value = Number(raw);
    const day = new Date(date + "T00:00:00Z");
    const duration = ["walking", "exercise", "sleep"].includes(type);
    const timeUnit = /^(min|mins|minutes?)$/i.test(units) ? "min" : /^(h|hrs?|hours?)$/i.test(units) ? "h" : null;
    const unit = duration ? timeUnit : type === "glucose" ? "mg/dL" : units;
    if (rows[i].length !== columns.length || !/^\d{4}-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(+day) || day.toISOString().slice(0, 10) !== date ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      !["glucose", "walking", "exercise", "sleep", "measurement"].includes(type) ||
      !title || title.length > 120 || !source || source.length > 120 ||
      !raw || !Number.isFinite(value) || (type !== "measurement" && value <= 0) ||
      !units || units.length > 30 || !unit || (!duration && unit.toLowerCase() !== units.toLowerCase())) {
      throw Error(`Check the date, time, type, value, units and source on data row ${i + 1}.`);
    }
    return {
      date, time, title, value, unit, source, type: "Measurement",
      metric: type === "measurement" ? undefined : type,
    };
  });
}

export function newMeasurements(records, entries) {
  const key = (e) => JSON.stringify([e.date, e.time, e.metric ?? "", e.title.toLowerCase(),
    Number(e.value), e.unit?.toLowerCase(), e.source?.toLowerCase()]);
  const known = new Set(entries.filter((e) => e.type === "Measurement").map(key));
  return records.filter((e) => {
    const id = key(e);
    if (known.has(id)) return false;
    known.add(id);
    return true;
  });
}
