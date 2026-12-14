// Hosted composer, synthetic phone/glasses cameras and deterministic Live events.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { chromium } from "playwright-core";

const built = new URL("../../web/patient/studio/", import.meta.url);
const [missingHandoff] = JSON.parse(
  await readFile(new URL("../../../tests/food-logging/voice-cases.json", import.meta.url)),
);
let state,
  revision = 1,
  captures = 0;
const server = createServer(async (req, res) => {
  if (req.url.startsWith("/patient/studio/")) {
    const file = req.url.split("/").pop() || "index.html";
    if (!["index.html", "app.js", "style.css", "appearance.css", "appearance.js"].includes(file)) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader(
      "Content-Type",
      file.endsWith(".css") ? "text/css" : file.endsWith(".html") ? "text/html" : "text/javascript",
    );
    res.end(await readFile(new URL(file, built)));
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const data = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("X-Avocado-Journal", "synthetic");
  let result = {};
  if (req.url === "/api/journal") {
    if (req.method === "PUT") {
      state = data.state;
      revision++;
    }
    result = { state: state || null, revision, displayName: "Test" };
  } else if (req.url === "/api/live/voice") result = { sdp: "answer" };
  else if (req.url === "/api/live/meal") {
    if (data.words === missingHandoff.first || data.attached) result = { action: "inspect" };
    else if (data.words === missingHandoff.correction)
      result = {
        action: "correct",
        edits: [{ index: 0, quantity: 0.5, unit: "fraction", evidence: data.words }],
      };
    else if (data.words === missingHandoff.save) result = { action: "save", save: true };
    else result = { action: "general", reply: "Hello!" };
  } else if (req.url === "/api/live/analyze") {
    captures++;
    result = { foods: [{ name: "rice", lowGrams: 90, highGrams: 150 }] };
  }
  res.end(JSON.stringify(result));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
});
try {
  for (const native of [false, true]) {
    state = null;
    captures = 0;
    const ctx = await browser.newContext({
      permissions: ["microphone", "camera"],
      ...(native && { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }),
    });
    const page = await ctx.newPage();
    await page.addInitScript((native) => {
      window.cameraOpens = 0;
      window.heard = [];
      speechSynthesis.speak = (line) => {
        window.heard.push(line.text);
        if (!line.text.startsWith("Logged.")) setTimeout(() => line.onend?.(), 30);
      };
      window.cancels = 0;
      speechSynthesis.cancel = () => {
        window.cancels++;
      };
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (spec) => {
        const stream = await original(spec);
        if (spec.video) {
          cameraOpens++;
          window.videoTrack = stream.getVideoTracks()[0];
          if (window.delayed) await new Promise((r) => (window.release = r));
        }
        if (spec.audio) window.audioTrack = stream.getAudioTracks()[0];
        return stream;
      };
      if (native)
        window.webkit = {
          messageHandlers: {
            avoLive: {
              async postMessage({ action }) {
                if (action === "startVoice") return "glasses";
                if (action === "route") return "Glasses mic";
                if (action === "photo") {
                  cameraOpens++;
                  if (window.delayed) await new Promise((r) => (window.release = r));
                  return document.createElement("canvas").toDataURL("image/jpeg");
                }
              },
            },
          },
        };
      window.RTCPeerConnection = class {
        iceGatheringState = "complete";
        addTrack() {}
        close() {}
        createDataChannel() {
          return (window.events = {
            readyState: "open",
            sent: [],
            send(data) {
              this.sent.push(JSON.parse(data));
            },
            receive(p) {
              this.onmessage({ data: JSON.stringify(p) });
            },
          });
        }
        async createOffer() {
          return { sdp: "v=0" };
        }
        async setLocalDescription(offer) {
          this.localDescription = offer;
        }
        async setRemoteDescription() {
          events.receive({ type: "session.started" });
        }
      };
    }, native);
    await page.goto("http://127.0.0.1:" + server.address().port + "/patient/studio/");
    const click = (label) => page.getByRole("button", { name: label, exact: true }).click();
    const draft = "Lunch with a side salad. ".repeat(140);
    if (native) {
      const menu = page.getByRole("button", {name:"Open menu"});
      const live = page.getByRole("button", {name:"Talk to Chow Chow"});
      assert.ok((await live.boundingBox()).x > 195 && (await live.boundingBox()).y < 60);
      await menu.click();
      await page.getByRole("button", {name:"Search chats"}).click();
      await page.getByRole("dialog").getByRole("button", {name:"Close dialog"}).click();
      const field = page.locator("#question");
      const tabs = page.locator("#app-nav");
      assert.equal(await tabs.isVisible(), true);
      await field.fill("Lunch");
      const short = await field.boundingBox();
      await field.fill(draft);
      const tall = await field.boundingBox();
      assert.ok(tall.height > short.height && tall.height <= 128);
      const scrolls = await field.evaluate(el => {
        el.scrollTop = el.scrollHeight;
        return el.scrollTop > 0 && el.scrollHeight > el.clientHeight;
      });
      assert.ok(scrolls);
      assert.equal(await tabs.isVisible(), false);
      await field.blur();
      assert.equal(await tabs.isVisible(), true);
      assert.equal(await field.inputValue(), draft);
      await field.focus();
      assert.equal(await tabs.isVisible(), false);
      assert.equal(await page.getByRole("button", {name:"Send question"}).isVisible(), true);
      await field.fill("Lunch");
      assert.equal((await field.boundingBox()).height, short.height);
      await field.fill(draft);
    }
    await click("Talk to Chow Chow");
    if (native) {
      assert.equal(await page.locator("#question").inputValue(), draft);
      await page.locator("#question").fill("");
    }
    await page.getByText(/Camera off ·/).waitFor();
    assert.equal(await page.evaluate(() => cameraOpens), 0);
    await click("Show Chow Chow");
    await page.getByText("Preview · Only on this device").waitFor();
    assert.equal(captures, 0);
    await click("Cancel");
    await page.evaluate(({ first }) => {
      events.receive({ type: "session.input_transcript.delta", start_ms: 0, end_ms: 1200, delta: first });
      const p = { type: "session.delegation.created", offset_ms: 1300, delegation: { id: "one" } };
      events.receive(p);
      events.receive(p);
    }, missingHandoff);
    await page.waitForFunction(() => heard.some((line) => line.includes("rice")));
    assert.equal(captures, 1);
    assert.equal(await page.evaluate(() => cameraOpens), 2);
    assert.equal(await page.locator(".question .attached img").count(), 1);
    await page.evaluate(() => {
      window.delayed = true;
    });
    await click("Show Chow Chow");
    await page.waitForFunction(() => !!window.release);
    await click("Cancel");
    await page.evaluate(() => release());
    await page.waitForFunction(() => !window.videoTrack || videoTrack.readyState === "ended");
    assert.equal(captures, 1);
    // GPT-Live sometimes transcribes a correction and never sends a delegation.
    await page.evaluate(
      ({ correction }) =>
        events.receive({
          type: "session.input_transcript.delta",
          start_ms: 3200,
          end_ms: 4400,
          delta: correction,
        }),
      missingHandoff,
    );
    await page.waitForFunction(() => heard.some((line) => line.includes("half")));
    assert.equal(state.entries.length, 0);
    await page.evaluate(
      ({ save }) =>
        events.receive({ type: "session.input_transcript.delta", start_ms: 6500, end_ms: 7100, delta: save }),
      missingHandoff,
    );
    await page.waitForFunction(() => heard.some((line) => line.startsWith("Logged.")));
    assert.equal(captures, missingHandoff.expectedPhotos);
    assert.equal(state.entries.length, missingHandoff.expectedEntries);
    assert.equal(state.entries[0].reportedFoods[0].consumed.quantity, missingHandoff.expectedRice);
    await page.evaluate(() =>
      events.receive({
        type: "session.input_transcript.delta",
        start_ms: 8800,
        end_ms: 9050,
        delta: "[clink]",
      }),
    );
    assert.equal(await page.evaluate(() => cancels), 0);
    assert.ok(await page.evaluate(() => audioTrack.enabled && audioTrack.readyState === "live"));
    await page.evaluate(() =>
      events.receive({
        type: "session.input_transcript.delta",
        start_ms: 10900,
        end_ms: 11200,
        delta: "Stop.",
      }),
    );
    assert.equal(await page.evaluate(() => cancels), 0);
    await page.waitForFunction(() => cancels === 1, null, { timeout: 3000 });
    await page.evaluate(() => {
      window.delayed = false;
    });
    await click("Show Chow Chow");
    await page.getByText("Preview · Only on this device").waitFor();
    const previews = await page.evaluate(() => cameraOpens);
    await click("Send photo");
    await page.waitForFunction(() => heard.filter((line) => line.startsWith("I see ")).length === 2);
    assert.equal(captures, 2);
    assert.equal(await page.evaluate(() => cameraOpens), previews);
    await click("End Live");
    assert.equal(await page.evaluate(() => audioTrack.readyState), "ended");
    if (native) {
      const toolbar = page.locator(".reply-toolbar[data-reply-id]").first();
      const turnId = decodeURIComponent(await toolbar.getAttribute("data-reply-id"));
      const up = toolbar.getByRole("button", {name:"Thumbs up"});
      const down = toolbar.getByRole("button", {name:"Thumbs down"});
      for (const [button, rating] of [[up, "up"], [down, "down"], [down, undefined]]) {
        const saved = page.waitForResponse(response => {
          const request = response.request();
          if (!response.url().endsWith("/api/journal") || request.method() !== "PUT") return false;
          const messages = request.postDataJSON().state.threads.flatMap(t => t.messages);
          return messages.some(m => m.turnId === turnId && m.rating === rating);
        });
        await button.click();
        await saved;
        assert.equal(await up.getAttribute("aria-pressed"), String(rating === "up"));
        assert.equal(await down.getAttribute("aria-pressed"), String(rating === "down"));
      }
    }
    await ctx.close();
    console.log(
      (native ? "Glasses" : "Phone") +
        " preview, cancellation, one capture per delegated turn and shutdown passed.",
    );
  }
} finally {
  await browser.close();
  server.close();
}
