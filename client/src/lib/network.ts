import { lazy, type ComponentType } from 'react';

/**
 * Connection status shared by the whole app: browser online/offline + the result of API calls.
 * A network failure (no answer, timeout) shows the « connexion » banner; the next success hides it.
 */
export type NetState = 'ok' | 'offline' | 'unstable';
const EVENT = 'bd-net-state';
let state: NetState = typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'ok';

export function getNetState() {
  return state;
}

export function setNetState(next: NetState) {
  if (next === state) return;
  state = next;
  window.dispatchEvent(new CustomEvent<NetState>(EVENT, { detail: next }));
}

export function onNetState(cb: (s: NetState) => void) {
  const h = (e: Event) => cb((e as CustomEvent<NetState>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => setNetState('offline'));
  window.addEventListener('online', () => setNetState('ok'));
}

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const waitOnline = () =>
  navigator.onLine ? Promise.resolve() : new Promise<void>((r) => window.addEventListener('online', () => r(), { once: true }));

/** A page's code failed to download (bad network / new version deployed). */
export function isChunkError(e: unknown) {
  const m = String((e as Error)?.message ?? e);
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk|ChunkLoadError|Unable to preload CSS/i.test(m);
}

/**
 * React.lazy that survives a bad connection: retries the download (waiting for the network to come
 * back if needed) instead of crashing the screen to white.
 */
export function lazyRetry<T extends ComponentType<any>>(factory: () => Promise<{ default: T }>) {
  return lazy(async () => {
    let last: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const mod = await factory();
        if (state !== 'ok' && navigator.onLine) setNetState('ok');
        return mod;
      } catch (e) {
        last = e;
        setNetState(navigator.onLine ? 'unstable' : 'offline');
        await waitOnline();
        await sleep(800 * 2 ** attempt);
      }
    }
    throw last;
  });
}
