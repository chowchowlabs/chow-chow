// Run after an offline Studio build. This uses sample profiles and makes no server requests.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright-core";

const pageURL = "https://companion-demos.avocadolabs.org/patient/studio/";
const html = await readFile(new URL("../../web/patient/studio/index.html", import.meta.url), "utf8");
const bridge = await readFile(new URL("../GlassesChat.js", import.meta.url), "utf8");
const browser = await chromium.launch({channel: "chrome"});
try {
  const page = await browser.newPage({isMobile: true, viewport: {width: 390, height: 844}});
  page.setDefaultTimeout(10000);
  await page.route("**/*", route => route.request().url() === pageURL
    ? route.fulfill({contentType: "text/html", body: html}) : route.abort());
  await page.addInitScript(() => { window.webkit = {messageHandlers:{glasses:{postMessage:message => (window.messages ||= []).push(message)}}}; });
  await page.goto(pageURL);
  await page.locator("#compose").waitFor();
  const menu = page.getByRole("button", {name:"Open menu"});
  assert.equal(await page.locator("#journal-drawer").isVisible(), false);
  await page.evaluate(() => {
    window.messages = [];
    window.submissions = [];
    document.addEventListener("submit", event => {
      if (event.target.id === "compose") window.submissions.push(event.target.querySelector("#question").value);
    }, true);
    window.webkit = {messageHandlers: {glasses: {postMessage: message => window.messages.push(message)}}};
  });
  if (!await page.evaluate(() => Boolean(window.glassesChat))) await page.addScriptTag({content: bridge});
  await menu.click();
  await page.getByRole("button", {name:"Settings and household memory"}).click();
  const micSetting = page.getByLabel("Microphone", {exact:true});
  assert.equal(await micSetting.inputValue(), "automatic");
  await micSetting.selectOption("glasses");
  await page.getByRole("button", {name: "Manage Meta glasses"}).click();
  assert.equal(await page.evaluate(() => window.messages.at(-1).action), "settings");
  await page.locator("#sheet").evaluate(dialog => dialog.close());
  await page.evaluate(() => window.glassesChat.configure(true));
  const add = page.getByRole("button", {name:"Add attachment"});
  await add.click();
  assert.equal(await page.getByRole("button",{name:"Camera",exact:true}).isVisible(), true);
  const rows = await page.locator("#chow-chow-attachments button").evaluateAll(items => items.map(item => {
    const icon = item.querySelector("svg").getBoundingClientRect();
    const label = item.querySelector("span").getBoundingClientRect();
    return {iconX: icon.x, labelX: label.x, offset: (icon.top + icon.height/2) - (label.top + label.height/2)};
  }));
  assert.equal(rows.length, 3);
  assert.ok(rows.every(row => row.iconX === rows[0].iconX && row.labelX === rows[0].labelX && Math.abs(row.offset) <= 1));
  const docPicker = page.waitForEvent("filechooser");
  await page.getByRole("button",{name:"Upload file"}).click();
  await docPicker;
  assert.equal(await add.getAttribute("aria-expanded"), "false");
  for (const width of [320,390,440]) {
    await page.setViewportSize({width, height:844});
    const layout = await page.locator("#compose").evaluate(form => {
      function midY(selector) {
        const rect = form.querySelector(selector).getBoundingClientRect();
        return rect.top + rect.height / 2;
      }
      const field = form.querySelector("#question");
      return {
        centers: ["#chow-chow-add svg", "#question", "[data-a=voice] svg", ".send svg"].map(midY),
        fits: field.scrollHeight <= field.clientHeight + 1,
        alignment: getComputedStyle(field).textAlign,
        height: form.getBoundingClientRect().height
      };
    });
    assert.ok(Math.max(...layout.centers) - Math.min(...layout.centers) <= 1, JSON.stringify(layout));
    assert.ok(layout.fits && layout.height >= 44 && layout.height <= 48 && layout.alignment === "left", JSON.stringify(layout));
  }
  await page.setViewportSize({width:390, height:844});
  const mic = page.locator('#compose [data-a="voice"]');
  await mic.click();
  const capture = await page.evaluate(() => window.messages.at(-1));
  assert.equal(capture.action, "voice");
  assert.equal(capture.source, "glasses");
  await page.evaluate(id => window.glassesChat.progress(id, "listening", "Glasses mic"), capture.id);
  const waveform = page.locator(".chow-chow-meter path");
  const quiet = await waveform.getAttribute("d");
  await page.evaluate(id => window.glassesChat.level(id,0.65), capture.id);
  assert.notEqual(await waveform.getAttribute("d"), quiet);
  assert.equal(await page.locator("#question").inputValue(), "");
  assert.equal(await page.getByRole("button", {name:"Finish",exact:true}).count(), 0);
  const stop = page.getByRole("button", {name:"Stop dictation",exact:true});
  assert.equal(await mic.isVisible(), false);
  await stop.click();
  assert.deepEqual(await page.evaluate(() => window.messages.at(-1)), {action: "finish", id: capture.id});
  await page.evaluate(id => window.glassesChat.complete(id, "voice", "What can I cook with lentils?"), capture.id);
  assert.equal(await page.locator("#question").inputValue(), "What can I cook with lentils?");
  assert.equal(await mic.isVisible(), true);
  assert.deepEqual(await page.evaluate(() => window.submissions), []);
  const send = page.locator("#compose .send");
  await send.click();
  await page.waitForFunction(() => window.messages.some(m => m.action === "reply" && m.text.trim()));
  await page.locator("#question").fill("For dinner:");
  await mic.click();
  const sendRecording = page.getByRole("button", {name:"Send recording"});
  const direct = await page.evaluate(() => window.messages.at(-1).id);
  await page.evaluate(id => window.glassesChat.progress(id,"listening","Listening…"), direct);
  await sendRecording.click();
  assert.equal(await sendRecording.isDisabled(), true);
  await page.locator("#compose").evaluate(form => form.requestSubmit());
  assert.equal(await page.evaluate(id => window.messages.filter(m => m.action === "finish" && m.id === id).length, direct), 1);
  assert.equal(await page.evaluate(() => window.submissions.length), 1);
  await page.evaluate(id => window.glassesChat.complete(id,"voice","a lentil salad",""), direct);
  assert.equal(await page.evaluate(id => window.glassesChat.complete(id,"voice","again",""), direct), false);
  assert.deepEqual(await page.evaluate(() => window.submissions), ["What can I cook with lentils?","For dinner: a lentil salad"]);
  await page.waitForFunction(() => window.messages.filter(m => m.action === "reply").length >= 2);
  await mic.click();
  const first = await page.evaluate(() => window.messages.at(-1));
  await sendRecording.click();
  await page.evaluate(id => window.glassesChat.progress(id,"listening","Listening…"), first.id);
  assert.deepEqual(await page.evaluate(() => window.messages.at(-1)), {action:"finish", id:first.id});
  await page.evaluate(id => window.glassesChat.complete(id, "voice", "", "No speech detected."), first.id);
  assert.equal(await page.evaluate(() => window.submissions.length), 2);
  await page.getByRole("button", {name: "Try again"}).click();
  const retry = await page.evaluate(() => window.messages.at(-1));
  assert.equal(retry.source, "glasses");
  assert.notEqual(first.id, retry.id);
  await page.evaluate(id => window.glassesChat.progress(id,"listening","Listening…"), retry.id);
  await page.getByRole("button", {name:/switch to Automatic/}).click();
  const automatic = await page.evaluate(() => window.messages.at(-1));
  assert.equal(automatic.source, "automatic");
  await page.evaluate(id => window.glassesChat.progress(id,"listening","AirPods Pro mic"), automatic.id);
  assert.equal(await page.locator("[data-record=source]").innerText(), "AirPods Pro mic ⇄");
  await page.getByRole("button", {name: "Cancel recording"}).click();
  const photo = page.locator('#compose [data-input="attach-photo"]');
  await add.click();
  await photo.click();
  const picture = await page.evaluate(() => window.messages.at(-1));
  assert.equal(picture.action, "photo");
  await page.evaluate(id => window.glassesChat.complete(id, "photo", "", "Couldn’t take a photo."), picture.id);
  const phoneCamera = page.waitForEvent("filechooser");
  await page.getByRole("button", {name:"Use iPhone camera"}).click();
  const chooser = await phoneCamera;
  assert.equal(await chooser.element().getAttribute("capture"), "environment");
  await chooser.setFiles(new URL("../assets/chickpea-label.jpg", import.meta.url).pathname);
  await page.locator(".compose-attachment img").waitFor();
  await add.click();
  await photo.click();
  const nextPhoto = await page.evaluate(() => window.messages.at(-1));
  assert.equal(nextPhoto.source, "glasses");
  const jpg = await readFile(new URL("../assets/chickpea-label.jpg", import.meta.url), "base64");
  await page.evaluate(([id, jpg]) => window.glassesChat.complete(id, "photo", jpg), [nextPhoto.id, jpg]);
  await page.locator(".compose-attachment img").waitFor();
  await mic.click();
  const old = await page.evaluate(() => window.messages.at(-1));
  await page.evaluate(id => window.glassesChat.progress(id,"listening","Listening…"), old.id);
  await sendRecording.click();
  await menu.click();
  await page.locator("#drawer-nav [data-page=library]").click();
  assert.equal(await page.evaluate(id => window.glassesChat.complete(id, "voice", "Stale capture"), old.id), false);
  assert.equal(await page.evaluate(() => window.submissions.length), 2);
  const beforeLibrary = await page.evaluate(() => window.messages.filter(m => m.action === "reply").length);
  await page.locator("#question").fill("Lentil soup");
  await page.locator("#compose .send").click();
  // Offline Library returns search results. Supply the transcript the hosted food agent would append.
  await page.evaluate(() => {
    const log = document.createElement("div");
    log.className = "ap-transcript";
    log.innerHTML = '<div class="ap-turn" data-who="user"><p>Lentil soup</p></div>' +
      '<div class="ap-turn" data-who="agent"><p>Sample Library answer.</p></div>';
    document.querySelector("#main").append(log);
  });
  await page.waitForFunction(count => window.messages.filter(m => m.action === "reply").length > count, beforeLibrary);
  assert.equal(await page.evaluate(() => window.messages.at(-1).text), "Sample Library answer.");
  await page.evaluate(() => window.glassesChat.configure(false));
  await menu.click();
  await page.locator("#drawer-nav [data-page=home]").click();
  await menu.click();
  await page.getByRole("button", {name:"Settings and household memory"}).click();
  assert.equal(await micSetting.inputValue(), "glasses");
  await micSetting.selectOption("automatic");
  await page.locator("#sheet").evaluate(dialog => dialog.close());
  await mic.click();
  const builtIn = await page.evaluate(() => window.messages.at(-1));
  assert.equal(builtIn.source, "automatic");
  await page.evaluate(id => window.glassesChat.progress(id,"listening","iPhone mic"), builtIn.id);
  assert.equal(await page.locator(".chow-chow-meter [role=status]").innerText(), "iPhone mic");
  await page.getByRole("button", {name: "Cancel recording"}).click();
  const filePicker = page.waitForEvent("filechooser");
  await add.click();
  await page.getByRole("button",{name:"Photo library"}).click();
  await filePicker;
  console.log("Passed Automatic and Meta glasses selection, active input labels, composer and menu alignment, stop-to-edit, direct dictation send, chat and Library replies, standalone photo attachment, stale capture, and ordinary file picker.");
} finally {
  await browser.close();
}
