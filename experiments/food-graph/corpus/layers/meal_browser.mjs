import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const {
  chromium,
} = require("../../../../studio/patient-studio/node_modules/playwright-core");
const base = "http://127.0.0.1:18799/";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1130, height: 970 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(14000);
  const click = async (name) =>
    p
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click();
  const visible = async (name) =>
    p
      .getByText(name, { exact: false })
      .filter({ visible: true })
      .first()
      .waitFor();
  const reply = async (text) => {
    await p.locator("#reply").fill(text);
    await click("Reply");
  };
  const shot = async (file) => {
    if (process.env.SHOTS)
      await p.screenshot({
        path: process.env.SHOTS + "/" + file + ".png",
        fullPage: true,
      });
  };
  const fits = async () =>
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.goto(base);
  await p.waitForFunction(
    () => !document.querySelector("#entry button").disabled,
  );
  assert.equal(
    (await (await fetch(base + "history")).json()).entries.length,
    0,
    "Use an empty test directory",
  );
  await p.locator("#meal").focus();
  assert.ok(
    await p.locator("#meal").evaluate((n) => n.matches(":focus-visible")),
  );
  await shot("l5-start");
  if (process.env.TEST_HAIKU === "1") {
    await p.locator("#haiku").check();
    await p.locator("#meal").fill("I had toast and coffee");
    await click("Review meal");
    await visible("Suggested split · toast / coffee");
    await click("Separate foods");
    await visible("Which reference");
    await click("Start over");
    assert.equal(await p.locator("#haiku").isChecked(), false);
  } else {
    assert.equal(await p.locator("#haiku").isVisible(), false);
  }
  await click("I used one cup of flour");
  await click("all purpose flour");
  await visible("What fraction");
  await p.locator("#why summary").click();
  await visible("Batch fraction");
  assert.equal(await p.locator("#why li").count(), 2);
  await shot("l5-rank");
  await click("1/4");
  await click(/#400168894/);
  await visible("529 websites");
  await shot("l5-flour");
  await reply("My scale said 132 g");
  await click("Remember");
  await visible("120.12 kcal");
  await click("Save meal");
  await visible("Meal saved");
  await p.reload();
  await click("Memory");
  await visible("132 g per cup");
  await click("Log a meal");
  await click(/I used 1 cup all-purpose flour and 20/);
  await click(/Your saved reference/);
  await click(/Use my usual/);
  await click(/#291302010/);
  await visible("135.32 kcal");
  await fits();
  await click("Save meal");
  await visible("Meal saved");
  await p.locator("#journal").waitFor();
  await shot("l5-journal");
  await click("Memory");
  await click("Forget portion");
  await visible("No saved measurements");
  await click("Journal");
  await click("Log again");
  await click("Half");
  await visible("270.64 kcal");
  await click("Start over");
  for (const [width, theme, size] of [
    [390, "dark", 100],
    [320, "light", 145],
  ]) {
    await p.setViewportSize({ width, height: 860 });
    await p.emulateMedia({ colorScheme: theme });
    await p.evaluate(
      (s) => (document.documentElement.style.fontSize = s + "%"),
      size,
    );
    await p
      .locator("#meal")
      .fill(
        "I had a big bowl of whole grain oatmeal with blueberries and a drizzle of honey. I am not completely sure of the portion size.",
      );
    await fits();
    await click("I used one cup of flour");
    await click("all purpose flour");
    await fits();
    await visible("What fraction");
    await reply("2 of 8");
    await click(/#400168894/);
    await visible("529 websites");
    await fits();
    await click(/Use estimate/);
    await visible("113.75 kcal");
    await visible("109.2–127.4 kcal");
    await fits();
    await shot("l5-" + width);
    await click("Start over");
  }
  await click(/I had a serving of Chickpea/);
  await click("Leave unknown");
  await visible("Incomplete · total withheld");
  assert.equal(await p.locator("#review .numbers strong").count(), 0);
  await click("Save incomplete meal");
  await visible("Meal saved");
  assert.equal(
    (await (await fetch(base + "history")).json()).entries.length,
    3,
  );
  await click("Log a meal");
  for (const [goal, expected] of [
    ["kcal", "weigh in total"],
    ["sodium", "Which reference"],
  ]) {
    await p.locator("#goal").selectOption(goal);
    await click(/I ate 1 cup rolled oats/);
    await click(/#402346396/);
    await visible(expected);
    await p.locator("#why summary").click();
    await fits();
    await shot("l5-compare-" + goal);
    await click("Start over");
  }
  await p.locator("#goal").selectOption("kcal");
  await p.locator("#quick").check();
  await p.locator("#meal").fill("I had 1 tbsp all purpose flour");
  await click("Review meal");
  await click(/#400168894/);
  await visible("Quick review used recipe weights");
  await visible("29.12 kcal");
  await click("Start over");
  await p.locator("#goal").selectOption("fii");
  assert.ok(await p.locator("#quick").isDisabled());
  await p.locator("#meal").fill("I ate 25 g honey");
  await click("Review meal");
  await click(/#691302010/);
  await visible("76 kcal");
  await visible("Sum of raw Wang");
  await fits();
  assert.deepEqual(errors, []);
  console.log(
    "Passed saved weight, repeat, forgetting, incomplete, light, dark, keyboard and enlarged narrow layout.",
  );
} finally {
  await browser.close();
}
