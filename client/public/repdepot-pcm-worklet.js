/* global sampleRate */
/**
 * Audio thread of the repDepot assistant: microphone (44.1/48 kHz float) → 16 kHz mono PCM16, posted in
 * 20 ms frames (320 samples) with their loudness. Runs off the main thread, so the UI never stutters.
 * The resampler averages the input samples that fall into each output sample (a box low-pass filter), which
 * is enough for speech recognition and avoids aliasing from plain decimation.
 */
const TARGET_RATE = 16000;
const FRAME = 320;

class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / TARGET_RATE; // input samples per output sample
    this.pos = 0; // fractional position in the current input block
    this.acc = 0;
    this.count = 0;
    this.frame = new Int16Array(FRAME);
    this.filled = 0;
    this.energy = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i += 1) {
      this.acc += channel[i];
      this.count += 1;
      this.pos += 1;
      if (this.pos >= this.step) {
        this.pos -= this.step;
        const v = Math.max(-1, Math.min(1, this.acc / this.count));
        this.acc = 0;
        this.count = 0;
        this.energy += v * v;
        this.frame[this.filled] = v < 0 ? v * 0x8000 : v * 0x7fff;
        this.filled += 1;
        if (this.filled === FRAME) {
          const rms = Math.sqrt(this.energy / FRAME);
          const out = this.frame;
          this.port.postMessage({ pcm: out.buffer, rms }, [out.buffer]);
          this.frame = new Int16Array(FRAME);
          this.filled = 0;
          this.energy = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('repdepot-pcm', PcmCapture);
