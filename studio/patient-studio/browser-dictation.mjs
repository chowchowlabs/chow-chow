// Ordinary browsers record the selected input and run Whisper only after recording stops.
let current;
let model;
let runtimeReady;

async function loadModel() {
  const base = new URL("whisper/", document.baseURI);
  if (!runtimeReady) {
    runtimeReady = import(new URL("index.js", base).href).then(runtime => {
      runtime.configureWasm({threads:false});
      return runtime;
    }).catch(error => { runtimeReady = null; throw error; });
  }
  const runtime = await runtimeReady;
  return runtime.initWhisper({
    filePath:new URL("base-q5_1.bin", base).href, useGpu:false,
    modelCacheName:"avocado-whisper", modelCacheKey:"ggml-base-q5_1-422f1ae4",
  });
}

function release(session) {
  clearInterval(session.meter);
  clearTimeout(session.limit);
  if (session.recorder?.state === "recording") session.recorder.stop();
  session.stream?.getTracks().forEach(track => track.stop());
  if (session.audio?.state !== "closed") session.audio?.close().catch(() => {});
}

function complete(session, text, error) {
  if (current !== session) return;
  current = null;
  release(session);
  window.glassesChat.complete(session.id, "voice", text, error);
}

async function openInput(session) {
  const devices = navigator.mediaDevices;
  if (!devices?.getUserMedia || !globalThis.MediaRecorder) throw new Error("This browser cannot record from a microphone. Try a current browser over HTTPS.");
  let stream = await devices.getUserMedia({audio:true});
  try {
    if (session.source === "glasses" && current === session) {
      const matches = label => /ray[ -]?ban|rb meta|oakley meta|meta (ai )?glasses/i.test(label);
      if (!matches(stream.getAudioTracks()[0]?.label || "")) {
        const glasses = (await devices.enumerateDevices()).find(d => d.kind === "audioinput" && matches(d.label));
        stream.getTracks().forEach(t => t.stop());
        if (!glasses) throw new Error("The browser cannot see a Meta glasses microphone. Connect the glasses or choose Automatic.");
        if (current !== session) return stream;
        stream = await devices.getUserMedia({audio:{deviceId:{exact:glasses.deviceId}}});
      }
    }
    return stream;
  } catch (error) {
    stream.getTracks().forEach(t => t.stop());
    throw error;
  }
}

async function start(session) {
  current = session;
  try {
    session.audio = new AudioContext();
    await session.audio.resume();
    if (current !== session) return;
    const stream = await openInput(session);
    if (current !== session) { stream.getTracks().forEach(t => t.stop()); return; }
    session.stream = stream;
    const track = stream.getAudioTracks()[0];
    const input = session.audio.createMediaStreamSource(stream);
    const analyser = session.audio.createAnalyser();
    analyser.fftSize = 256;
    input.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    session.meter = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      window.glassesChat.level(session.id, peak);
    }, 90);
    const recording = new MediaRecorder(stream);
    session.recorder = recording;
    const chunks = [];
    recording.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recording.onstop = () => transcribe(session, new Blob(chunks, {type:recording.mimeType}));
    recording.onerror = () => complete(session, "", "The microphone recording failed. Try again.");
    recording.start();
    const label = track.label.replace(/^default\s*[-:]\s*/i, "").trim();
    const name = session.source === "glasses" ? "Glasses mic" : !label ? "System microphone" :
      /mic(rophone)?\b/i.test(label) ? label : label + " mic";
    window.glassesChat.progress(session.id, "listening", name);
    track.onended = () => finish(session);
    session.limit = setTimeout(() => finish(session), 60000);
  } catch (error) {
    complete(session, "", error.name === "NotAllowedError" ? "Allow microphone access in your browser and try again." : error.message);
  }
}

function finish(session) {
  if (session.recorder?.state !== "recording") return;
  window.glassesChat.progress(session.id, "transcribing", "Transcribing on this device…");
  release(session);
}

async function transcribe(session, blob) {
  if (current !== session) return;
  try {
    const decoder = new OfflineAudioContext(1, 1, 16000);
    const buffer = await decoder.decodeAudioData(await blob.arrayBuffer());
    const samples = buffer.getChannelData(0);
    if (samples.length < 2880 || !samples.some(value => Math.abs(value) > 0.003)) throw new Error("No speech detected.");
    if (current !== session) return;
    if (!model) {
      window.glassesChat.progress(session.id, "transcribing", "Loading Whisper (60 MB model)…");
      model = loadModel().catch(() => { model = null; throw new Error("Whisper couldn’t load. Check your connection and try again."); });
    }
    const whisper = await model;
    if (current !== session) return;
    window.glassesChat.progress(session.id, "transcribing", "Transcribing on this device…");
    const job = whisper.transcribeData(samples, {language:"auto", translate:false});
    session.stopInference = job.stop;
    const answer = await job.promise;
    const spans = (answer.segments || []).filter(span => (span.noSpeechProb ?? 0) < .7);
    const text = (answer.segments?.length ? spans.map(span => span.text).join("") : answer.result || "").trim();
    complete(session, text, text ? "" : "No speech detected.");
  } catch (error) {
    complete(session, "", error.message || "Whisper couldn’t transcribe this recording.");
  }
}

function handle(message) {
  if (message.action === "voice") { start({id:message.id, source:message.source}); return; }
  if (!current || current.id !== message.id) return;
  if (message.action === "finish") finish(current);
  if (message.action === "cancel") {
    const session = current;
    current = null;
    release(session);
    session.stopInference?.();
  }
}

// Native document-end injection precedes load, including in previously installed iPhone builds.
const install = () => window.installWebComposer?.(handle);
if (document.readyState === "complete") setTimeout(install, 0);
else window.addEventListener("load", install, {once:true});
