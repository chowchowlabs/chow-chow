// Use a test account or the sample Studio. The audio clip is cancelled or left in the draft.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {chromium} from "playwright-core";

const url = process.env.VOICE_TEST_URL;
const clip = process.env.VOICE_TEST_WAV;
if (!url || !clip) throw new Error("Set VOICE_TEST_URL and VOICE_TEST_WAV to a Studio URL and a WAV speech fixture.");
const browser = await chromium.launch({channel:"chrome", args:[
  "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
  "--use-file-for-fake-audio-capture=" + resolve(clip),
]});
try {
  const page = await browser.newPage();
  await page.goto(url);
  if (process.env.VOICE_TEST_CODE_FILE && await page.locator('input[name=code]').isVisible()) {
    await page.locator('input[name=code]').fill((await readFile(process.env.VOICE_TEST_CODE_FILE, "utf8")).trim());
    await page.locator('form button').click();
  }
  await page.getByRole("button",{name:"Add attachment"}).waitFor();
  const requests = [];
  page.on("request", request => requests.push({url:request.url(), method:request.method()}));
  await page.getByRole("button",{name:"Dictate a voice note"}).click();
  await page.waitForFunction(() => document.querySelector(".chow-chow-meter > svg")?.style.display === "");
  const label = await page.locator(".chow-chow-meter [role=status]").innerText();
  assert.ok(label && !label.includes("Opening"));
  await page.waitForTimeout(4800);
  await page.getByRole("button",{name:"Stop dictation"}).click();
  await page.waitForFunction(() => document.querySelector("#question")?.value.trim() ||
    document.querySelector("#chow-chow-capture [role=status]")?.textContent, null,{timeout:150000});
  const problem = page.locator("#chow-chow-capture [role=status]");
  assert.equal(await problem.count() ? await problem.innerText() : "", "");
  const text = await page.locator("#question").inputValue();
  assert.ok(text.length > 4);
  if (process.env.VOICE_TEST_EXPECT) assert.ok(text.toLowerCase().includes(process.env.VOICE_TEST_EXPECT.toLowerCase()), text);
  assert.ok(!requests.some(req => req.method === "POST" && /voice|transcrib|audio/.test(req.url)));
  assert.ok(await page.evaluate(async () => (await (await caches.open("avocado-whisper")).keys()).length > 0));
  console.log("PASS: browser recorded from the automatic input, stopped, transcribed locally and cached Whisper.");
} finally { await browser.close(); }
