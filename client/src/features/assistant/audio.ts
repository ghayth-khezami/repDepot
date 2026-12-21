// Served as a plain file from /public: a data: URL (what Vite inlines) could be blocked by a CSP.
const workletUrl = `${import.meta.env.BASE_URL}repdepot-pcm-worklet.js`;

/** 20 ms of 16 kHz mono PCM16 + its loudness (0..1). */
export interface Frame {
  pcm: ArrayBuffer;
  rms: number;
}

/**
 * Microphone capture. Echo cancellation / noise suppression / auto gain are the browser's own (WebRTC)
 * processing: they remove the assistant's own voice from the speakers and the shop's background noise.
 */
export class Microphone {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private starting: Promise<void> | null = null;
  private generation = 0; // bumped by stop(): a start still in progress then releases what it opened

  constructor(private readonly onFrame: (frame: Frame) => void) {}

  get running() {
    return this.ctx !== null;
  }

  /** Idempotent: concurrent calls share one start (two captures would interleave their frames). */
  start(): Promise<void> {
    if (this.ctx) return Promise.resolve();
    if (!this.starting) {
      const pending: Promise<void> = this.open().finally(() => {
        if (this.starting === pending) this.starting = null;
      });
      this.starting = pending;
    }
    return this.starting;
  }

  private async open() {
    const generation = this.generation;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    try {
      await ctx.audioWorklet.addModule(workletUrl);
      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'repdepot-pcm', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1 });
      node.port.onmessage = (e: MessageEvent<Frame>) => this.onFrame(e.data);
      source.connect(node);
      if (generation !== this.generation) throw new DOMException('stopped while starting', 'AbortError');
      if (ctx.state === 'suspended') {
        // Started without a click (wake listening restored after a reload): the first click resumes it.
        void ctx.resume();
        const resume = () => void ctx.resume();
        document.addEventListener('pointerdown', resume, { once: true });
        document.addEventListener('keydown', resume, { once: true });
      }
      this.ctx = ctx;
      this.stream = stream;
      this.node = node;
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      throw err;
    }
  }

  stop() {
    this.generation += 1;
    this.starting = null;
    this.node?.port.close();
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.node = null;
    this.stream = null;
    this.ctx = null;
  }
}

export type EndpointMode = 'wake' | 'command';

interface EndpointerEvents {
  onStart: () => void;
  onFrame: (pcm: ArrayBuffer) => void;
  onEnd: () => void;
  onCancel: () => void;
  onLevel: (level: number) => void;
}

const FRAME_MS = 20;
const PRE_ROLL = 15; // 300 ms kept before the speech onset (first syllable)
const ONSET_FRAMES = 3; // 60 ms of voice to start
const LIMITS: Record<EndpointMode, { hangMs: number; minMs: number; maxMs: number }> = {
  // the wake word is short: long chatter in the shop is dropped right here, never sent
  wake: { hangMs: 450, minMs: 350, maxMs: 4000 },
  // a pause of 0.8 s ends a command (long enough for the pauses inside a dictated phone number)
  command: { hangMs: 800, minMs: 300, maxMs: 18000 },
};

/**
 * Voice activity detection on loudness with an adaptive noise floor: frames are streamed to the server as
 * soon as speech starts (the upload happens while the admin talks), and the utterance ends after a pause.
 * The server runs Silero VAD + Whisper on what it receives, so this only has to be cheap and generous.
 */
export class Endpointer {
  mode: EndpointMode = 'wake';
  private paused = false;
  private noise = 0.004;
  private loud = 0;
  private silentMs = 0;
  private speechMs = 0;
  private inSpeech = false;
  private ring: ArrayBuffer[] = [];

  constructor(private readonly on: EndpointerEvents) {}

  /** While the assistant talks (or works), the microphone is ignored. */
  setPaused(paused: boolean) {
    if (paused && this.inSpeech) this.abort();
    this.paused = paused;
    this.ring = [];
    this.loud = 0;
  }

  setMode(mode: EndpointMode) {
    if (this.inSpeech) this.abort();
    this.mode = mode;
  }

  push({ pcm, rms }: Frame) {
    this.on.onLevel(Math.min(1, rms * 12));
    if (this.paused) return;
    const threshold = Math.max(0.012, this.noise * 3.2);
    const voiced = rms > threshold;
    if (!this.inSpeech) {
      // the noise floor follows quiet frames only (a long sentence must not raise it)
      if (!voiced) this.noise = this.noise * 0.95 + rms * 0.05;
      this.ring.push(pcm);
      if (this.ring.length > PRE_ROLL) this.ring.shift();
      this.loud = voiced ? this.loud + 1 : 0;
      if (this.loud >= ONSET_FRAMES) {
        this.inSpeech = true;
        this.silentMs = 0;
        this.speechMs = this.ring.length * FRAME_MS;
        this.on.onStart();
        this.ring.forEach((f) => this.on.onFrame(f));
        this.ring = [];
      }
      return;
    }
    this.on.onFrame(pcm);
    this.speechMs += FRAME_MS;
    this.silentMs = voiced ? 0 : this.silentMs + FRAME_MS;
    const limits = LIMITS[this.mode];
    if (this.speechMs > limits.maxMs) {
      if (this.mode === 'wake') this.abort();
      else this.finish();
    } else if (this.silentMs >= limits.hangMs) {
      if (this.speechMs - this.silentMs < limits.minMs) this.abort();
      else this.finish();
    }
  }

  private finish() {
    this.inSpeech = false;
    this.loud = 0;
    this.on.onEnd();
  }

  private abort() {
    this.inSpeech = false;
    this.loud = 0;
    this.on.onCancel();
  }
}
