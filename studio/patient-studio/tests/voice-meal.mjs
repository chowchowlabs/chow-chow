import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
const base = process.env.MEAL_EVAL_URL,
  codeFile = process.env.MEAL_EVAL_CODE_FILE;
if (!base || !codeFile)
  throw Error("Set MEAL_EVAL_URL and MEAL_EVAL_CODE_FILE for a disposable test account.");
const fixtures = new URL("../../../tests/food-logging/", import.meta.url);
const img =
  "data:image/jpeg;base64," + (await readFile(new URL("images/01.jpg", fixtures))).toString("base64");
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE", String(e)));
page.on("response", async (r) => {
  if (r.url().includes("/api/live/") && !r.url().endsWith("voice")) {
    const data = r.request().postDataJSON();
    const res = await r.json().catch(() => ({}));
    console.log(
      new URL(r.url()).pathname,
      data.words || "",
      r.status(),
      res.action || res.error || res.foods?.map((f) => f.name),
    );
  }
  if (r.url().endsWith("/api/live/voice")) console.log("SDP", r.status(), r.ok() ? "ok" : await r.text());
});
await page.addInitScript(
  ({ img }) => {
    window.photos = 0;
    window.heard = [];
    window.rtc = [];
    window.webkit = {
      messageHandlers: {
        avoLive: {
          async postMessage({ action }) {
            if (action === "startVoice") return "glasses";
            if (action === "route") return "Test mic";
            if (action === "photo") {
              window.photos++;
              return img;
            }
          },
        },
      },
    };
    navigator.mediaDevices.getUserMedia = async () => {
      let ctx = (window.ctx = new AudioContext());
      await ctx.resume();
      let dest = (window.dest = ctx.createMediaStreamDestination());
      return dest.stream;
    };
    const create = RTCPeerConnection.prototype.createDataChannel;
    RTCPeerConnection.prototype.createDataChannel = function (...args) {
      const c = create.apply(this, args);
      window.pc = this;
      c.addEventListener("message", (e) => {
        const p = JSON.parse(e.data);
        if (p.type.includes("transcript") || p.type.includes("delegation") || p.type.includes("error"))
          window.rtc.push([p.type, p.delta, p.offset_ms, p.start_ms]);
      });
      return c;
    };
    speechSynthesis.speak = (line) => {
      window.heard.push(line.text);
      setTimeout(() => line.onend?.(), 50);
    };
  },
  { img },
);
const latencies = {};
async function say(filename) {
  const path = new URL("audio/" + filename, fixtures);
  const data = (await readFile(path)).toString("base64");
  await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const b = await window.ctx.decodeAudioData(bytes.buffer);
    const node = window.ctx.createBufferSource();
    node.buffer = b;
    node.connect(window.dest);
    await new Promise((done) => {
      node.onended = done;
      node.start();
    });
  }, data);
  return performance.now();
}
async function state() {
  return page.evaluate(async () => (await (await fetch("/api/journal")).json()).state);
}
async function until(fn, ms = 24000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await fn()) return;
    await page.waitForTimeout(300);
  }
  throw Error("timed out");
}
try {
  await page.goto(base + "/join");
  await page.locator("input[name=code]").fill((await readFile(codeFile, "utf8")).trim());
  await page.locator("form button").click();
  await page.locator("#compose").waitFor();
  if (await page.locator("#account-name").isVisible()) {
    await page.locator("#account-name input").fill("Eval user");
    await page.getByRole("button", { name: "Save name" }).click();
  }
  const before = await state();
  const existingIds = new Set(before.entries.map((e) => e.id));
  const priorDrafts = new Set(before.threads.map((t) => t.mealLoggingDraft?.id));
  await page.getByRole("button", { name: "Talk to Chow Chow", exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector(".live-source")?.textContent.includes("Test mic"),
    null,
    { timeout: 35000 },
  );
  const thread = async () =>
    (await state()).threads.map((t) => t.mealLoggingDraft).find((d) => d && !priorDrafts.has(d.id));
  const plateAt = await say("plate-question.wav");
  await until(async () => !!(await thread())?.foods?.length, 33000);
  latencies.photoMs = Math.round(performance.now() - plateAt);
  await page.waitForTimeout(2200);
  const halfAt = await say("half-rice.wav");
  await until(async () => (await thread())?.foods.some((f) => f.consumed?.quantity === 0.5));
  latencies.firstCorrectionMs = Math.round(performance.now() - halfAt);
  await page.waitForTimeout(1400);
  const thirdAt = await say("actually-a-third.wav");
  await until(async () =>
    (await thread())?.foods.some((f) => Math.abs(f.consumed?.quantity - 1 / 3) < 0.001),
  );
  latencies.revisionMs = Math.round(performance.now() - thirdAt);
  await page.waitForTimeout(1400);
  const saveAt = await say("log-it.wav");
  await until(async () => await page.evaluate(() => heard.some((text) => text.startsWith("Logged."))));
  latencies.saveMs = Math.round(performance.now() - saveAt);
  const { photos, heard } = await page.evaluate(() => ({ photos, heard }));
  assert.equal(photos, 1);
  await page.getByRole("button", { name: "End Live", exact: true }).click();
  const receipt = heard.at(-1);
  assert.doesNotMatch(heard.join(" "), /medical advice|public static void|apache poi/i);
  const currentThread = (state) =>
    state.threads.find((t) => t.mealLoggingDraft && !priorDrafts.has(t.mealLoggingDraft.id));
  await until(async () => currentThread(await state())?.messages.some((m) => m.text === receipt));
  await page.reload();
  const reloaded = await state();
  const entries = reloaded.entries.filter((e) => !existingIds.has(e.id));
  assert.ok(
    currentThread(reloaded).messages.some((m) => m.text === receipt && m.ids.includes(entries[0].id)),
  );
  assert.equal(entries.length, 1);
  const rice = entries[0].reportedFoods.find((f) => /rice/i.test(f.name));
  const dal = entries[0].reportedFoods.find((f) => /dal|lentil/i.test(f.name));
  assert.equal(rice.consumed.quantity, 1 / 3);
  assert.equal(rice.eatenLowGrams, Math.round((rice.lowGrams / 3) * 10) / 10);
  assert.equal(rice.eatenHighGrams, Math.round((rice.highGrams / 3) * 10) / 10);
  assert.equal(dal.consumed, null);
  assert.equal(dal.eatenLowGrams, null);
  assert.ok(heard.at(-1).includes(rice.eaten) && heard.at(-1).includes(dal.eaten));
  console.log("Milliseconds from end of supplied audio to verified result", latencies);
  console.log(
    "PASS: one photo, revised intake, one persisted entry, exact speech-synthesis receipt:",
    heard.at(-1),
  );
} catch (e) {
  console.log(
    "FAIL",
    String(e),
    await page.evaluate(() => ({
      toast: document.querySelector("#toast")?.textContent,
      rtc: window.rtc?.slice(-60),
      status: document.querySelector(".live-source")?.textContent,
      connection: window.pc?.connectionState,
    })),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
