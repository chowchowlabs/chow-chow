// Live browser journeys. Use a dedicated test journal. Every submission uses the shared bottom bar.
import assert from "node:assert/strict";
import {mkdir, readFile, writeFile} from "node:fs/promises";
import {join} from "node:path";
import {chromium} from "playwright-core";

const search = (question, titles, options = {}) => ({kind: "Search", question, titles, ...options});
const refine = (from, question, rules, options = {}) => ({kind: "Refinement", from, question, rules, ...options});
const follow = (from, question, answer) => ({kind: "Result question", from, question, answer});
const detail = (question, answer) => ({kind: "Open recipe", question, answer});
const idea = (question, titles, options = {}) => ({kind: "Meal idea", question, titles, ...options});
const chickpeas = "What can I make with chickpeas in under 20 minutes?";
const cases = [
  search("Lentil soup", /lentil.*soup|soup.*lentil/i),
  search("Show me banana smoothies", /banana.*smoothie|smoothie.*banana/i),
  search("I'd like a spinach omelet", /omelet|omelette|omlet/i),
  search("Black bean tacos", /black bean.*taco|taco.*black bean/i),
  search("Tomato soup for dinner", /tomato.*soup|soup.*tomato/i),
  search("Rice pudding", /rice.*pudding/i),
  search("How about overnight oats for breakfast?", /overnight.*oat/i),
  search("Carrot soup without garlic", /carrot.*soup|soup.*carrot/i, {omit: /\bgarlic\b/i}),
  search(chickpeas, /chickpea|garbanzo|chana/i, {under: 20, contains: /chickpea|garbanzo|chana/i}),
  search("Peanut butter cookies", /peanut butter.*cookie/i),
  refine(chickpeas, "Under 15 minutes, please", [/chickpea/i, /total_min < 15/], {under: 15, contains: /chickpea|garbanzo|chana/i}),
  refine("Lentil recipes", "Soups only", [/lentil/i, /soup/i], {contains: /lentil/i, firstTitle: /lentil.*soup|soup.*lentil/i}),
  refine("Tomato soup", "Without garlic", [/soup/i, /exclude.*garlic/i], {omit: /\bgarlic\b/i}),
  refine("Chickpeas under 10 minutes", "Up to 30 minutes", [/chickpea/i, /total_min <= 30/], {atMost: 30}),
  follow(chickpeas, "Do those times include prep?", /prep|preparation|total/i),
  follow(chickpeas, "Which of these four is fastest?", /minut|\bmin\b|quickest|fastest|tie/i),
  follow("Lentil soup", "What are the ingredients in the first one?", /lentil/i),
  follow(chickpeas, "Does the first one use canned chickpeas?", /canned|\bcan\b|\bdry\b|dried|specif/i),
  follow("Banana smoothie", "Do both of the first two recipes call for milk?", /milk|dairy/i),
  detail("How many servings does this recipe make?", /\b(?:2|two)\b/i),
  detail("What kind of rice is listed?", /brown rice/i),
  detail("How much lemon juice goes in the whole batch?", /(?:28|twenty.eight)\s*(?:g\b|grams?)/i),
  detail("What do I do with the onion first?", /sli[cs]|chop|cut/i),
  detail("Is the rice already cooked when I add it?", /cooked|precooked|pre-cooked/i),
  idea("I am feeling bloated. What do you think a good breakfast could be?", /breakfast|egg|oat|yogurt|porridge/i, {contextNote: true}),
  idea("I'm bloated and feel like oatmeal for breakfast. Any ideas?", /oatmeal|porridge|\boats\b/i, {contextNote: true}),
  idea("I'm short on time. Any breakfast ideas under 15 minutes?", /breakfast|omelet|papaya|yogurt/i, {under: 15}),
  idea("I have bananas going brown. What's a smoothie I could make?", /banana.*smoothie|smoothie.*banana/i),
  idea("It's chilly. Can you suggest a warm tomato soup for dinner?", /tomato.*soup|soup.*tomato/i),
  idea("What could I prep tonight for breakfast tomorrow?", /overnight|prep|granola|make.ahead/i),
];
assert.equal(cases.length, 30);

const base = new URL(process.env.LIBRARY_TEST_URL || "http://localhost:8490/patient/studio/");
const codeFile = process.env.LIBRARY_TEST_CODE_FILE;
assert(codeFile, "Set LIBRARY_TEST_CODE_FILE to a dedicated test account's access-code file.");
const publicDemo = base.hostname === "companion-demos.avocadolabs.org";
assert(publicDemo ? base.protocol === "https:" : ["localhost", "127.0.0.1"].includes(base.hostname), "Choose the demo or a loopback Companion.");
const reportDir = process.env.LIBRARY_TEST_OUTPUT;
const layout = process.env.LIBRARY_TEST_LAYOUT || "desktop";
assert(["desktop", "mobile"].includes(layout), "Choose desktop or mobile for LIBRARY_TEST_LAYOUT.");
const mobile = layout === "mobile";
if (reportDir) await mkdir(reportDir, {recursive: true});
const browser = await chromium.launch({channel: process.env.LIBRARY_TEST_BROWSER || "chrome"});
const page = await browser.newPage({viewport: mobile ? {width: 390, height: 844} : {width: 1120, height: 850}, isMobile: mobile, hasTouch: mobile});
page.setDefaultTimeout(20000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
const cards = page.locator(".recipe-card");
const field = page.locator("#question");
const note = page.locator(".composer-note");
const transcript = page.getByRole("log", {name: "Library conversation"});
const divider = page.getByRole("separator", {name: "Recipe pane size"});
const slugs = () => cards.evaluateAll(nodes => nodes.map(node => node.dataset.recipe));
const rows = [];
const timeout = 100000;

async function openLibrary() {
  if (mobile) await page.getByRole("button", {name:"Open menu"}).click();
  await page.locator(mobile ? "#drawer-nav [data-page=library]" : "#app-nav [data-page=library]").click();
}

async function login() {
  const login = new URL(publicDemo ? "https://demos.avocadolabs.org/open/companion?path=%2Flibrary" : "/join", base);
  await page.goto(login.href);
  assert.equal(new URL(page.url()).origin, login.origin);
  await page.locator('input[name="code"]').fill((await readFile(codeFile, "utf8")).trim());
  await page.locator('form:has(input[name="code"]) button').click();
  await page.waitForURL(url => url.origin === base.origin && url.pathname.startsWith("/patient/studio"));
  await page.locator("#compose").waitFor();
  if (await page.locator("#account-name").isVisible()) {
    await page.locator("#account-name input").fill("Library test cook");
    await page.getByRole("button", {name: "Save name"}).click();
  }
  await openLibrary();
  await cards.first().waitFor();
  await field.evaluate(element => { window.testComposer = element; });
}

async function exerciseDivider() {
  assert.equal(await divider.getAttribute("aria-orientation"), mobile ? "horizontal" : "vertical");
  await page.locator("#save-status").waitFor({state: "hidden"});
  await divider.click({trial: true});
  const box = await divider.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const pane = page.locator(".ap-content");
  const dimension = mobile ? "height" : "width";
  const before = (await pane.boundingBox())[dimension];
  if (mobile) {
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x, y}]});
    await touch.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: [{x, y: y + 45}]});
    await touch.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
    await touch.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 45, y, {steps: 3});
    await page.mouse.up();
  }
  const after = (await pane.boundingBox())[dimension];
  assert(after >= before + 30, `Drag moved the recipe pane from ${before}px to ${after}px`);
  await divider.focus();
  await divider.press("Home");
  assert.equal(await divider.getAttribute("aria-valuenow"), "28");
  await divider.press("End");
  await divider.press(mobile ? "ArrowUp" : "ArrowLeft");
  assert.equal(await divider.getAttribute("aria-valuenow"), "67");
  if (mobile) { await divider.press("ArrowUp"); await divider.press("ArrowUp"); }
}

async function submit(question, endpoint) {
  const path = "/api/library/" + endpoint;
  await field.fill(question);
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "POST" && ["/api/library/recommend", "/api/library/discuss", "/api/library/food-companion", "/api/assistant/personal-agent"].includes(new URL(r.url()).pathname), {timeout}),
    field.press("Enter"),
  ]);
  assert.equal(new URL(response.url()).pathname, path);
  assert.equal(response.status(), 200, path);
  const data = await response.json();
  await page.waitForFunction(() => !document.querySelector("#compose .send").disabled, null, {timeout});
  return {data, request: response.request().postDataJSON()};
}

async function exerciseFoodPage() {
  await page.goto(new URL("#library/recipe/starter/bowl", base).href);
  const record = page.locator(".ap-recipe-detail");
  const steps = record.locator('[data-recipe-section="directions"]');
  await steps.getByRole("heading", {level: 2, name: "Preparation steps"}).waitFor();
  assert.equal(await steps.locator("li").count(), 3);
  assert.match(await steps.locator("li").first().innerText(), /thinly slice the onion/i);
  assert.equal(await steps.locator("summary").count(), 0);
  if (reportDir) {
    await steps.getByRole("heading").scrollIntoViewIfNeeded();
    await page.screenshot({path: join(reportDir, "preparation.png")});
  }
  assert.equal(await record.locator(".av-ingredient-list li").count(), 5);
  assert.equal(await record.getByRole("button", {name: /substitute|similar foods/i}).count(), 0);
  await page.waitForFunction(() => document.querySelector('[data-highlight="1008"]')?.textContent.includes("kcal"));
  assert.deepEqual(await record.locator("[data-highlight]").allTextContents(), ["447 kcal", "15.1 g", "12.3 g"]);
  const details = record.locator('details[data-recipe-section="nutrition"]');
  assert.equal(await details.getAttribute("open"), null);
  await details.locator("summary").click();
  await details.getByRole("combobox").selectOption("0.5");
  await page.waitForFunction(() => document.querySelector('[data-highlight="1003"]')?.textContent.includes("7.5") ||
    document.querySelector('[data-highlight="1003"]')?.textContent.includes("7.6"));
  await record.getByRole("button", {name: "Log a serving"}).click();
  await page.locator('[data-page="log"]').waitFor();
  await page.getByRole("button", {name: "Back to recipe"}).click();
  const route = page.url();
  const agentPath = "/api/library/food-companion";
  async function agentTurn(send) {
    const [response] = await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === agentPath,
      {timeout: 165000}), send()]);
    assert.equal(response.status(), 200, agentPath);
    await page.waitForFunction(() => !document.querySelector("#compose .send").disabled);
    return {request: response.request().postDataJSON(), data: await response.json()};
  }
  const suggestion = name => page.locator("#compose").getByRole("button", {name});
  const first = await agentTurn(() => suggestion("Find similar foods").click());
  assert.equal(first.request.action, "find_similar_foods");
  assert(first.data.matches.length > 0 && first.data.matches.every(m => m.shared_ingredients.length));
  assert.equal(page.url(), route);
  if (reportDir) await page.screenshot({path: join(reportDir, "food-chat.png")});
  const nutrition = await agentTurn(() => suggestion("Match nutrition").click());
  assert.equal(nutrition.request.food_id, first.request.food_id);
  assert.equal(nutrition.request.conversation, first.data.conversation);
  assert.equal(nutrition.request.action, "match_nutrition");
  assert.equal(nutrition.data.comparison.basis_g, 100);
  assert.deepEqual(nutrition.data.comparison.candidates.map(r => r.food_id), first.data.matches.map(r => r.food_id));
  const swap = await agentTurn(async () => {
    await field.fill("What can I use instead of rice in this bowl?");
    await field.press("Enter");
  });
  assert.equal(swap.request.conversation, nutrition.data.conversation);
  assert(swap.data.reply.length > 10 && (await transcript.innerText()).includes("What can I use instead of rice"));
  assert.equal(page.url(), route);
  const title = first.data.matches[0].name;
  const similarLink = transcript.getByRole("button", {name: "Open " + title, exact: true}).first();
  await similarLink.click();
  await record.getByRole("heading", {level: 1, name: title, exact: true}).waitFor();
  await steps.getByRole("heading", {name: "Preparation steps"}).waitFor();
  assert(await steps.locator("li").count() > 0);
  let release;
  const held = new Promise(resolve => { release = resolve; });
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  await page.route("**" + agentPath, async route => {
    const response = await route.fetch();
    entered();
    await held;
    await route.fulfill({response});
  }, {times: 1});
  await suggestion("Find similar foods").click();
  await started;
  try {
    await page.goto(new URL("#library/recipe/starter/bowl", base).href);
    await record.getByRole("heading", {name: "Lemon chickpea rice bowl", exact: true}).waitFor();
  } finally { release(); }
  await page.waitForLoadState("networkidle");
  assert.match(await transcript.locator(".ap-turn").last().textContent(), /Find similar foods/);
  await openLibrary();
  await cards.first().waitFor();
}

async function runCase(test) {
  const detailScene = test.kind === "Open recipe";
  if (detailScene) {
    await page.goto(new URL("#library/recipe/starter/bowl", base).href);
    await page.getByRole("heading", {name: "Lemon chickpea rice bowl", exact: true}).waitFor();
  } else if (page.url().includes("#library/recipe/")) {
    await openLibrary();
    await cards.first().waitFor();
  }
  assert.equal(await field.getAttribute("placeholder"), detailScene ? "Ask about this recipe…" : "Search recipes or ask a question…");
  let sourceTitles;
  if (test.from) {
    const {data} = await submit(test.from, "recommend");
    assert(data.items.length, "The setup search must return recipes");
    sourceTitles = data.items.slice(0, 4).map(item => item.title);
  }
  const before = await slugs();
  const turnsBefore = await transcript.locator(".ap-turn").count();
  const splitBefore = await divider.getAttribute("aria-valuenow");
  const route = page.url();
  const discussion = test.kind === "Result question" || detailScene;
  const {data, request} = await submit(test.question, detailScene ? "food-companion" : discussion ? "discuss" : "recommend");
  assert.equal(page.url(), route);
  assert.equal(await field.evaluate(el => el === window.testComposer), true, "Shared bar was replaced");
  assert.equal(await page.getByRole("heading", {name: "Kitchen chat"}).count(), 0);
  assert.equal(await divider.getAttribute("aria-valuenow"), splitBefore);
  assert.equal(await transcript.locator(".ap-turn").count(), turnsBefore + 2);
  const displayed = transcript.locator(".ap-turn").last();
  assert.equal(await transcript.locator('[data-who="user"] p').last().textContent(), test.question);
  assert(await displayed.isVisible() && (await displayed.textContent()).trim());
  assert.equal(await note.isVisible(), false, "Replies belong in the conversation pane");
  const bounds = await page.locator(".ap-content, .ap-conversation, #compose").evaluateAll(nodes =>
    nodes.map(node => node.getBoundingClientRect().toJSON()));
  for (const box of bounds) assert(box.height > 40 && box.top >= -1 && box.bottom <= page.viewportSize().height + 1, "Both panes and the shared bar must fit");
  if (discussion) {
    assert.deepEqual(await slugs(), before);
    if (detailScene) assert.equal(request.food_id, "fa2e66c1-fc5d-4159-a7cb-b13550e0e35a");
    else assert.deepEqual(request.picks.map(recipe => recipe.title), sourceTitles);
    const answer = detailScene ? data.reply : data.answer;
    assert.match(answer, test.answer);
    assert((await displayed.textContent()).includes(answer.replace(/\[S(\d+)\]/g, "[$1]")));
    return answer;
  }
  assert(data.items?.length, "Expected matching recipes");
  assert.deepEqual(await slugs(), data.items.map(recipe => recipe.slug));
  if (test.kind === "Meal idea") assert(!data.rules?.includes("soup") || /soup/i.test(test.question), "Previous soup filter leaked into a new search");
  const names = data.items.slice(0, 3).map(recipe => recipe.title);
  if (test.firstTitle) assert.match(names[0], test.firstTitle);
  if (test.titles) assert(names.some(title => test.titles.test(title)), "Top matches: " + names.join(", "));
  for (const rule of test.rules || []) assert(data.rules?.some(value => rule.test(value)), "Applied rules: " + data.rules);
  for (const recipe of data.items) {
    if (test.under) {
      assert(recipe.minutes != null && recipe.minutes < test.under, recipe.title + " time");
      if (test.under <= 20) assert(!recipe.steps.some(step => /\bbake for 45 minutes\b/i.test(step)), recipe.title + " directions");
    }
    if (test.atMost) assert(recipe.minutes != null && recipe.minutes <= test.atMost, recipe.title + " time");
    const ingredients = recipe.ingredients.join(" ");
    if (test.contains) assert.match(ingredients, test.contains);
    if (test.omit) assert.doesNotMatch(ingredients, test.omit);
  }
  if (test.contextNote) {
    assert((await displayed.textContent()).includes(data.answer));
    assert.match(data.answer, /leave out.*ingredient/i);
    assert.doesNotMatch(data.answer, /will (?:relieve|cure|treat)/i);
  }
  return names.slice(0, 2).join(" · ") + (test.contextNote ? " — " + data.answer : "");
}

try {
  await login();
  await exerciseDivider();
  for (const [index, test] of cases.entries()) {
    const errorCount = errors.length;
    let result, passed = false;
    try {
      result = await runCase(test);
      assert.deepEqual(errors.slice(errorCount), []);
      if (reportDir && [14, 24].includes(index)) {
        await page.locator("#save-status").waitFor({state: "hidden"});
        await page.screenshot({path: join(reportDir, index === 14 ? "chickpea-follow-up.png" : "breakfast.png")});
      }
      passed = true;
    } catch (error) {
      result = error.message;
    }
    rows.push({id: index + 1, ...test, passed, result});
    console.log(`${passed ? "PASS" : "FAIL"} ${index + 1}. ${test.question} — ${result}`);
  }
  const last = await transcript.locator(".ap-turn p").last().textContent();
  const share = await divider.getAttribute("aria-valuenow");
  const matches = await slugs();
  await page.locator("#save-status").waitFor({state: "hidden"});
  await page.reload();
  await transcript.locator(".ap-turn").last().waitFor();
  assert.equal(await transcript.locator(".ap-turn p").last().textContent(), last);
  assert.equal(await divider.getAttribute("aria-valuenow"), share);
  assert.deepEqual(await slugs(), matches);
  await exerciseFoodPage();
} finally {
  await browser.close();
}
if (reportDir) {
  const cell = s => s.replaceAll("|", "\\|").replaceAll("\n", " ");
  const lines = rows.map(r => `| ${r.id} | ${r.kind} | ${cell(r.question)} | ${r.passed ? "Pass" : "Fail"} | ${cell(r.result)} |`);
  await writeFile(join(reportDir, "library-results.md"), ["# Library browser test results", "",
    `Ran against ${base.origin} on ${new Date().toISOString().slice(0, 10)}. ${rows.filter(r => r.passed).length} of 30 cases passed.`, "",
    `All 30 cases used the ${layout} Chrome viewport, a dedicated test journal and live services. The suite also verified ${mobile ? "touch" : "mouse"} dragging and keyboard resizing.`, "",
    "| # | Screen or task | User input | Result | Observed cards or reply |", "|---|---|---|---|---|", ...lines, ""].join("\n"));
}
assert.equal(rows.filter(r => r.passed).length, 30, "All 30 Library cases must pass");
