import { useState, useEffect, useRef } from 'react';
import { geoReverse, geoSearch, isAbort } from '../lib/geo';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import { Loader2, Search as SearchIcon } from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { orderIcon } from './mapPins';

// Fix for default marker icon
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

interface AddressMapSelectorProps {
  value: string;
  onChange: (address: string, lat?: number, lng?: number) => void;
  onPositionConfirm?: (lat: number, lng: number) => void;
  /** Illustrated marker (order bag) instead of the default blue pin. */
  marker?: 'order' | 'default';
}

const MapClickHandler = ({
  onMapClick,
}: {
  onMapClick: (lat: number, lng: number) => void;
}) => {
  useMapEvents({
    click: (e) => {
      onMapClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
};

const DraggableMarker = ({
  position,
  onPositionChange,
  icon,
}: {
  position: [number, number];
  onPositionChange: (lat: number, lng: number) => void;
  icon?: L.DivIcon;
}) => {
  const eventHandlers = {
    dragend: (e: any) => {
      const marker = e.target;
      const newPosition = marker.getLatLng();
      onPositionChange(newPosition.lat, newPosition.lng);
    },
  };

  return <Marker position={position} draggable={true} eventHandlers={eventHandlers} {...(icon ? { icon } : {})} />;
};

const ORDER_ICON = orderIcon();

/** Smoothly recentre the map on a found place (no remount, no flicker). */
const FlyTo = ({ target }: { target: { pos: [number, number]; n: number } | null }) => {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo(target.pos, Math.max(map.getZoom(), 15), { duration: 0.8 });
  }, [map, target]);
  return null;
};

const AddressMapSelector = ({ value, onChange, onPositionConfirm, marker = 'default' }: AddressMapSelectorProps) => {
  // Default position (Tunis, Tunisia center)
  const defaultPosition: [number, number] = [36.8065, 10.1815];
  const [position, setPosition] = useState<[number, number]>(defaultPosition);
  const [searchValue, setSearchValue] = useState(value);
  const [fly, setFly] = useState<{ pos: [number, number]; n: number } | null>(null);
  const [isMounted, setIsMounted] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    setSearchValue(value);
  }, [value]);

  const [searchError, setSearchError] = useState<string | null>(null);
  const searchCtrl = useRef<AbortController | null>(null);
  const reverseCtrl = useRef<AbortController | null>(null);
  useEffect(() => () => {
    searchCtrl.current?.abort();
    reverseCtrl.current?.abort();
  }, []);

  /** Address → pin (through the API's geocoder: timeout + fallback, the spinner always stops). */
  const searchAddress = async (query: string) => {
    if (!query || query.trim().length < 3) return;
    searchCtrl.current?.abort();
    const ctrl = new AbortController();
    searchCtrl.current = ctrl;
    setIsSearching(true);
    setSearchError(null);
    try {
      const [result] = await geoSearch(query.trim(), position, ctrl.signal);
      if (ctrl.signal.aborted) return;
      if (!result) {
        setSearchError('Aucun lieu trouvé. Essayez un quartier ou une ville, ou cliquez sur la carte.');
        return;
      }
      setPosition([result.lat, result.lng]);
      setFly({ pos: [result.lat, result.lng], n: Date.now() });
      setSearchValue(result.label);
      onChange(result.label, result.lat, result.lng);
    } catch (error) {
      if (!isAbort(error) && !ctrl.signal.aborted) setSearchError((error as Error).message || 'Recherche indisponible.');
    } finally {
      if (searchCtrl.current === ctrl) setIsSearching(false);
    }
  };

  const handleSearchClick = () => {
    if (searchValue && searchValue.trim().length >= 3) void searchAddress(searchValue);
  };

  /** Pin → address (only the latest position wins). */
  const handleMapClick = async (lat: number, lng: number) => {
    setPosition([lat, lng]);
    reverseCtrl.current?.abort();
    const ctrl = new AbortController();
    reverseCtrl.current = ctrl;
    let address = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    try {
      address = (await geoReverse(lat, lng, ctrl.signal))?.label || address;
    } catch (e) {
      if (isAbort(e) || ctrl.signal.aborted) return;
    }
    if (ctrl.signal.aborted) return;
    setSearchValue(address);
    onChange(address, lat, lng);
  };

  const handleConfirm = () => {
    if (position) {
      onPositionConfirm?.(position[0], position[1]);
    }
  };

  if (!isMounted) {
    return (
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Adresse</label>
          <input
            type="text"
            value={searchValue}
            onChange={(e) => {
              setSearchValue(e.target.value);
              onChange(e.target.value);
            }}
            placeholder="Rechercher une adresse..."
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          />
        </div>
        <div className="border border-gray-300 rounded-lg overflow-hidden" style={{ height: '400px' }}>
          <div className="h-full flex items-center justify-center text-gray-500">Chargement de la carte...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Adresse</label>
        <div className="flex gap-2">
          <input
            type="text"
            value={searchValue}
            onChange={(e) => {
              setSearchValue(e.target.value);
              onChange(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSearchClick();
              }
            }}
            placeholder="Rechercher une adresse (ex: Tunis, Avenue Habib Bourguiba)..."
            className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          />
          <button
            type="button"
            onClick={handleSearchClick}
            disabled={!searchValue || searchValue.length < 3 || isSearching}
            className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            title="Rechercher l'adresse"
          >
            {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <SearchIcon className="w-4 h-4" />}
          </button>
        </div>
        {searchError ? (
          <p role="alert" className="mt-1 text-xs font-semibold text-red-600">
            {searchError}
          </p>
        ) : null}
        <p className="text-xs text-gray-500 mt-1">
          Cliquez sur la carte ou recherchez une adresse. Vous pouvez aussi faire glisser le marqueur.
        </p>
      </div>
      
      <div className="border border-gray-300 rounded-lg overflow-hidden" style={{ height: '400px' }}>
        <MapContainer
          center={position}
          zoom={15}
          style={{ height: '100%', width: '100%' }}
          scrollWheelZoom={true}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <FlyTo target={fly} />
          <MapClickHandler onMapClick={(lat, lng) => void handleMapClick(lat, lng)} />
          <DraggableMarker
            position={position}
            icon={marker === 'order' ? ORDER_ICON : undefined}
            onPositionChange={(lat, lng) => {
              void handleMapClick(lat, lng);
            }}
          />
        </MapContainer>
      </div>

      <button
        type="button"
        onClick={handleConfirm}
        className="w-full px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
      >
        Confirmer la position
      </button>
    </div>
  );
};

export default AddressMapSelector;
