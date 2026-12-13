import assert from "node:assert/strict";
import {test} from "node:test";
import {effectiveRecipeQuestion, recommendFromCatalog} from "../studio/chow-chow-host/hybrid-catalog.mjs";

test("changing a time limit preserves the ingredient and replaces the old limit", () => {
  const query = effectiveRecipeQuestion("Up to 30 minutes", "Chickpeas under 10 minutes");
  assert.match(query, /chickpeas/i);
  assert.match(query, /up to 30 minutes/i);
  assert.doesNotMatch(query, /10 minutes/);
});

test("exclude a named ingredient even in a joined publisher line, including across pages", async t => {
  const records = ["oil2 cloves Minced Garlic", "tomato", "onion", "garlic powder", "parsley"];
  t.mock.method(globalThis, "fetch", async url => {
    const offset = Number(url.searchParams.get("offset")), limit = Number(url.searchParams.get("limit"));
    const items = records.slice(offset, offset + limit).map((line, i) => ({slug: String(offset + i), ingredients: [line]}));
    return Response.json({items, rules: ["exclude listed ingredient: garlic"], eligibleCount: records.length, more: offset + items.length < records.length});
  });
  const options = {mode: "keywords", question: "tomato", filters: {exclude: ["garlic"]}, limit: 2};
  const first = await recommendFromCatalog(options, {}, undefined);
  assert.deepEqual(first.items.map(item => item.slug), ["1", "2"]);
  assert.equal(first.more, true);
  const second = await recommendFromCatalog({...options, offset: first.nextOffset}, {}, undefined);
  assert.deepEqual(second.items.map(item => item.slug), ["4"]);
  assert.equal(second.more, false);
});

test("a soup refinement returns a recipe instead of a roundup or a list of side dishes", async t => {
  assert.equal(effectiveRecipeQuestion("Soups only", "Lentil recipes"), "Lentil soup");
  const items = [
    {title: "27 Best Ground Beef Soups", steps: ["Have a look at our list of Ground Beef Soup Recipes."]},
    {title: "50 Vegan Lentil Recipes: Burgers, Soups, Salad & More!", steps: ["Roast cashews for the salad."]},
    {title: "What To Serve With Lentil Soup", steps: ["Make lentil soup using your favorite recipe."]},
    {title: "Lentil and carrot soup", steps: ["Simmer the lentils and carrots until tender."]},
  ];
  t.mock.method(globalThis, "fetch", async () => Response.json({items, rules: ["soup"], more: false}));
  const result = await recommendFromCatalog({mode: "keywords", question: "lentil soup"}, {});
  assert.deepEqual(result.items.map(recipe => recipe.title), ["Lentil and carrot soup"]);
});
