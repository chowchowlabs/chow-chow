import { buildGraph, normalize } from "./graph.mjs";

// A new snapshot and a personal edit use the same comparison. The graph is
// rebuilt from the immutable records, so preview and undo need no mutation.
export function growth(data, ids, personal, record) {
  const before = buildGraph(data, ids, personal);
  const after = record.private
    ? buildGraph(data, ids, [
        record,
        ...personal.filter((r) => normalize(r.title) !== normalize(record.title)),
      ])
    : buildGraph(data, [...ids, record.id], personal);
  const ingredients = [...new Set(record.inputs.map((x) => x[0]))];
  const introduced = ingredients.filter((n) => !before.edges.has(n));
  const shared = ingredients.filter((n) => before.edges.has(n));
  const connected = before.related(record);
  // Pick a pair that already has answers to show how an existing query changes.
  const pairs = shared.flatMap((a, i) => shared.slice(i + 1).map((b) => [a, b]));
  const pair = pairs.sort((a, b) => before.filter(b, []).length - before.filter(a, []).length)[0];
  const query = pair?.length && before.filter(pair, []).length ? pair : [shared[0] ?? introduced[0]];
  return { before, after, record, introduced, shared, connected, query };
}
