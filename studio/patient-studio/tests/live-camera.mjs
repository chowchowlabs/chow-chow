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
    const ctx = await browser.newContext({ permissions: ["microphone", "camera"] });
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
    await click("Talk to Chow Chow");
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
    await ctx.close();
    console.log(
      (native ? "Glasses" : "Phone") +
        " preview, cancellation, one capture per delegated turn and shutdown passed.",
    );
  }
  state = null;
  const typedPage = await browser.newPage();
  const clarification = "What was in the glass?";
  await typedPage.route("**/api/assistant/personal-agent", (route) =>
    route.fulfill({ json: { text: clarification, ids: [], needsMealDetails: true } }),
  );
  await typedPage.goto("http://127.0.0.1:" + server.address().port + "/patient/studio/");
  await typedPage.locator("#question").fill("Log this drink.");
  await typedPage.locator("#compose .send").click();
  await typedPage.getByText(clarification, {exact:true}).waitFor();
  assert.equal(state.entries.length, 0);
  await typedPage.close();
  console.log("Typed drink logging requests clarification before saving.");
} finally {
  await browser.close();
  server.close();
}
