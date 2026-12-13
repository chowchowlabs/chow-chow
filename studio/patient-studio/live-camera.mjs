// Camera acquisition is scoped to an explicit operation. Late permission grants and
// captures are discarded when the user cancels or the voice session ends.
export function liveCamera({native, source, sendImage, changed, receipt, cue}) {
  let mode = "off", camera = source, preview = null, last = null, error = "";
  let generation = 0, stream, video, timer;
  const label = () => camera === "glasses" ? "Glasses camera" : "Phone camera";
  const emit = () => changed({mode,source:label(),preview,last,error});
  function release() {
    clearInterval(timer);
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    if (video) video.srcObject = null;
    video = null;
    if (camera === "glasses") native("cameraOff")?.catch(()=>{});
  }
  function stop(message = "") {
    generation++;
    if (mode !== "off") release();
    mode = "off";
    preview = null;
    error = message;
    emit();
  }
  function check(id) {
    if (id !== generation) throw Error("Camera sharing cancelled.");
  }
  async function openPhone(id) {
    const acquired = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"}}});
    if (id !== generation) {
      acquired.getTracks().forEach(track => track.stop());
      check(id);
    }
    stream = acquired;
    video = document.createElement("video");
    video.playsInline = video.muted = true;
    video.srcObject = stream;
    stream.getVideoTracks()[0].onended = () => { if (id === generation) stop("Phone camera disconnected."); };
    await video.play();
    check(id);
  }
  function snapshot(max) {
    if (!video?.videoWidth) return null;
    const scale = Math.min(1,max / Math.max(video.videoWidth,video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d").drawImage(video,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/jpeg",0.75);
  }
  function transmit(src, single) {
    if (!sendImage(src)) throw Error("Image could not be sent. Check the connection and try again.");
    last = {src,source:label(),time:Date.now()};
    if (single) { receipt(last); cue(); }
    emit();
  }
  async function take(review) {
    if (mode !== "off") throw Error("Finish the current camera action first.");
    const id = ++generation;
    mode = "opening";
    error = "";
    emit();
    try {
      if (camera === "phone") await openPhone(id);
      const src = camera === "glasses" ? await native("photo") : snapshot(1280);
      check(id);
      if (!src) throw Error("No image arrived. Try again.");
      if (review) { release(); preview = src; mode = "preview"; emit(); }
      else { transmit(src,true); stop(); }
    } catch (e) {
      if (id === generation) stop(e.message);
      throw e;
    }
  }
  async function share() {
    if (mode !== "off" && mode !== "preview") throw Error("Camera is already in use.");
    const id = ++generation;
    mode = "opening";
    last = null;
    preview = null;
    error = "";
    emit();
    try {
      if (camera === "glasses") await native("cameraOn");
      else await openPhone(id);
      check(id);
      mode = "sharing";
      emit();
      let busy = false;
      async function tick() {
        if (busy || generation !== id) return;
        busy = true;
        try {
          const src = camera === "glasses" ? await native("frame") : snapshot(512);
          if (id === generation && src) transmit(src,false);
          else if (id === generation) emit();
        } catch (e) { if (id === generation) stop(e.message); }
        finally { busy = false; }
      }
      timer = setInterval(tick,1000);
      await tick();
      check(id);
    } catch (e) {
      if (id === generation) stop(e.message);
      throw e;
    }
  }
  return {take,share,stop,
    get state() { return mode; },
    get lastImage() { return last?.src; },
    get source() { return label(); },
    usePhone() { stop(); camera = "phone"; emit(); },
    sendPreview() {
      if (mode !== "preview" || !preview) throw Error("Take a photo first.");
      transmit(preview,true);
      stop();
    }
  };
}

export function permitsCamera(action, utterance) {
  const text = utterance.toLowerCase().replace(/[’']/g,"").trim();
  if (/\b(dont|do not|never|without|no camera|stop|hypothetical|if i|if someone|what happens|what would|how do i)\b/.test(text)) return false;
  if (action === "share") return /^(?:(?:hey |okay |ok )?chow chow[, ]*|please |can you |could you )*(?:keep (?:looking|watching|sharing)|(?:start |turn on )(?:continuous sharing|camera sharing)|share (?:my |the )?(?:glasses |phone )?camera)\b/.test(text);
  return /\b(?:take a look|look at (?:this|that|my|the)|(?:take|send|share) (?:one |a )?(?:photo|picture)|what(?:s| is) (?:on|in) (?:my|this|the) (?:plate|bowl|glass|cup)|what (?:am i (?:holding|looking at)|do you see)|(?:read|look at) this (?:label|package)|what does this (?:say|label say)|what is this|whats this)\b/.test(text);
}
