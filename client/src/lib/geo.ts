import { getApiBaseUrl } from './apiBase';

/** A place from the server's geocoder (Tunisia only). */
export interface GeoPlace {
  label: string;
  hint: string;
  lat: number;
  lng: number;
}

const TIMEOUT_MS = 12_000;

/**
 * GET on the API's /geo endpoints. The server talks to OpenStreetMap geocoders (timeouts, fallback,
 * cache), so the browser never hangs on a third party. Aborts after TIMEOUT_MS or when `signal` aborts.
 */
async function geoGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(new DOMException('Timeout', 'TimeoutError')), TIMEOUT_MS);
  const relay = () => ctrl.abort(signal?.reason);
  signal?.addEventListener('abort', relay, { once: true });
  try {
    const token = localStorage.getItem('token');
    const res = await fetch(`${getApiBaseUrl()}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new Error(body?.message || 'Recherche de lieux indisponible.');
    }
    return (await res.json()) as T;
  } catch (e) {
    if ((e as Error).name === 'TimeoutError' || ctrl.signal.reason?.name === 'TimeoutError') {
      throw new Error('La recherche a pris trop de temps. Réessayez ou touchez la carte.');
    }
    throw e;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', relay);
  }
}

export function geoSearch(q: string, near?: [number, number] | null, signal?: AbortSignal) {
  const qs = new URLSearchParams({ q });
  if (near) {
    qs.set('lat', String(near[0]));
    qs.set('lng', String(near[1]));
  }
  return geoGet<GeoPlace[]>(`/geo/search?${qs}`, signal);
}

export function geoReverse(lat: number, lng: number, signal?: AbortSignal) {
  return geoGet<GeoPlace | null>(`/geo/reverse?lat=${lat}&lng=${lng}`, signal);
}

/** True for a request cancelled on purpose (new keystroke, unmount). */
export const isAbort = (e: unknown) => (e as Error)?.name === 'AbortError';
