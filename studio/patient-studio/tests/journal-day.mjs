// Exercise the hosted mobile entry points with an isolated journal.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium, webkit} from "playwright-core";
import {localDay} from "../home-context.mjs";

const today = localDay();
const record = (id, time, title, extra = {}) => ({id, time, title, p:"mira", date:today, type:"Meal", ...extra});
const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0,10);
const journal = {
  profile:"mira", profiles:{mira:"Alex"}, notes:[], drafts:[], threads:[],
  entries:[
    record("untimed", "", "Berries"),
    record("soup", "12:15", "Soup with toast", {mealPeriod:"Lunch", reportedFoods:[{name:"Lentil soup"}, {name:"Sourdough toast"}]}),
    record("cake", "15:38", "Birthday cake with cream topping and Diet Coke", {foodLog:{foods:[
      {name:"Birthday cake with cream topping", amount:"100 g"}, {name:"Diet Coke", amount:"12 fl oz", grams:360, reference:{kind:"ref",id:92410320,name:"Soft drink, cola, diet"}}]}}),
    record("branded-cola","09:15","Diet Coke", {intakeProfileId:"test-profile",foodLog:{foods:[
      {name:"Diet Coke",amount:"12 fl oz",reference:{kind:"usda",id:"346428",name:"Diet Coke Can, 12 fl oz"},
        itemNutrition:{nutrients:{},units:{}}}]}}),
    record("coffee", "08:10", "Coffee", {type:"Drink"}),
    record("check", "15:40", "Mild bloating", {type:"Symptom"}),
    record("prior-check", "09:10", "No bloating", {type:"Symptom", date:yesterday}),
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
      if (path==="/api/profiles/test-profile/usda/foods/346428") {
        assert.equal(new URL(route.request().url()).searchParams.get("amount"),"12 fl oz");
        return route.fulfill({json:{description:"Diet Coke Can, 12 fl oz",portion_grams:null,
          nutrients:[{id:1003,name:"Protein",amount:"0.0",unit_name:"G"}]}});
      }
      if (path==="/api/library/food/fdc/346428") return route.fulfill({status:404,json:{error:"Food match no longer available."}});
      if (path==="/api/library/foods") return route.fulfill({json:{foods:[{code:92410350,name:"Soft drink, cola, decaffeinated, diet"}]}});
      if (path==="/api/library/confirmed-log") {
        const {foods}=route.request().postDataJSON();
        assert.equal(foods[1].amount,"360 g");
        return route.fulfill({json:{items:foods.map(f=>({reference:f.reference,grams:f.reference?360:100})),
          nutrition:{count:2,coverage:{},nutrients:{},units:{}}}});
      }
      if (path.startsWith("/patient/studio/")) {
        const file = path.split("/").pop() || "index.html";
        return route.fulfill({body:await readFile(new URL("../../web/patient/studio/" + file, import.meta.url)),
          contentType:file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : file.endsWith(".svg") ? "image/svg+xml" : "text/html"});
      }
      if (path === "/api/insights") return route.fulfill({json:{report:{since:yesterday,through:today,findings:[{
        key:"test-finding",kind:"comfortable-meal",title:"Test finding",summary:"Linked check-ins",
        visual:{meal:"Soup",comfortable:1,rated:2,missing:0},evidenceIds:["prior-check","check"]
      }],highlights:["test-finding"]}}});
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
    await page.locator('[data-a="open-drawer"]').click();
    await page.getByRole("button",{name:"Settings and household memory"}).click();
    await page.getByRole("button",{name:"Manage profiles"}).click();
    await page.locator(".profile-label strong").filter({hasText:"Alex"}).waitFor();
    await page.getByRole("button",{name:"Close dialog"}).click();
    const nav = page.locator("#app-nav");
    await nav.getByRole("button", {name:"Journal"}).click();
    const day = page.locator(".day-journal");
    await day.waitFor();
    const list = day.locator(".day-section");
    assert.ok((await list.locator("h3").allTextContents()).includes("Afternoon"));
    assert.equal(await list.last().locator("h3").textContent(), "Time not recorded");
    const soup = day.locator('[data-id="soup"]');
    assert.match(await soup.innerText(), /Lunch · 12:15 pm/);
    assert.deepEqual(await soup.locator("strong").allTextContents(), ["Lentil soup","Sourdough toast"]);
    assert.equal(await soup.locator("strong").first().evaluate(el=>getComputedStyle(el).font), fonts[0]);
    assert.doesNotMatch(await day.locator('[data-id="cake"]').innerText(), /lunch|snack/i);
    assert.equal(await day.locator('[data-id="other"]').count(),0);
    assert.match(await day.locator('[data-id="untimed"]').innerText(), /Berries/);
    await page.reload();
    await day.waitFor();
    await day.locator('[data-id="cake"]').click();
    const sheet=page.locator("#sheet");
    assert.equal(await sheet.locator(".jf-card[data-jf-card]").count(),2);
    assert.equal(await sheet.locator(".jf-logs").getAttribute("open"),null);
    const soda=sheet.locator('[data-jf-card="1"]');
    const title=sheet.locator("#modal-title");
    await title.focus();
    assert.equal(await title.evaluate(el=>getComputedStyle(el).outlineStyle),"none");
    const foodNames=sheet.locator(".jf-head strong");
    await soda.locator(".jf-head").hover();
    assert.ok(await soda.locator(".jf-head").evaluate(el=>el.matches(":hover")));
    for (const appearance of ["light","dark"]) {
      await page.emulateMedia({colorScheme:appearance,reducedMotion:"reduce"});
      await sheet.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));
      const colors=await foodNames.evaluateAll(names=>names.map(el=>getComputedStyle(el).color));
      assert.equal(colors[1],colors[0]);
    }
    await title.focus();
    await page.keyboard.press("Tab");
    assert.ok(await sheet.locator("button:focus-visible,summary:focus-visible").evaluateAll(controls=>
      controls.some(el=>getComputedStyle(el).outlineStyle!=="none")));
    await soda.getByRole("button",{name:/Inflammation index/}).click();
    await sheet.getByRole("button",{name:"Explore charts and methods"}).click();
    const chartDialog = sheet.locator(".nutrient-map[open]");
    await page.setViewportSize({width:320,height:700});
    const enlarged = await page.addStyleTag({content:":root {font-size:125%}"});
    assert.ok(await chartDialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    assert.ok(await chartDialog.locator(".view-switch button").evaluateAll(buttons =>
      buttons.length === 3 && buttons.every(b => b.offsetHeight >= 44)));
    await enlarged.evaluate(el => el.remove());
    await page.setViewportSize({width:390,height:844});
    assert.equal(await sheet.locator("[data-recipe-method] option").count(),10);
    await sheet.locator("[data-recipe-method]").selectOption("dii");
    await sheet.getByRole("button",{name:"Graph",exact:true}).click();
    await sheet.getByRole("button",{name:"Close graph"}).click();
    await sheet.getByRole("button",{name:"Back",exact:true}).click();
    await soda.getByRole("button",{name:/Nutrition/}).click();
    await sheet.getByText("All available nutrients").click();
    await sheet.locator("[data-jf-basis]").selectOption("per100");
    assert.ok(await sheet.locator(".jf-nutrients dt").count()>25);
    await sheet.getByRole("button",{name:"Search or replace USDA match"}).click();
    await sheet.getByLabel("Search by food name or code").fill("decaffeinated");
    await sheet.getByRole("button",{name:/Soft drink, cola, decaffeinated/}).click();
    await sheet.getByRole("button",{name:"Use this match"}).click();
    await sheet.getByRole("heading",{name:"Nutrition",exact:true}).waitFor();
    const saved=state.entries.find(e=>e.id==="cake");
    assert.equal(saved.foodLog.foods[1].reference.id,92410350);
    assert.equal(saved.foodLog.foods[0].reference,undefined);
    await page.reload();
    await day.locator('[data-id="cake"]').click();
    await soda.getByRole("button",{name:/Diet Coke/}).click();
    await sheet.getByText("Soft drink, cola, decaffeinated, diet",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Close dialog"}).click();
    await day.locator('[data-id="branded-cola"]').click();
    await sheet.getByText("Est. 77.7 / 100",{exact:true}).waitFor();
    assert.deepEqual(await sheet.locator("[data-jf-macros] b").allTextContents(),["0 kcal","0 g","0 g","0 g"]);
    await sheet.getByRole("button",{name:/Nutrition/}).click();
    await sheet.getByRole("link",{name:/Coca-Cola/}).waitFor();
    await sheet.getByText("All available nutrients").click();
    assert.match(await sheet.locator(".jf-nutrients").innerText(),/Sodium\s+40 mg/i);
    await sheet.getByRole("button",{name:"Back",exact:true}).click();
    await sheet.getByRole("button",{name:/Inflammation index/}).click();
    await sheet.getByText(/Estimated from Soft drink, cola, diet/).waitFor();
    await sheet.getByRole("button",{name:"Explore charts and methods"}).click();
    await sheet.locator("[data-graph-recipe]").filter({hasText:/reference estimate per 100 g/}).waitFor();
    await sheet.getByRole("button",{name:"Close graph"}).click();
    await page.getByRole("button",{name:"Close dialog"}).click();
    await soup.click();
    await page.getByRole("button", {name:"Close dialog"}).click();
    const titleFont = await day.locator("h1").evaluate(el=>getComputedStyle(el).font);
    assert.equal(await day.locator("h1").evaluate(el=>getComputedStyle(el).fontSize),"28px");
    await day.getByRole("button",{name:"Filter entries"}).click();
    await day.getByRole("button",{name:"Notes",exact:true}).click();
    await day.getByText("No entries match this filter.").waitFor();
    await day.getByRole("button",{name:"Show all entries"}).click();
    const dateTrigger = page.locator('[aria-controls="date-panel"]');
    const datePanel = page.getByRole("region", {name:"Choose dates"});
    await dateTrigger.click();
    assert.equal(await dateTrigger.getAttribute("aria-expanded"), "true");
    assert.equal(await sheet.evaluate(el => el.open), false);
    const triggerBox = await dateTrigger.boundingBox(), panelBox = await datePanel.boundingBox();
    assert.ok(panelBox.y >= triggerBox.y + triggerBox.height - 1);
    assert.equal(await datePanel.locator(".date-week button").count(), 7);
    await datePanel.getByRole("button", {name:"Previous period"}).click();
    assert.equal(await dateTrigger.getAttribute("aria-expanded"), "true");
    await datePanel.getByRole("button", {name:"Next period"}).click();
    await datePanel.getByText("Custom dates", {exact:true}).click();
    await datePanel.getByLabel("From").fill(yesterday);
    await datePanel.getByLabel("Through").fill(today);
    await datePanel.getByRole("button", {name:"Apply dates"}).click();
    assert.equal(await dateTrigger.getAttribute("aria-expanded"), "false");
    assert.equal(await dateTrigger.evaluate(el => el === document.activeElement), true);
    await dateTrigger.click();
    await datePanel.getByRole("button", {name:"Day",exact:true}).click();
    await dateTrigger.click();
    await page.keyboard.press("Escape");
    assert.equal(await dateTrigger.getAttribute("aria-expanded"), "false");
    await dateTrigger.click();
    await datePanel.locator(".date-week button").first().click();
    const first = day.getByRole("button",{name:/Log first entry/});
    const chosenDay = new URL(page.url()).hash.split("/").at(-1);
    await first.click();
    await sheet.getByRole("button",{name:"Symptom",exact:true}).click();
    assert.equal(await sheet.locator('input[name="date"]').inputValue(),chosenDay);
    await sheet.getByRole("button",{name:"Close dialog"}).click();
    await nav.getByRole("button",{name:"Journal"}).click();
    await day.locator('[data-id="check"]').click();
    await sheet.getByRole("button",{name:"See bloating over time"}).click();
    const trend = page.locator(".checkin-chart");
    await trend.getByText("1 of 2 rated days included bloating.").waitFor();
    assert.equal(await trend.locator(".trend-date").count(),7);
    await dateTrigger.click();
    await datePanel.getByRole("button",{name:"Month",exact:true}).click();
    assert.ok(await trend.locator(".trend-date").count()>=28);
    await nav.getByRole("button", {name:"Insights"}).click();
    await page.getByRole("button", {name:"View check-in trend"}).waitFor();
    assert.equal(await page.locator(".rv-period").evaluate(el=>getComputedStyle(el).fontSize),"14px");
    await page.getByRole("button", {name:"View check-in trend"}).click();
    await trend.waitFor();
    assert.equal(await trend.locator(".trend-date").count(),2);
    assert.equal(await nav.getByRole("button",{name:"Insights"}).getAttribute("aria-current"), "page");
    assert.equal(await page.locator("#main h1").evaluate(el=>getComputedStyle(el).font),titleFont);
    await trend.locator('[data-date="'+yesterday+'"]').click();
    await page.getByRole("button",{name:"View day in Journal"}).click();
    await day.locator('[data-id="prior-check"]').waitFor();
    await nav.getByRole("button", {name:"Insights"}).click();
    await page.getByRole("button", {name:"Trends",exact:true}).click();
    assert.match(page.url(), /#trends$/);
    await page.getByRole("button",{name:"Bloating check-ins"}).waitFor();
    await page.goto(base + "?open=journal#journal");
    await day.waitFor();
    for (const width of [320,390,430]) {
      await page.setViewportSize({width,height:844});
      await dateTrigger.click();
      await page.addStyleTag({content:":root {font-size:125%}"});
      assert.ok(await day.evaluate(e => e.scrollWidth <= e.clientWidth));
      assert.ok(await datePanel.locator(".date-week button").evaluateAll(days =>
        days.every(day => day.offsetWidth >= 44 && day.offsetHeight >= 44)));
      await dateTrigger.click();
    }
    assert.deepEqual(errors, []);
    console.log(engine.name() + " passed mobile latest meal, day grouping, occasions, check-in, details and routes.");
  } finally { await browser.close(); }
}
