import { network, layout } from "./viewer.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { buildGraph, calculate, grams, interpret, literalPlan } from "./graph.mjs";
import { growth } from "./growth.mjs";

const d = JSON.parse(readFileSync(new URL("./reference.json", import.meta.url)));
const start = buildGraph(d);
const run = (g, q, model, current = g.recipes[0]) =>
  interpret(d, g, current, q, literalPlan(g, d, q) ?? model);
const titles = (answer) => answer.rows.map((r) => r.recipe.title);

test("distinct recipe versions and traceable ingredient references", () => {
  assert.equal(start.recipes.length, 10);
  assert.equal(start.edges.size, 39);
  assert.equal(new Set(d.recipes.map((x) => x.id)).size, d.recipes.length);
  for (const recipe of d.recipes) {
    assert.ok(recipe.servings > 0 && recipe.hosts >= 1);
    assert.ok(new URL(recipe.url).hostname);
    for (const [name, quantity, u] of recipe.inputs) {
      const food = d.foods[name];
      assert.ok(food.fdc);
      if (quantity !== null) assert.ok(grams(food, quantity, u) > 0, name);
    }
  }
});

test("an existing question changes after each snapshot without changing earlier answers", () => {
  const q = "What recipes use eggs and milk?";
  const first = run(start, q);
  const { before, after, introduced, shared } = growth(d, [], [], d.recipes[10]);
  assert.deepEqual(titles(first), ["Banana bread", "French toast"]);
  assert.deepEqual(titles(run(after, q)), [...titles(first), "Pancakes"]);
  assert.deepEqual(titles(run(before, q)), titles(first));
  assert.equal(shared.length, 6);
  assert.deepEqual(introduced, ["margarine"]);
  assert.equal(after.edges.size, 40);
  assert.equal(start.edges.has("margarine"), false);
});

test("new records need no changes to query or nutrition logic", () => {
  const recipe = {
    title: "Unseen dish",
    id: "new",
    private: true,
    servings: 2,
    inputs: [
      ["banana", 100, "g"],
      ["rolled grain", 12, "g"],
    ],
  };
  const g = growth(d, [], [], recipe);
  assert.equal(g.before.edges.has("rolled grain"), false);
  assert.equal(g.after.edges.get("rolled grain").size, 1);
  assert.equal(g.after.related(recipe)[0].recipe.title, "Banana bread");
  const energy = calculate(d, recipe).totals.Energy;
  assert.equal(energy.value, 44.5);
  assert.equal(energy.complete, false);
});

test("known and unknown amounts stay distinct. Incomplete records do not win rankings", () => {
  const base = calculate(d, start.recipes[0]);
  assert.equal(base.totals.Energy.known, 8);
  assert.equal(base.rows.length, 11);
  assert.equal(base.rows.find((i) => i.name === "salt").portion, null);
  assert.equal(grams(d.foods.egg, 1, "bowl"), null);
  assert.equal(grams(d.foods.tahini, 0.25, "cup"), 60);
  const ranked = run(start, "Which has the most protein?");
  assert.equal(ranked.rows.length, 9);
  assert.equal(ranked.rows[0].recipe.title, "Shakshuka");
  assert.ok(!titles(ranked).includes("Hummus"));
});

test("a fraction of a serving is different from half a batch or half an ingredient", () => {
  const s = run(start, "I ate half a serving of banana bread");
  const b = run(start, "I ate half the whole batch of banana bread", { intent: "inspect", fraction: 0.5 });
  assert.equal(s.servings, 0.5);
  assert.equal(b.servings, 7);
  const a = calculate(d, s.recipe, s.servings);
  assert.ok(Math.abs(a.totals.Energy.value - 87.00214) < 0.0001);
  assert.equal(a.rows.find((x) => x.name === "banana").portion, 250 / 28);
});

test("a personal correction is scoped and can be recalled by name", () => {
  const source = structuredClone(d.recipes[1]);
  const { recipe } = run(start, "My banana bread uses half the sugar");
  const mine = buildGraph(d, [], [{ ...recipe, id: "mine" }]);
  assert.deepEqual(source, d.recipes[1]);
  const recall = run(mine, "What’s in my usual banana bread?");
  assert.equal(recall.recipe.id, "mine");
  assert.equal(recall.recipe.inputs.find((r) => r[0] === "sugar")[1], 90);
  assert.equal(run(mine, "banana bread").recipe.id, source.id);
  assert.throws(() => run(start, "What’s in my usual banana bread?"), /personal/);
});

test("unrecognized dishes cannot silently change the open recipe", () => {
  assert.throws(
    () =>
      run(start, "I had some mushroom stew", {
        target: "Hummus",
        intent: "change",
        changes: [{ op: "remove", food: "salt" }],
      }),
    /No exact/,
  );
});

test("multi-ingredient filters include canned tomato, without matching unrelated compounds", () => {
  assert.deepEqual(titles(run(start, "Which recipes use garlic but no tomato?")), ["Hummus"]);
  assert.deepEqual(titles(run(start, "Which dishes have garlic?")), [
    "Hummus",
    "Guacamole",
    "Shakshuka",
    "Pico de gallo",
  ]);
  assert.ok(!titles(run(start, "Which recipes have sugar?")).includes("Peanut butter cookies"));
  assert.deepEqual(titles(run(start, "Which dishes use blueberries?")), []);
});

test("a new private recipe grows one profile and updates its own nutrients", () => {
  const q = "My invention has 40g oats and 60g blueberries, makes two servings";
  const { recipe } = run(start, q, {
    target: "Invention",
    intent: "create",
    yield: 2,
    changes: [
      { op: "add", food: "oats", amount: 40, unit: "g" },
      { op: "add", food: "blueberries", amount: 60, unit: "g" },
    ],
  });
  const { after } = growth(d, [], [], recipe);
  assert.deepEqual(titles(run(after, "Which dishes use blueberries?")), ["Invention"]);
  assert.deepEqual(titles(run(start, "Which dishes use blueberries?")), []);
  assert.equal(calculate(d, recipe).rows[1].portion, 30);
});

test("shared ingredient questions traverse the active graph", () => {
  const g = buildGraph(d, [d.recipes[10].id]);
  const answer = run(g, "What do pancakes and banana bread share?");
  assert.match(answer.title, /milk/);
  assert.match(answer.title, /egg/);
  assert.doesNotMatch(answer.title, /margarine/);
});

test("a second source with the same title requires a choice and respects the open version", () => {
  const variant = d.recipes.at(-1);
  const g = buildGraph(d, [variant.id]);
  const choices = run(g, "What’s in guacamole?");
  assert.equal(choices.rows.length, 2);
  assert.equal(run(g, "What’s in guacamole?", null, variant).recipe.id, variant.id);
  assert.throws(
    () => run(g, "Half a serving of mushroom stew", { intent: "inspect", target: "current" }),
    /No exact/,
  );
});

test("the starting snapshot is configured by data", () => {
  const tiny = { ...d, initialCount: 1 };
  const { before, after } = growth(tiny, [], [], tiny.recipes[1]);
  assert.equal(before.recipes.length, 1);
  assert.equal(after.recipes.length, 2);
});

test("the viewer counts unique recipe-food links and preserves repeated quantities", () => {
  const base = network(start.recipes);
  assert.equal(base.nodes.size, 49);
  assert.equal(base.links.length, 79);
  const next = network(d.recipes.slice(0, 11));
  assert.equal(next.nodes.size, 51);
  assert.equal(next.links.length, 86);
  const repeated = network([
    {
      id: "x",
      title: "x",
      inputs: [
        ["salt", null, "unspecified"],
        ["salt", 2, "g"],
      ],
    },
  ]);
  assert.equal(repeated.links.length, 1);
  assert.deepEqual(repeated.nodes.get("food:salt").neighbors.get("dish:x"), [
    [null, "unspecified"],
    [2, "g"],
  ]);
});
test("viewer layout is deterministic and same-titled sources remain separate", () => {
  const first = layout(network(d.recipes));
  const second = layout(network(d.recipes));
  assert.equal([...first.values()].filter((n) => n.label === "Guacamole").length, 2);
  for (const [id, n] of first) {
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
    assert.equal(n.x, second.get(id).x);
    assert.equal(n.y, second.get(id).y);
  }
});
