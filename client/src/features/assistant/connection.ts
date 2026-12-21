/** WebSocket link to the repDepot assistant service (Python). Protocol: assistant/repdepot_assistant/protocol.py */

export type AssistantState = 'idle' | 'asking' | 'choosing' | 'confirming' | 'done' | 'error';
export type Lang = 'ar' | 'fr' | 'en';

export interface CardField {
  name: string;
  label: string;
  value: string | null;
  required: boolean;
  readonly?: boolean;
}

export interface Card {
  intent: string;
  title: string;
  fields: CardField[];
  asking: string | null;
  confirming: boolean;
}

export interface Reply {
  text: string;
  lang: Lang;
  state: AssistantState;
  card: Card | null;
  options: { id: string; label: string }[] | null;
  navigate: string | null;
  refresh: string[];
  expect: string | null;
}

export type ServerMessage =
  | { type: 'ready'; user: { id: string; email: string }; speech: boolean }
  | { type: 'wake' }
  | { type: 'wake.miss' }
  | { type: 'transcript'; text: string }
  | { type: 'busy'; stage: 'transcribing' | 'thinking' }
  | ({ type: 'reply' } & Reply)
  | { type: 'error'; code: string; message: string }
  | { type: 'pong' };

export type ClientMessage =
  | { type: 'auth'; token: string }
  | { type: 'utterance.start'; mode: 'wake' | 'command' }
  | { type: 'utterance.end' }
  | { type: 'utterance.cancel' }
  | { type: 'text'; text: string }
  | { type: 'choice'; value: string }
  | { type: 'field'; name: string; value: string }
  | { type: 'reset' }
  | { type: 'ping' };

export type LinkStatus = 'offline' | 'connecting' | 'online' | 'refused';

/** `VITE_ASSISTANT_WS_URL`, else dev: the local service; production: same host, behind nginx at /assistant/ws. */
export function assistantUrl(): string {
  const configured = import.meta.env.VITE_ASSISTANT_WS_URL as string | undefined;
  if (configured) return configured;
  if (import.meta.env.DEV) return 'ws://localhost:8765/ws';
  return `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/assistant/ws`;
}

const PING_MS = 25_000;
const CLOSE_UNAUTHORIZED = 4003;

/**
 * One socket, opened while the assistant is in use. Reconnects with exponential backoff + jitter (no
 * reconnect storm after a server restart), heartbeats every 25 s, re-authenticates when the token changes.
 * Audio frames are dropped rather than queued while the socket is not open (stale audio is useless).
 */
export class AssistantLink {
  private ws: WebSocket | null = null;
  private wanted = false;
  private attempt = 0;
  private retryTimer: number | undefined;
  private pingTimer: number | undefined;
  private ready = false;

  constructor(
    private readonly token: () => string | null,
    private readonly onMessage: (msg: ServerMessage) => void,
    private readonly onStatus: (status: LinkStatus) => void,
  ) {}

  get isReady() {
    return this.ready && this.ws?.readyState === WebSocket.OPEN;
  }

  open() {
    this.wanted = true;
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    this.connect();
  }

  close() {
    this.wanted = false;
    window.clearTimeout(this.retryTimer);
    window.clearInterval(this.pingTimer);
    this.ws?.close(1000);
    this.ws = null;
    this.ready = false;
    this.onStatus('offline');
  }

  /** The JWT was refreshed (or the user changed): the server checks it again. */
  reauth() {
    const token = this.token();
    if (token && this.ws?.readyState === WebSocket.OPEN) this.raw({ type: 'auth', token });
  }

  send(msg: ClientMessage): boolean {
    if (!this.isReady) return false;
    this.raw(msg);
    return true;
  }

  sendAudio(pcm: ArrayBuffer) {
    if (this.isReady && this.ws!.bufferedAmount < 256 * 1024) this.ws!.send(pcm);
  }

  private raw(msg: ClientMessage) {
    this.ws?.send(JSON.stringify(msg));
  }

  private connect() {
    const token = this.token();
    if (!token) {
      this.onStatus('refused');
      return;
    }
    this.onStatus('connecting');
    const ws = new WebSocket(assistantUrl());
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      this.raw({ type: 'auth', token });
      window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.raw({ type: 'ping' }), PING_MS);
    };
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data) as ServerMessage;
      } catch {
        return;
      }
      if (msg.type === 'ready') {
        this.ready = true;
        this.attempt = 0;
        this.onStatus('online');
      }
      this.onMessage(msg);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      window.clearInterval(this.pingTimer);
      this.ready = false;
      this.ws = null;
      if (e.code === CLOSE_UNAUTHORIZED) {
        this.onStatus('refused');
        this.wanted = false;
        return;
      }
      this.onStatus(this.wanted ? 'connecting' : 'offline');
      if (!this.wanted) return;
      const delay = Math.min(30_000, 1_000 * 2 ** this.attempt) * (0.5 + Math.random() * 0.5);
      this.attempt += 1;
      this.retryTimer = window.setTimeout(() => this.wanted && this.connect(), delay);
    };
  }
}
