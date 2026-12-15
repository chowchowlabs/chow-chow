// Run against a disposable loopback server and fresh browser storage.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
const requireStudio = createRequire(new URL("../../studio/patient-studio/package.json", import.meta.url));
const { chromium } = requireStudio("playwright-core");
const postgres = process.argv.includes("--postgres");
const corpus = process.env.FOOD_GRAPH_DIR;
const server = spawn(
  "python3",
  [
    "server.py",
    "--port",
    "0",
    ...(postgres ? ["--postgres"] : []),
    ...(corpus ? ["--corpus", corpus] : []),
  ],
  {
    cwd: new URL(".", import.meta.url),
    stdio: ["ignore", "pipe", "inherit"],
  },
);
let browser;
try {
  const lines = createInterface({ input: server.stdout });
  const { value } = await lines[Symbol.asyncIterator]().next();
  const url = value?.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
  assert.ok(url, "Local server failed to start");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForSelector(".dish");
  await page.evaluate(() => document.fonts.ready);
  for (const [width, colorScheme, size] of [
    [1250, "light", 100],
    [365, "dark", 135],
    [320, "light", 140],
    [1150, "dark", 100],
  ]) {
    await page.setViewportSize({ width, height: 970 });
    await page.emulateMedia({ colorScheme });
    await page.evaluate((x) => (document.documentElement.style.fontSize = x + "%"), size);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  await page.click("#switch-view");
  await page.waitForSelector("#network g");
  assert.equal(await page.locator("#journal").isVisible(), false);
  assert.equal(await page.locator("#network g").count(), 49);
  assert.equal(await page.locator("#network line").count(), 79);
  if (postgres) {
    assert.match(await page.innerText("#storage"), /PostgreSQL 17.*79 archive links/);
    const bad = await page.evaluate(() =>
      fetch("/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ add: "not-an-archive-id" }),
      }).then((r) => r.status),
    );
    assert.equal(bad, 400);
  }
  for (const [width, size] of [
    [365, 135],
    [320, 140],
    [1250, 100],
  ]) {
    await page.setViewportSize({ width, height: 970 });
    await page.evaluate((x) => (document.documentElement.style.fontSize = x + "%"), size);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  await page.click("#play");
  await page.waitForFunction(() => document.querySelector("#step").value === "1");
  await page.click("#play");
  assert.equal(await page.locator("#network line").count(), 11);
  await page.locator("#step").press("End");
  await page.locator('[data-id="food:egg"]').press("Enter");
  assert.match(await page.innerText("#node-info"), /Used in · 5/);
  await page.click("#isolate");
  assert.equal(await page.locator("#network line").count(), 5);
  await page.click("#insert");
  await page.waitForFunction(() => document.querySelectorAll("#network line").length === 86);
  assert.match(await page.innerText("#delta"), /6 reused ingredients.*margarine/);
  if (postgres) assert.match(await page.innerText("#storage"), /86 archive links/);
  await page.reload();
  await page.waitForSelector("#network g");
  assert.equal(await page.locator("#network line").count(), 86);
  await page.fill("#find-node", "margarine");
  await page.click('[data-node="food:margarine"]');
  assert.match(await page.innerText("#node-info"), /Pancakes/);
  await page.click("#rewind");
  await page.waitForFunction(() => document.querySelectorAll("#network line").length === 79);
  await page.click("#switch-view");
  await page.waitForSelector("#question");
  async function ask(question) {
    await page.fill("#question", question);
    await page.click("#ask button");
    await page.waitForSelector("#ask button:enabled", { timeout: 60000 });
  }
  await ask("What recipes use eggs and milk?");
  assert.equal(await page.locator("#answer .result").count(), 2);
  await page.click("[data-add]");
  await page.waitForFunction(() => document.querySelectorAll("#answer .result").length === 3);
  assert.match(await page.innerText("#answer"), /Pancakes/);
  for (let i = 0; i < 2; i++) {
    await page.click("#next");
    await page.click("[data-add]");
    await page.waitForFunction(
      (n) => document.querySelector("#stats").textContent.startsWith(n + " recipes"),
      12 + i,
    );
  }
  await page.reload();
  await page.waitForSelector(".dish");
  assert.match(await page.innerText("#stats"), /13 recipes/);
  await page.click("[data-reset]");
  await page.waitForFunction(() => document.querySelector("#stats").textContent.startsWith("10 recipes"));
  await ask("My banana bread uses half the sugar");
  await page.click("#save");
  await page.reload();
  await page.waitForSelector(".dish");
  assert.match(await page.innerText(".summary"), /149.13/);
  await page.selectOption("#profile", "Demo B");
  assert.doesNotMatch(await page.innerText("#library"), /My version/);
  await page.selectOption("#profile", "Demo A");
  assert.match(await page.innerText("#library"), /My version/);
  await page.click("#switch-view");
  await page.waitForSelector("#network .private-node");
  await page.click("#insert");
  await page.waitForFunction(() => document.querySelector("#delta").textContent.includes("Pancakes"));
  assert.equal(await page.locator("#network .private-node").count(), 1);
  await page.uncheck("#mine");
  assert.equal(await page.locator("#network .private-node").count(), 0);
  await page.check("#mine");
  await page.selectOption("#profile", "Demo B");
  assert.equal(await page.locator("#network .private-node").count(), 0);
  await page.selectOption("#profile", "Demo A");
  await page.click("#switch-view");
  await page.waitForSelector("#question");
  if (process.argv.includes("--model")) {
    await ask(
      "Make a new recipe named Blue bowl with 40g oats, 60g blueberries and 100g yogurt. Makes 2 servings.",
    );
    assert.match(await page.innerText(".dish"), /Blue bowl/i);
    await page.click("#save");
    await ask("Which dishes use blueberries?");
    assert.match(await page.innerText("#answer"), /Blue bowl/i);
    await page.selectOption("#profile", "Demo B");
    await ask("Which dishes use blueberries?");
    assert.doesNotMatch(await page.innerText("#answer"), /Blue bowl/i);
  }
  if (corpus) {
    await page.goto(url + "explore");
    await page.waitForSelector("#start a");
    assert.equal(await page.inputValue("#query"), "");
    await page.getByRole("button", { name: "catsup", exact: true }).click();
    await page.waitForSelector("#evidence a");
    assert.equal(await page.innerText("#center h2"), "catsup");
    assert.match(await page.innerText("#evidence"), /ketchup.*|Ketchup/);
    assert.match(await page.innerText("#evidence"), /Cosine similarity/);
    await page.click('[data-mode="raw"]');
    assert.equal(await page.isVisible("#inferred"), false);
    const link = new URL(await page.getAttribute("#open-native", "href"));
    assert.equal(link.origin, "http://127.0.0.1:18795");
    assert.equal(link.searchParams.get("mode"), "raw");
    assert.equal(link.searchParams.get("food"), new URL(page.url()).hash.slice(1));
    assert.match(await page.innerText("#evidence"), /Line [0-9]+/);
    await page.click('[aria-label="Next raw connections"]');
    await page.waitForFunction(() => document.querySelector("#raw .branch small")?.textContent === "2");
    await page.click('[data-mode="inferred"]');
    assert.equal(await page.isVisible("#raw"), false);
    await page.click("#evidence [data-go]");
    await page.waitForFunction(() => document.querySelector("#center h2")?.textContent === "ketchup");
    await page.click('[data-mode="both"]');
    await page.selectOption("#scope", "usda");
    await page.fill("#query", "lentil curry with rice");
    await page.click("#search button");
    await page.locator("#results .result").filter({ hasText: "Lentil curry with rice" }).first().click();
    await page.waitForFunction(
      () => document.querySelector("#center h2")?.textContent === "Lentil curry with rice",
    );
    assert.match(await page.innerText("#raw"), /Lentil curry/);
    assert.match(await page.innerText("#evidence"), /60 g/);
    await page.locator("#raw .edge").first().click();
    await page.click("#evidence [data-go]");
    await page.waitForFunction(() => document.querySelector("#center h2")?.textContent === "Lentil curry");
    for (const [w, size] of [
      [390, 100],
      [320, 135],
      [1250, 100],
    ]) {
      await page.setViewportSize({ width: w, height: 980 });
      await page.evaluate((n) => (document.documentElement.style.fontSize = n + "%"), size);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), w);
    }
    await page.fill("#query", "<zzzwillnotmatch>");
    await page.waitForFunction(() =>
      document.querySelector("#results")?.textContent.includes("No matching foods"),
    );
    console.log("Archive search, source evidence, filters, pagination and graph traversal passed.");
  }
  assert.deepEqual(errors, []);
  console.log("Graph growth, persistence, profile switching and responsive layouts passed.");
} finally {
  server.kill();
  await browser?.close();
}
