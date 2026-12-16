import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { foodQuery } from "../native/food-query.mjs";
const require = createRequire(import.meta.url);
const {
  chromium,
} = require("../../../../studio/patient-studio/node_modules/playwright-core");
const root = "http://127.0.0.1:18796/",
  native = "http://127.0.0.1:18797/";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const issues = [];
  for (const [width, colorScheme, size] of [
    [1180, "light", 100],
    [375, "dark", 100],
    [320, "light", 145],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: 910 },
      colorScheme,
    });
    page.on("pageerror", (e) => issues.push(e.message));
    await page.goto(root);
    await page
      .locator("#facts")
      .getByText(/821 recipes/)
      .waitFor();
    await page.evaluate(
      (value) => (document.documentElement.style.fontSize = value + "%"),
      size,
    );
    await page.evaluate(() => document.fonts.ready);
    await page.locator("#q").focus();
    assert.equal(
      await page.locator("#q").evaluate((n) => n.matches(":focus-visible")),
      true,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.SHOTS)
      await page.screenshot({
        path: process.env.SHOTS + "/evidence-" + width + ".png",
        fullPage: true,
      });
    await page.getByRole("button", { name: "Inferred", exact: true }).click();
    assert.match(
      await page.locator("#native").getAttribute("href"),
      /mode=inferred/,
    );
    await page.locator("#s").fill("725342447268");
    await page.locator("#s").press("Enter");
    await page.locator("#results button").first().click();
    await page.getByText(/GTIN 00725342447268/).waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (width > 800) {
      await page.getByRole("button", { name: "A cup of flour" }).click();
      await page.getByText(/529 host medians/).waitFor();
      await page.getByRole("button", { name: "Missing dressing" }).click();
      await page.getByText(/A full total is withheld/).waitFor();
    }
    await page.close();
  }
  assert.deepEqual(issues, []);
  const state = await (await fetch(native + "api/")).json();
  assert.equal(state.mode, "READ_ONLY");
  for (const mode of ["raw", "inferred", "both"]) {
    const q = foodQuery(
      new URLSearchParams({ layer: "4", food: "101879700", mode }),
    );
    const response = await fetch(native + "api/cypher", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: q }),
    });
    const data = await response.json();
    assert.ok(response.ok, data.error);
    const labels = data.rows.map((r) => r.r._label);
    assert.equal(labels.includes("POSSIBLE_ALIAS"), mode !== "raw");
    assert.equal(labels.includes("CONTAINS"), mode !== "inferred");
  }
  const page = await browser.newPage({
    viewport: { width: 1310, height: 900 },
  });
  const wait = page.waitForResponse((r) => r.url().endsWith("/api/cypher"));
  await page.goto(native + "?layer=4&food=101879700&mode=both");
  const r = await wait;
  assert.equal(r.status(), 200);
  assert.ok((await r.json()).rows.some((r) => r.r._label === "POSSIBLE_ALIAS"));
  await page.waitForTimeout(5500);
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + "/layer-native.png" });
  console.log(
    "Desktop, mobile, enlarged text, keyboard, search, agent, three Cypher presets and read-only native deep link passed.",
  );
} finally {
  await browser.close();
}
