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
  await click("I used one cup of flour");
  await click("all purpose flour");
  await click(/#400168894/);
  await visible("529 websites");
  await shot("l5-flour");
  await reply("My scale said 132 g");
  await click("Remember");
  await click("1/4");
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
    await click(/#400168894/);
    await visible("529 websites");
    await fits();
    await click(/Use estimate/);
    await visible("What fraction");
    await reply("2 of 8");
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
  assert.deepEqual(errors, []);
  console.log(
    "Passed saved weight, repeat, forgetting, incomplete, light, dark, keyboard and enlarged narrow layout.",
  );
} finally {
  await browser.close();
}
