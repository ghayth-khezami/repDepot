import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import type { Marker as LeafletMarker } from 'leaflet';
import { AlertTriangle, Check, Loader2, LocateFixed, MapPin, RotateCw, Search, X } from 'lucide-react';
import { personIcon } from './mapPins';
import type { Gender } from './PersonIllustration';
import { cn } from '../lib/cn';
import { geoReverse, geoSearch, isAbort, type GeoPlace } from '../lib/geo';

/**
 * Déposant location: search a place (suggestions while typing) or tap / drag the pin on the map.
 * The pin (with the déposant's Femme/Homme illustration) is the exact position used on the dashboard
 * map; the text is the address printed on the contract.
 * Places come from the API's /geo endpoints (OpenStreetMap via the server: timeouts, fallback, cache),
 * Tunisia only, biased around the current pin (or Tunis).
 */

export interface LocationValue {
  address: string;
  lat?: number | null;
  lng?: number | null;
}

const TUNIS: [number, number] = [36.8065, 10.1815];
const DEBOUNCE_MS = 450;

interface Place {
  label: string;
  hint: string;
  pos: [number, number];
}

const toPlace = (p: GeoPlace): Place => ({ label: p.label, hint: p.hint, pos: [p.lat, p.lng] });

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
  const [searchError, setSearchError] = useState<string | null>(null);
  /** The last finished search returned nothing. */
  const [noResult, setNoResult] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [fly, setFly] = useState<{ pos: [number, number]; n: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [retry, setRetry] = useState(0);
  const flyN = useRef(0);
  const reverseCtrl = useRef<AbortController | null>(null);
  const searchNow = useRef<(() => void) | null>(null);
  const icon = useMemo(() => personIcon(gender ?? null, name || undefined, null), [gender, name]);
  const listId = useId();

  // Suggestions while typing: debounced, the previous request is cancelled, and the spinner always stops
  // (success, empty, error or timeout). The pin moves to the best match.
  useEffect(() => {
    const q = query.trim();
    setSearchError(null);
    setNoResult(false);
    if (q.length < 3) {
      setPlaces([]);
      setOpen(false);
      setSearching(false);
      searchNow.current = null;
      return;
    }
    const ctrl = new AbortController();
    let done = false;
    const run = async () => {
      if (done) return;
      done = true;
      window.clearTimeout(t);
      setSearching(true);
      try {
        const found = (await geoSearch(q, pos ?? TUNIS, ctrl.signal)).map(toPlace);
        if (ctrl.signal.aborted) return;
        setPlaces(found);
        setActive(0);
        setOpen(found.length > 0);
        setNoResult(found.length === 0);
        if (found[0]) applyPlace(found[0]);
      } catch (e) {
        if (!isAbort(e) && !ctrl.signal.aborted) setSearchError((e as Error).message || 'Recherche indisponible.');
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    };
    const t = window.setTimeout(() => void run(), DEBOUNCE_MS);
    searchNow.current = () => void run();
    return () => {
      window.clearTimeout(t);
      ctrl.abort();
      setSearching(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, retry]);

  useEffect(() => () => reverseCtrl.current?.abort(), []);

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

  const clearSearch = () => {
    setQuery('');
    setPlaces([]);
    setOpen(false);
  };

  /** Pin placed / dragged: position saved at once, the address is the place under the pin. */
  const placePin = async (p: [number, number]) => {
    onChange({ address: value.address, lat: p[0], lng: p[1] });
    reverseCtrl.current?.abort(); // only the latest pin position names the address
    const ctrl = new AbortController();
    reverseCtrl.current = ctrl;
    setResolving(true);
    let label: string | null = null;
    try {
      label = (await geoReverse(p[0], p[1], ctrl.signal))?.label ?? null;
    } catch (e) {
      if (isAbort(e) || ctrl.signal.aborted) return;
    } finally {
      if (reverseCtrl.current === ctrl) setResolving(false);
    }
    if (ctrl.signal.aborted) return;
    onChange({ address: label ?? `${p[0].toFixed(5)}, ${p[1].toFixed(5)}`, lat: p[0], lng: p[1] });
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
      () => {
        setLocating(false);
        setSearchError("Position actuelle indisponible (autorisez la localisation) — cherchez un lieu ou touchez la carte.");
      },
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
              onChange={(e) => {
                const text = e.target.value;
                setQuery(text);
                // What is typed is the address right away: if the search is slow or offline, the form can
                // still go on and the server finds the position from this text after the save.
                if (text.trim().length >= 3) {
                  reverseCtrl.current?.abort();
                  setResolving(false);
                  onChange({ address: text.trim(), lat: null, lng: null });
                }
              }}
              onFocus={() => places.length && setOpen(true)}
              onBlur={() => window.setTimeout(() => setOpen(false), 150)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && places.length) {
                  e.preventDefault();
                  setOpen(true);
                  setActive((i) => (i + 1) % places.length);
                } else if (e.key === 'ArrowUp' && places.length) {
                  e.preventDefault();
                  setActive((i) => (i - 1 + places.length) % places.length);
                } else if (e.key === 'Enter') {
                  e.preventDefault(); // never submits the surrounding form
                  if (places[active]) choosePlace(places[active]);
                  else searchNow.current?.();
                } else if (e.key === 'Escape') setOpen(false);
              }}
              placeholder="Chercher un lieu (ex. Menzah 6, La Marsa…)"
              aria-label="Chercher un lieu sur la carte"
              role="combobox"
              aria-expanded={open && places.length > 0}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={open && places[active] ? `${listId}-${active}` : undefined}
              enterKeyHint="search"
              autoComplete="off"
              data-dictation="off"
              className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-bd-ink outline-none placeholder:text-bd-muted/70"
            />
            {query ? (
              <button type="button" onClick={clearSearch} aria-label="Effacer" className="bd-focus rounded-full p-1 text-bd-muted">
                <X size={15} aria-hidden />
              </button>
            ) : null}
          </div>
          {searchError ? (
            <p role="alert" className="mt-1 flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-bd-danger shadow-card dark:bg-rose-500/15">
              <AlertTriangle size={14} className="shrink-0" aria-hidden /> <span className="min-w-0 flex-1">{searchError}</span>
              <button type="button" onClick={() => setRetry((n) => n + 1)} className="bd-focus inline-flex items-center gap-1 rounded-lg bg-white/70 px-2 py-1 font-extrabold dark:bg-white/10">
                <RotateCw size={12} aria-hidden /> Réessayer
              </button>
            </p>
          ) : noResult && !searching ? (
            <p className="mt-1 rounded-xl bg-bd-surface/95 px-3 py-2 text-xs font-bold text-bd-muted shadow-card">
              Aucun lieu trouvé pour « {query.trim()} ». Essayez un quartier ou une ville, ou touchez la carte.
            </p>
          ) : null}
          {open && places.length ? (
            <ul id={listId} className="bd-anim-pop mt-1 max-h-56 overflow-y-auto rounded-xl bg-bd-surface py-1 shadow-xl ring-1 ring-bd-line/10" role="listbox">
              {places.map((p, i) => (
                <li key={p.label} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault() /* keep focus: no blur-close before the click */}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choosePlace(p)}
                    className={cn('flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-bd-lilac/50', i === active && 'bg-bd-lilac/50')}
                  >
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
            ) : value.address ? (
              'Adresse saisie · position trouvée automatiquement (ou touchez la carte)'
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

      {/* The address printed on the contract: the chosen place, or what was typed in the search. */}
      <div className={cn('flex min-h-[48px] items-center gap-2 rounded-2xl border px-3 py-2', error ? 'border-bd-danger bg-rose-50 dark:bg-rose-500/10' : value.address ? 'border-bd-violet/30 bg-bd-lilac/40' : 'border-dashed border-bd-line/30 bg-bd-surface')}>
        {resolving ? (
          <Loader2 size={18} className="shrink-0 animate-spin text-bd-violet" aria-hidden />
        ) : (
          <MapPin size={18} className={cn('shrink-0', value.address ? 'text-bd-violet' : 'text-bd-muted')} aria-hidden />
        )}
        <span className={cn('min-w-0 flex-1 text-sm font-bold', value.address ? 'text-bd-ink' : 'text-bd-muted')}>
          {value.address || 'Aucune adresse : cherchez un lieu ou touchez la carte'}
          {value.address && !hasPos ? (
            <span className="mt-0.5 block text-[11px] font-semibold text-bd-muted">
              {searching ? 'Recherche du lieu… vous pouvez continuer, ' : ''}la position sera trouvée d'après cette adresse à l'enregistrement.
            </span>
          ) : null}
        </span>
      </div>
      {error ? <p className="text-xs font-bold text-bd-danger">{error}</p> : null}
    </div>
  );
}
