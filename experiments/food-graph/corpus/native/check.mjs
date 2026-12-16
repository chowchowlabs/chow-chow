// Check the pinned archive through Explorer's actual driver and read-only API.
import assert from "node:assert/strict";
import { foodQuery } from "./food-query.mjs";

const api = "http://127.0.0.1:18795/api/";
const state = await (await fetch(api)).json();
assert.equal(state.mode, "READ_ONLY");
assert.equal(state.version, "0.23.1");
async function query(cypher) {
  const response = await fetch(api + "cypher", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: cypher }),
  });
  const { rows, error } = await response.json();
  assert.ok(response.ok, error);
  return rows;
}
const preset = (args) => foodQuery(new URLSearchParams(args));
assert.equal(preset({ food: "1 RETURN 7" }), preset({}));
const sample = await query(preset({}));
assert.equal(new Set(sample.map((row) => row.dish.id)).size, 8);
assert.ok(sample.every((row) => row.food.name === "hummus" && row.line._label === "CONTAINS"));
for (const mode of ["raw", "inferred", "both"]) {
  const rows = await query(preset({ food: "241311040", mode }));
  const labels = new Set(rows.map(({ r }) => r._label));
  assert.equal(labels.has("CONTAINS"), mode !== "inferred");
  assert.equal(labels.has("NAME_MATCH"), mode !== "raw");
  assert.ok(rows.every(({ a }) => a.name === "Lentil curry with rice"));
}
console.log("Verified native read-only mode, eight recipes and all three layer presets.");
