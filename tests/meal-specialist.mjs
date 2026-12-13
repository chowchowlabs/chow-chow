// Deterministic specialist execution, plus optional real HTTP routing on the same dataset.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { mealSpecialist } from "../studio/patient-studio/meal-specialist.mjs";
import { mealShortcutJournal } from "../studio/patient-studio/meal-shortcut.mjs";
const cases = JSON.parse(
  await readFile(new URL("./food-logging/specialist-cases.json", import.meta.url), "utf8"),
);
const meal = [
  { name: "cooked basmati rice", lowGrams: 180, highGrams: 270 },
  { name: "yellow dal", lowGrams: 120, highGrams: 180 },
];
const photo = "data:image/jpeg;base64,/9j/2Q==";
for (const spec of cases)
  test(spec.id, async () => {
    let db = { profile: "p", profiles: { p: "Test" }, entries: [], threads: [{ id: "t", p: "p" }] };
    let photos = 0,
      failed = false,
      server;
    const storage = {
      journalKey: "test",
      synced: true,
      async write(state) {
        if (spec.failFirstSave && state.entries.length && !failed) {
          failed = true;
          this.synced = false;
          return;
        }
        server = structuredClone(state);
        this.synced = true;
      },
    };
    const journal = mealShortcutJournal(
      () => db,
      storage,
      () => {},
    );
    const signal = new AbortController().signal;
    function connect() {
      return mealSpecialist({
        db,
        thread: db.threads[0],
        journal,
        storage,
        signal,
        otherTool: async ({ args }) =>
          args.food.includes("rice")
            ? {
                status: "matched",
                reference: { name: "Cooked rice" },
                nutrients: [{ name: "Energy", amount: 130, unit: "kcal" }],
              }
            : { status: "no_match" },
        capture: async () => {
          photos++;
          return photo;
        },
        request: async (url, body) => {
          if (url.endsWith("/analyze"))
            return { foods: spec.blurryFirst && photos === 1 ? [] : structuredClone(meal) };
          const original = spec.turns.find((t) => t.say === body.words);
          const t = body.extractIntake
            ? { say: original.say, action: "correct", ...original.intake }
            : original;
          const action = t.action || t.actions[0];
          if (process.env.MEAL_EVAL_URL) {
            const response = await fetch(process.env.MEAL_EVAL_URL + "/api/live/meal", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Origin: process.env.MEAL_EVAL_URL,
                Cookie: process.env.MEAL_EVAL_COOKIE,
              },
              body: JSON.stringify({ ...body, profile: process.env.MEAL_EVAL_PROFILE }),
            });
            assert.ok(response.ok, await response.clone().text());
            const plan = await response.json();
            assert.ok(
              (t.actions || [t.action]).includes(plan.action),
              JSON.stringify({ words: t.say, plan }),
            );
            return plan;
          }
          return {
            action,
            save: t.save || action === "save",
            nutrition: t.nutrition,
            reply: "Please clarify.",
            edits:
              t.food == null
                ? []
                : [{ index: t.food, quantity: t.quantity, unit: t.unit || "fraction", evidence: t.say }],
          };
        },
      });
    }
    let specialist = connect();
    async function turn(t, i) {
      const activity = [];
      const result = specialist.run(t.say, undefined, label => activity.push(label));
      if (t.error) {
        await assert.rejects(result, /save status/);
        return;
      }
      const answer = await result;
      for (const part of t.receiptIncludes || []) assert.ok(answer.text?.includes(part), answer.text);
      assert.equal(activity[0], "Reading your request…");
      if (t.action === "save" || t.save) {
        assert.equal(activity.at(-1), "Saving your meal…");
        assert.ok(answer.id);
        for (const food of server.entries[0].reportedFoods) assert.ok(answer.text.includes(food.eaten));
      }
      if (i === spec.reloadAfter) {
        db = structuredClone(server);
        specialist = connect();
      }
    }
    if (spec.parallel) await Promise.all(spec.turns.map(turn));
    else for (const [i, t] of spec.turns.entries()) await turn(t, i);
    assert.equal(photos, spec.photos);
    assert.equal(server.entries.length, spec.entries);
    if (spec.entries) {
      assert.deepEqual(
        server.entries[0].reportedFoods.map((f) => (f.consumed ? [f.eatenLowGrams, f.eatenHighGrams] : null)),
        spec.eaten,
      );
    } else
      assert.deepEqual(
        server.threads[0].mealLoggingDraft.foods.map((f) => f.consumed),
        spec.eaten,
      );
  });
