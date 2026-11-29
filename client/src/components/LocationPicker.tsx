import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { Marker as LeafletMarker } from 'leaflet';
import { Check, Loader2, LocateFixed, MapPin, Search, X } from 'lucide-react';
import { personIcon } from './mapPins';
import type { Gender } from './PersonIllustration';
import { cn } from '../lib/cn';

/**
 * Déposant location: search a place (suggestions while typing) or tap / drag the pin on the map.
 * The pin (with the déposant's Femme/Homme illustration) is the exact position used on the dashboard
 * map; the text is the address printed on the contract.
 * Places come from Photon (OpenStreetMap, free, no key), biased around Tunis, Tunisia only.
 */

export interface LocationValue {
  address: string;
  lat?: number | null;
  lng?: number | null;
}

const TUNIS: [number, number] = [36.8065, 10.1815];
const PHOTON = 'https://photon.komoot.io';

interface Place {
  label: string;
  hint: string;
  pos: [number, number];
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: { name?: string; street?: string; housenumber?: string; district?: string; city?: string; county?: string; state?: string; countrycode?: string };
}

function toPlace(f: PhotonFeature): Place {
  const p = f.properties;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const main = p.name && p.name !== p.street ? p.name : street || p.name || '';
  const parts = [main, street && street !== main ? street : null, p.district, p.city, p.state?.replace(/^Gouvernorat /, '')].filter(
    (v, i, a): v is string => !!v && a.indexOf(v) === i,
  );
  return { label: parts.join(', '), hint: [p.city, p.state].filter(Boolean).join(' · '), pos: [f.geometry.coordinates[1], f.geometry.coordinates[0]] };
}

async function searchPlaces(q: string, near: [number, number], signal: AbortSignal): Promise<Place[]> {
  const url = `${PHOTON}/api/?q=${encodeURIComponent(q)}&limit=6&lang=fr&lat=${near[0]}&lon=${near[1]}`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as { features: PhotonFeature[] };
  const seen = new Set<string>();
  return data.features
    .filter((f) => f.properties.countrycode === 'TN')
    .map(toPlace)
    .filter((p) => p.label && !seen.has(p.label) && seen.add(p.label));
}

async function reverse(pos: [number, number]): Promise<string | null> {
  try {
    const res = await fetch(`${PHOTON}/reverse?lat=${pos[0]}&lon=${pos[1]}&lang=fr`);
    if (!res.ok) return null;
    const f = ((await res.json()) as { features: PhotonFeature[] }).features[0];
    return f ? toPlace(f).label : null;
  } catch {
    return null;
  }
}

function FlyTo({ target }: { target: { pos: [number, number]; n: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target.pos, Math.max(map.getZoom(), 16), { duration: 0.8 });
  }, [map, target]);
  return null;
}

function ClickToPlace({ onPick }: { onPick: (pos: [number, number]) => void }) {
  useMapEvents({ click: (e) => onPick([e.latlng.lat, e.latlng.lng]) });
  return null;
}

export default function LocationPicker({
  value,
  onChange,
  gender,
  name,
  error,
  required,
}: {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  gender?: Gender;
  name?: string;
  error?: string;
  required?: boolean;
}) {
  const hasPos = value.lat != null && value.lng != null;
  const pos: [number, number] | null = hasPos ? [value.lat!, value.lng!] : null;
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [fly, setFly] = useState<{ pos: [number, number]; n: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const flyN = useRef(0);
  const icon = useMemo(() => personIcon(gender ?? null, name || undefined, null), [gender, name]);

  // Suggestions while typing (debounced, previous request cancelled)
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setPlaces([]);
      return;
    }
    const ctrl = new AbortController();
    const t = window.setTimeout(async () => {
      setSearching(true);
      try {
        const found = await searchPlaces(q, pos ?? TUNIS, ctrl.signal);
        setPlaces(found);
        setOpen(found.length > 1);
        if (found[0]) applyPlace(found[0]);
      } catch {
        /* aborted / offline */
      } finally {
        setSearching(false);
      }
    }, 400);
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const flyTo = (p: [number, number]) => setFly({ pos: p, n: ++flyN.current });

  /** A found place becomes the address + the pin. */
  const applyPlace = (p: Place) => {
    onChange({ address: p.label, lat: p.pos[0], lng: p.pos[1] });
    flyTo(p.pos);
  };

  const choosePlace = (p: Place) => {
    applyPlace(p);
    setQuery('');
    setPlaces([]);
    setOpen(false);
  };

  /** Pin placed / dragged: position saved at once, the address is the place under the pin. */
  const placePin = async (p: [number, number]) => {
    onChange({ address: value.address, lat: p[0], lng: p[1] });
    const label = (await reverse(p)) ?? `${p[0].toFixed(5)}, ${p[1].toFixed(5)}`;
    onChange({ address: label, lat: p[0], lng: p[1] });
  };

  const locateMe = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (g) => {
        setLocating(false);
        const p: [number, number] = [g.coords.latitude, g.coords.longitude];
        flyTo(p);
        void placePin(p);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <div className="space-y-2">
      <p className="block text-sm font-extrabold text-bd-ink">
        Adresse{required ? <span className="text-bd-pink-strong"> *</span> : null}
        <span className="ml-1 text-xs font-bold text-bd-muted">· cherchez un lieu ou touchez la carte</span>
      </p>

      {/* Map + place search */}
      <div className="relative overflow-hidden rounded-2xl border border-bd-line/15">
        <div className="absolute inset-x-2 top-2 z-[450]">
          <div className="flex min-h-[44px] items-center gap-2 rounded-xl bg-bd-surface/95 px-3 shadow-card backdrop-blur">
            {searching ? <Loader2 size={16} className="shrink-0 animate-spin text-bd-violet" aria-hidden /> : <Search size={16} className="shrink-0 text-bd-violet" aria-hidden />}
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => places.length && setOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (places[0]) choosePlace(places[0]);
                }
                if (e.key === 'Escape') setOpen(false);
              }}
              placeholder="Chercher un lieu (ex. Menzah 6, La Marsa…)"
              aria-label="Chercher un lieu sur la carte"
              className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-bd-ink outline-none placeholder:text-bd-muted/70"
            />
            {query ? (
              <button type="button" onClick={() => (setQuery(''), setPlaces([]))} aria-label="Effacer" className="bd-focus rounded-full p-1 text-bd-muted">
                <X size={15} aria-hidden />
              </button>
            ) : null}
          </div>
          {open && places.length ? (
            <ul className="bd-anim-pop mt-1 max-h-56 overflow-y-auto rounded-xl bg-bd-surface py-1 shadow-xl ring-1 ring-bd-line/10" role="listbox">
              {places.map((p) => (
                <li key={p.label}>
                  <button type="button" onClick={() => choosePlace(p)} className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-bd-lilac/50">
                    <MapPin size={15} className="mt-0.5 shrink-0 text-bd-pink-strong" aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-bd-ink">{p.label}</span>
                      {p.hint ? <span className="block truncate text-[11px] font-semibold text-bd-muted">{p.hint}</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="h-72 sm:h-80">
          <MapContainer center={pos ?? TUNIS} zoom={pos ? 16 : 11} style={{ height: '100%', width: '100%' }} className="z-0" scrollWheelZoom>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
            <FlyTo target={fly} />
            <ClickToPlace onPick={(p) => void placePin(p)} />
            {pos ? (
              <Marker
                position={pos}
                icon={icon}
                draggable
                eventHandlers={{
                  dragend: (e) => {
                    const ll = (e.target as LeafletMarker).getLatLng();
                    void placePin([ll.lat, ll.lng]);
                  },
                }}
              />
            ) : null}
          </MapContainer>
        </div>

        <div className="absolute inset-x-2 bottom-2 z-[450] flex items-end justify-between gap-2">
          <span className={cn('rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold shadow-card', hasPos ? 'bg-emerald-500 text-white' : 'bg-bd-surface/95 text-bd-ink')}>
            {hasPos ? (
              <span className="inline-flex items-center gap-1">
                <Check size={13} aria-hidden /> Position enregistrée · glissez pour ajuster
              </span>
            ) : (
              'Touchez la carte pour placer le déposant'
            )}
          </span>
          <button
            type="button"
            onClick={locateMe}
            title="Ma position actuelle"
            aria-label="Utiliser ma position actuelle"
            className="bd-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-bd-surface/95 text-bd-violet shadow-card active:scale-95"
          >
            {locating ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <LocateFixed size={18} aria-hidden />}
          </button>
        </div>
      </div>

      {/* The address printed on the contract: always the chosen place (no free typing). */}
      <div className={cn('flex min-h-[48px] items-center gap-2 rounded-2xl border px-3 py-2', error ? 'border-bd-danger bg-rose-50 dark:bg-rose-500/10' : value.address ? 'border-bd-violet/30 bg-bd-lilac/40' : 'border-dashed border-bd-line/30 bg-bd-surface')}>
        <MapPin size={18} className={cn('shrink-0', value.address ? 'text-bd-violet' : 'text-bd-muted')} aria-hidden />
        <span className={cn('min-w-0 flex-1 text-sm font-bold', value.address ? 'text-bd-ink' : 'text-bd-muted')}>
          {value.address || 'Aucune adresse : cherchez un lieu ou touchez la carte'}
        </span>
      </div>
      {error ? <p className="text-xs font-bold text-bd-danger">{error}</p> : null}
    </div>
  );
}
