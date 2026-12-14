// Exercise the hosted mobile entry points with an isolated journal.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium, webkit} from "playwright-core";
import {localDay} from "../home-context.mjs";

const today = localDay();
const record = (id, time, title, extra = {}) => ({id, time, title, p:"mira", date:today, type:"Meal", ...extra});
const journal = {
  profile:"mira", profiles:{mira:"Alex"}, notes:[], drafts:[], threads:[],
  entries:[
    record("untimed", "", "Berries"),
    record("soup", "12:15", "Soup with toast", {mealPeriod:"Lunch", reportedFoods:[{name:"Lentil soup"}, {name:"Sourdough toast"}]}),
    record("cake", "15:38", "Birthday cake with cream topping and Diet Coke", {foodLog:{foods:[
      {name:"Birthday cake with cream topping", amount:"100 g"}, {name:"Diet Coke", amount:"12 fl oz"}]}}),
    record("coffee", "08:10", "Coffee", {type:"Drink"}),
    record("other", "23:59", "Other profile’s dinner", {p:"leo"})
  ]
};

for (const engine of [webkit, chromium]) {
  const browser = await engine.launch(engine === chromium ? {channel:"chrome"} : {});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}, isMobile:true, hasTouch:true, colorScheme:"dark"});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    let state = structuredClone(journal), revision = 1;
    await page.route("http://studio.test/**", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path.startsWith("/patient/studio/")) {
        const file = path.split("/").pop() || "index.html";
        return route.fulfill({body:await readFile(new URL("../../web/patient/studio/" + file, import.meta.url)),
          contentType:file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : file.endsWith(".svg") ? "image/svg+xml" : "text/html"});
      }
      if (path === "/api/journal" && route.request().method() === "PUT") {
        state = route.request().postDataJSON().state;
        revision++;
      }
      return route.fulfill({json:path === "/api/journal" ? {revision,displayName:"Alex",state} : {}, headers:{"x-avocado-journal":"mobile-test"}});
    });
    const base = "http://studio.test/patient/studio/";
    await page.goto(base);
    const latest = page.locator(".latest-meal-card");
    await latest.waitFor();
    assert.deepEqual(await latest.locator("strong").allTextContents(), ["Birthday cake with cream topping","Diet Coke"]);
    const fonts = await latest.locator("strong").evaluateAll(names => names.map(n => getComputedStyle(n).font));
    assert.equal(fonts[0], fonts[1]);
    assert.doesNotMatch(await latest.innerText(), /lunch|snack|dinner/i);
    await latest.getByRole("button", {name:/Diet Coke/}).click();
    await page.getByRole("button", {name:"Close dialog"}).click();
    await latest.getByRole("button", {name:"Add a check-in"}).click();
    await page.getByLabel("Comfortable", {exact:true}).check();
    await page.getByRole("button", {name:"Save check-in"}).click();
    await latest.getByRole("button", {name:"View check-in"}).waitFor();
    await latest.getByLabel("Meal options").click();
    await latest.getByRole("button", {name:"Skip today"}).click();
    await page.getByRole("button", {name:"Show latest meal"}).click();
    const nav = page.locator("#app-nav");
    await nav.getByRole("button", {name:"Journal"}).click();
    const day = page.locator(".day-journal");
    await day.waitFor();
    const list = day.locator(".day-section");
    assert.ok((await list.locator("h3").allTextContents()).includes("Afternoon"));
    assert.equal(await list.last().locator("h3").textContent(), "Time not recorded");
    const soup = day.locator('[data-id="soup"]');
    assert.match(await soup.innerText(), /Lunch · 12:15 pm/);
    assert.match(await soup.innerText(), /Lentil soup & Sourdough toast/);
    assert.doesNotMatch(await day.locator('[data-id="cake"]').innerText(), /lunch|snack/i);
    assert.equal(await day.locator('[data-id="other"]').count(),0);
    assert.match(await day.locator('[data-id="untimed"]').innerText(), /Berries/);
    await page.reload();
    await day.waitFor();
    await soup.click();
    await page.getByRole("button", {name:"Close dialog"}).click();
    await day.getByText("Journal views", {exact:true}).click();
    await day.getByRole("button", {name:"Trends"}).click();
    assert.match(page.url(), /#trends$/);
    await page.goto(base + "?open=journal#journal");
    await day.waitFor();
    for (const width of [320,390,430]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await day.evaluate(e => e.scrollWidth <= e.clientWidth));
    }
    assert.deepEqual(errors, []);
    console.log(engine.name() + " passed mobile latest meal, day grouping, occasions, check-in, details and routes.");
  } finally { await browser.close(); }
}
