import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";

/** One place, as shown in the admin's location picker. */
export interface GeoPlace {
  label: string;
  hint: string;
  lat: number;
  lng: number;
}

const TUNIS = { lat: 36.8065, lng: 10.1815 };
const USER_AGENT = "BebeDepot-backoffice/1.0 (+https://bebedepot.tn)";
const PHOTON = "https://photon.komoot.io";
const NOMINATIM = "https://nominatim.openstreetmap.org";
const PHOTON_TIMEOUT_MS = 2_500;
const NOMINATIM_TIMEOUT_MS = 6_000;
/** A provider that failed is skipped for this long (no 3–6 s wait on every keystroke). */
const COOLDOWN_MS = 5 * 60_000;
const CACHE_TTL_MS = 24 * 60 * 60_000;
const CACHE_MAX = 500;

type Provider = "photon" | "nominatim";

/**
 * Place search for the admin maps, done server-side:
 * - the browser never waits on a third-party geocoder: every call has a hard timeout;
 * - Photon (OpenStreetMap, typeahead-friendly) first, Nominatim as fallback; a failing provider is
 *   skipped for a few minutes (circuit breaker);
 * - Nominatim's usage policy is respected: identifying User-Agent, at most 1 request / second, results cached;
 * - Tunisia only, biased around the given point (default Tunis).
 */
@Injectable()
export class GeoService {
  private readonly logger = new Logger(GeoService.name);
  private readonly cache = new Map<string, { at: number; value: unknown }>();
  private readonly downUntil: Record<Provider, number> = { photon: 0, nominatim: 0 };
  private nominatimQueue: Promise<unknown> = Promise.resolve();
  private nominatimLast = 0;

  async search(q: string, near?: { lat?: number; lng?: number }): Promise<GeoPlace[]> {
    const query = q.trim().replace(/\s+/g, " ");
    if (query.length < 2) return [];
    const at = { lat: near?.lat ?? TUNIS.lat, lng: near?.lng ?? TUNIS.lng };
    const key = `s|${query.toLowerCase()}|${at.lat.toFixed(1)},${at.lng.toFixed(1)}`;
    return this.cached(key, () =>
      this.firstWorking([
        ["photon", () => this.photonSearch(query, at)],
        ["nominatim", () => this.nominatimSearch(query, at)],
      ]),
    );
  }

  async reverse(lat: number, lng: number): Promise<GeoPlace | null> {
    const key = `r|${lat.toFixed(5)},${lng.toFixed(5)}`;
    return this.cached(key, () =>
      this.firstWorking([
        ["photon", () => this.photonReverse(lat, lng)],
        ["nominatim", () => this.nominatimReverse(lat, lng)],
      ]),
    );
  }

  /* ───────────── providers ───────────── */

  private async photonSearch(q: string, at: { lat: number; lng: number }): Promise<GeoPlace[]> {
    const url = `${PHOTON}/api/?q=${encodeURIComponent(q)}&limit=8&lang=fr&lat=${at.lat}&lon=${at.lng}`;
    const data = await this.getJson<{ features: PhotonFeature[] }>(url, PHOTON_TIMEOUT_MS);
    return dedupe(data.features.filter((f) => f.properties.countrycode === "TN").map(fromPhoton)).slice(0, 6);
  }

  private async photonReverse(lat: number, lng: number): Promise<GeoPlace | null> {
    const data = await this.getJson<{ features: PhotonFeature[] }>(`${PHOTON}/reverse?lat=${lat}&lon=${lng}&lang=fr`, PHOTON_TIMEOUT_MS);
    const f = data.features[0];
    return f ? { ...fromPhoton(f), lat, lng } : null;
  }

  private async nominatimSearch(q: string, at: { lat: number; lng: number }): Promise<GeoPlace[]> {
    // viewbox = ~1° around the point: preferred, not a hard limit (bounded=0).
    const box = [at.lng - 1, at.lat + 1, at.lng + 1, at.lat - 1].join(",");
    const url = `${NOMINATIM}/search?format=jsonv2&addressdetails=1&accept-language=fr&countrycodes=tn&limit=6&viewbox=${box}&q=${encodeURIComponent(q)}`;
    const data = await this.nominatim<NominatimPlace[]>(url);
    return dedupe(data.map(fromNominatim));
  }

  private async nominatimReverse(lat: number, lng: number): Promise<GeoPlace | null> {
    const data = await this.nominatim<NominatimPlace & { error?: string }>(
      `${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&accept-language=fr&zoom=18&lat=${lat}&lon=${lng}`,
    );
    return data && !data.error ? { ...fromNominatim(data), lat, lng } : null;
  }

  /* ───────────── plumbing ───────────── */

  /** Nominatim: one request at a time, ≥ 1 s apart (usage policy). */
  private nominatim<T>(url: string): Promise<T> {
    const run = async () => {
      const wait = this.nominatimLast + 1_000 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.nominatimLast = Date.now();
      return this.getJson<T>(url, NOMINATIM_TIMEOUT_MS);
    };
    const next = this.nominatimQueue.then(run, run);
    this.nominatimQueue = next.catch(() => undefined);
    return next;
  }

  private async getJson<T>(url: string, timeoutMs: number): Promise<T> {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  }

  private async firstWorking<T>(providers: Array<[Provider, () => Promise<T>]>): Promise<T> {
    const now = Date.now();
    const usable = providers.filter(([name]) => this.downUntil[name] <= now);
    // All in cooldown: try them anyway rather than failing without a request.
    for (const [name, run] of usable.length ? usable : providers) {
      try {
        const result = await run();
        this.downUntil[name] = 0;
        // An empty list from the first provider still lets the next one try.
        if (Array.isArray(result) && !result.length && name !== providers[providers.length - 1][0]) continue;
        return result;
      } catch (e) {
        this.downUntil[name] = Date.now() + COOLDOWN_MS;
        this.logger.warn(`${name} unavailable: ${(e as Error).message}`);
      }
    }
    throw new ServiceUnavailableException("La recherche de lieux est momentanément indisponible. Touchez la carte pour placer le repère.");
  }

  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as T;
    const value = await load();
    if (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value as string);
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }
}

/* ───────────── formatting ───────────── */

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; street?: string; housenumber?: string; district?: string; city?: string; county?: string; state?: string; countrycode?: string };
}

interface NominatimPlace {
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  address?: Record<string, string>;
}

const cleanState = (s?: string) => s?.replace(/^(Gouvernorat|Délégation) (de |d'|du )?/i, "");
const uniq = (list: Array<string | undefined>) => list.filter((v, i, a): v is string => !!v && a.indexOf(v) === i);

function build(main: string | undefined, street: string, district?: string, city?: string, state?: string) {
  const parts = uniq([cleanState(main), street && street !== main ? street : undefined, district, city, cleanState(state)]);
  return { label: parts.join(", "), hint: uniq([city, cleanState(state)]).join(" · ") };
}

function fromPhoton(f: PhotonFeature): GeoPlace {
  const p = f.properties;
  const street = [p.housenumber, p.street].filter(Boolean).join(" ");
  const main = p.name && p.name !== p.street ? p.name : street || p.name;
  return { ...build(main, street, p.district, p.city ?? p.county, p.state), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
}

function fromNominatim(n: NominatimPlace): GeoPlace {
  const a = n.address ?? {};
  const street = [a.house_number, a.road].filter(Boolean).join(" ");
  const city = a.city ?? a.town ?? a.village ?? a.municipality;
  const district = a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district;
  const main = n.name && n.name !== a.road ? n.name : street || n.name;
  const built = build(main, street, district, city, a.state);
  return { label: built.label || (n.display_name ?? "").replace(/, Tunisie$/, ""), hint: built.hint, lat: Number(n.lat), lng: Number(n.lon) };
}

function dedupe(list: GeoPlace[]) {
  const seen = new Set<string>();
  return list.filter((p) => p.label && Number.isFinite(p.lat) && Number.isFinite(p.lng) && !seen.has(p.label) && !!seen.add(p.label));
}
