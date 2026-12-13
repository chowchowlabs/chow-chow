import { api } from "./gemini-session.mjs";
import { liveCamera } from "./live-camera.mjs";

// Live emits timestamped word fragments and delegation offsets, without turn IDs.
// Keep each original utterance available after chat rendering and across slow tools.
export function voiceSession({
  audio,
  unlocked,
  profile,
  threadId,
  runMeal,
  onTranscript,
  onTurn,
  status,
  changed,
  receipt,
  firstUse,
  ended,
  hasDraft,
  notice,
}) {
  const controller = new AbortController(),
    { signal } = controller;
  const id = crypto.randomUUID(),
    bridge = window.webkit?.messageHandlers?.avoLive;
  const native = (action) => bridge?.postMessage({ id, action });
  let peer,
    channel,
    stream,
    camera,
    timer,
    ready = false,
    trackLabel = "Microphone",
    readout;
  let q = "",
    answer = "",
    turn,
    reading = false,
    typedBusy = false,
    receiptStarted = 0;
  let settleTimer, interruptTimer, readoutTurn, lastMealTurn;
  const turns = [],
    delegations = new Set();
  let work = Promise.resolve();
  const speaker = document.createElement("audio");
  const send = (type, body = {}) => {
    if (channel?.readyState === "open") channel.send(JSON.stringify({ type, ...body }));
  };
  function finish(notice = "") {
    if (q.trim() || answer.trim()) onTurn(q.trim(), answer.trim(), notice);
    q = answer = "";
  }
  function stop(reason) {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    clearTimeout(settleTimer);
    clearTimeout(interruptTimer);
    send("session.close");
    camera?.stop();
    if (readout) window.speechSynthesis?.cancel();
    peer?.close();
    stream?.getTracks().forEach((t) => t.stop());
    speaker.pause();
    speaker.srcObject = null;
    audio.close().catch(() => {});
    native("stop")?.catch(() => {});
    finish(reason || "Voice ended.");
    ended(reason);
  }
  function cancelReadout() {
    if (!readout) return;
    clearTimeout(interruptTimer);
    readout = null;
    reading = false;
    window.speechSynthesis.cancel();
  }
  function speakReceipt(text, onFailure) {
    if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return false;
    cancelReadout();
    const line = new SpeechSynthesisUtterance(text);
    reading = true;
    readout = line;
    readoutTurn = turn;
    receiptStarted = performance.now();
    line.onend = () => {
      if (readout === line) {
        reading = false;
        readout = null;
        if (turn !== readoutTurn && !turn?.local) speaker.muted = false;
      }
    };
    line.onerror = () => {
      if (readout !== line) return;
      reading = false;
      readout = null;
      if (!signal.aborted) onFailure?.();
    };
    window.speechSynthesis.speak(line);
    return true;
  }
  function expectsMeal(text) {
    const normalized = text
      .trim()
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/[.,!?]+$/, "");
    if (
      /^(?:what(?:s| is| foods? (?:is|are)) (?:on|in) (?:my|this|the) (?:plate|bowl)|(?:please )?(?:take a look at|look at) (?:my|this) (?:meal|plate|lunch|dinner|breakfast))$/.test(
        normalized,
      )
    )
      return true;
    if (!(hasDraft?.() || lastMealTurn)) return false;
    return (
      /^(?:(?:wait|actually|no)[, ]+)*(?:(?:i (?:only |just )?(?:ate|had|finished|drank|consumed)\b)|(?:a third|one third|half|a quarter|two thirds|three quarters)\b)/.test(
        normalized,
      ) ||
      /^(?:yes[, ]+)?(?:please )?(?:log|save|record) (?:it|this|that|this meal|my meal)(?: please)?$/.test(
        normalized,
      )
    );
  }
  function scheduleFallback(t) {
    clearTimeout(settleTimer);
    if (!expectsMeal(t.text)) {
      if (!reading && !t.local) speaker.muted = false;
      return;
    }
    speaker.muted = true;
    settleTimer = setTimeout(() => {
      if (turn === t && !signal.aborted) void dispatch(t);
    }, 1300);
  }
  async function dispatch(t) {
    if (t.job) return t.job;
    if (hasDraft?.() || expectsMeal(t.text)) lastMealTurn = t;
    const task = async () => {
      // Delegations can arrive before the trailing words, including "don't save it".
      while (!signal.aborted && performance.now() - t.updated < 500)
        await new Promise((r) => setTimeout(r, 100));
      signal.throwIfAborted();
      let result;
      try {
        result = await runMeal(t.text.trim(), t.image);
      } catch (e) {
        result = { text: e.message || "The meal request failed." };
      }
      if (signal.aborted) return;
      const tag = { delegation_id: t.delegation ?? null };
      const content = (result.text || JSON.stringify(result.facts)).slice(0, 2400);
      if (turn !== t) {
        send("session.thinking.append", { ...tag, content: "Earlier request result: " + content });
        return;
      }
      const viaLive = () => {
        speaker.muted = false;
        t.local = false;
        send("session.commentary.append", { ...tag, content });
      };
      if (result.text) {
        speaker.muted = true;
        t.local = true;
        answer = result.text;
        onTranscript(q, answer);
        if (speakReceipt(result.text, viaLive)) {
          send("session.thinking.append", {
            ...tag,
            content: "The app is reading this result aloud. Wait for the user. " + content,
          });
          return;
        }
      }
      viaLive();
    };
    t.job = work.then(task).catch((e) => {
      if (!signal.aborted) stop(e.message);
    });
    work = t.job;
    return t.job;
  }
  function event(p) {
    if (signal.aborted) return;
    if (p.type === "session.started") {
      ready = true;
      clearTimeout(timer);
      status(trackLabel);
      firstUse();
      return;
    }
    if (p.type === "session.input_transcript.delta") {
      const gap = turn ? p.start_ms - turn.end : 0;
      if (!turn || (gap >= 800 && (answer || turn.job || gap >= 1800))) {
        if (turn) {
          if (expectsMeal(turn.text)) void dispatch(turn);
          finish();
        }
        turn = { start: p.start_ms, end: p.end_ms, text: "", local: false };
        turns.push(turn);
        speaker.muted = reading;
      }
      turn.end = p.end_ms;
      turn.updated = performance.now();
      turn.text += p.delta;
      if (reading && turn !== readoutTurn) {
        const statement = turn.text
          .trim()
          .toLowerCase()
          .replace(/[.,!?]/g, "");
        const words = statement.match(/\p{L}+/gu) || [];
        const stop = /^(?:stop|wait|hold on)\b/.test(statement);
        const acknowledgement = /^(?:uh huh|mm hmm|mhm|okay|ok|yeah|right|thanks|thank you)$/.test(statement);
        if (stop || (words.length >= 2 && !acknowledgement && !statement.startsWith("["))) {
          clearTimeout(interruptTimer);
          const line = readout;
          interruptTimer = setTimeout(
            () => {
              if (readout === line) {
                cancelReadout();
                speaker.muted = !!turn?.local;
              }
            },
            Math.max(0, 1400 - (performance.now() - receiptStarted)),
          );
        }
      }
      q = turn.text;
      onTranscript(q, answer);
      scheduleFallback(turn);
    } else if (p.type === "session.output_transcript.delta" && !reading && !speaker.muted) {
      answer += p.delta;
      onTranscript(q, answer);
    } else if (p.type === "session.delegation.created" && !delegations.has(p.delegation.id)) {
      delegations.add(p.delegation.id);
      send("session.thinking.append", {
        delegation_id: p.delegation.id,
        content: "Checking the original request.",
      });
      // A delegation can precede its captions. Associate it by audio time after delivery settles.
      setTimeout(() => {
        if (signal.aborted) return;
        const t = turns.findLast((item) => item.start <= p.offset_ms + 200);
        if (!t) return;
        t.delegation = p.delegation.id;
        void dispatch(t);
      }, 240);
    } else if (p.type === "session.closed") stop("Voice session ended.");
    else if (p.type === "error") notice(p.error?.message || "A voice command could not finish.");
  }
  async function start() {
    try {
      await unlocked;
      signal.throwIfAborted();
      const route = bridge ? await native("startVoice") : "phone";
      signal.throwIfAborted();
      camera = liveCamera({
        native,
        source: route,
        changed,
        receipt,
        cue() {},
        sendImage: () => !signal.aborted,
      });
      const acquired = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        video: false,
      });
      if (signal.aborted) {
        acquired.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = acquired;
      trackLabel = (bridge ? await native("route") : stream.getAudioTracks()[0]?.label) || "Microphone";
      signal.throwIfAborted();
      peer = new RTCPeerConnection();
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === "failed") stop("Voice connection failed.");
      };
      peer.ontrack = (e) => {
        speaker.srcObject = new MediaStream([e.track]);
        speaker.play().catch(() => stop("Audio playback could not start."));
      };
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));
      channel = peer.createDataChannel("oai-events");
      channel.onmessage = (e) => {
        try {
          event(JSON.parse(e.data));
        } catch (error) {
          stop(error.message);
        }
      };
      channel.onclose = () => stop("Voice disconnected.");
      timer = setTimeout(() => stop("Voice took too long to connect."), 25000);
      await peer.setLocalDescription(await peer.createOffer());
      if (peer.iceGatheringState !== "complete") {
        await new Promise((resolve, reject) => {
          const onState = () => {
            if (peer.iceGatheringState === "complete") {
              cleanup();
              resolve();
            }
          };
          const abort = () => {
            cleanup();
            reject(signal.reason);
          };
          function cleanup() {
            peer.removeEventListener("icegatheringstatechange", onState);
            signal.removeEventListener("abort", abort);
          }
          peer.addEventListener("icegatheringstatechange", onState);
          signal.addEventListener("abort", abort, { once: true });
          if (signal.aborted) abort();
          else onState();
        });
      }
      const response = await api(
        "/api/live/voice",
        { profile, threadId, sdp: peer.localDescription.sdp },
        signal,
      );
      signal.throwIfAborted();
      await peer.setRemoteDescription({ type: "answer", sdp: response.sdp });
    } catch (e) {
      if (!signal.aborted) stop(e.message);
    }
  }
  return {
    start,
    stop,
    get camera() {
      return ready ? camera : null;
    },
    async capture() {
      await camera.take(false);
      signal.throwIfAborted();
      return camera.lastImage;
    },

    async type(text, sendPreview = false) {
      if (!ready) throw Error("Wait until voice is ready.");
      if (typedBusy) throw Error("Chow Chow is finishing your request.");
      typedBusy = true;
      try {
        if (turn && expectsMeal(turn.text)) await dispatch(turn);
        await work;
        signal.throwIfAborted();
        finish();
        turn = { text, end: -Infinity, updated: -Infinity, local: false };
        q = text;
        onTranscript(q, "");
        if (sendPreview) {
          camera.sendPreview();
          turn.image = camera.lastImage;
        }
        await dispatch(turn);
      } finally {
        typedBusy = false;
      }
    },
  };
}
