// Batch 100 ms of mono signed PCM. The MIME type carries the AudioContext sample rate.
class ChowChowPCM extends AudioWorkletProcessor {
  constructor() {
    super();
    this.packet = new Int16Array(Math.round(sampleRate / 10));
    this.used = 0;
  }
  process(inputs) {
    for (const x of inputs[0]?.[0] || []) {
      this.packet[this.used++] = Math.round(Math.max(-1, Math.min(1, x)) * 32767);
      if (this.used === this.packet.length) {
        this.port.postMessage(this.packet.buffer, [this.packet.buffer]);
        this.packet = new Int16Array(this.used);
        this.used = 0;
      }
    }
    return true;
  }
}
registerProcessor("chow-chow-pcm", ChowChowPCM);
