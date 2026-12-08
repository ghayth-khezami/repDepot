import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CheckCircle2, ImagePlus, Image as ImageIcon, Loader2, Star, UploadCloud, X } from 'lucide-react';
import { cn } from '../lib/cn';

export const MAX_PHOTOS = 4;

export interface PhotoSlot {
  key: string;
  /** URL (existing photo) or object URL (new file). */
  src: string;
  /** Not uploaded yet (picked in this form). */
  isNew?: boolean;
}

/** One photo: grey shimmer until the image is decoded, then a soft fade-in. */
function SlotImage({ src, alt }: { src: string; alt: string }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => setState('loading'), [src]);
  return (
    <>
      {state !== 'ready' ? (
        <div className="absolute inset-0 flex items-center justify-center bd-skeleton">
          {state === 'loading' ? <Loader2 size={20} className="animate-spin text-bd-muted" aria-hidden /> : <span className="text-[11px] font-bold text-bd-muted">Image indisponible</span>}
        </div>
      ) : null}
      <img
        src={src}
        alt={alt}
        onLoad={() => setState('ready')}
        onError={() => setState('error')}
        className={cn('h-full w-full object-cover transition duration-500', state === 'ready' ? 'scale-100 opacity-100' : 'scale-105 opacity-0')}
      />
    </>
  );
}

/**
 * Photo picker shown at the top of the product form: four boxes (the first one is the cover), camera / gallery
 * buttons, drag & drop on desktop, and visible states while existing photos load, new ones are compressed and
 * everything is uploaded. Never more than MAX_PHOTOS.
 */
export default function PhotoSlots({
  slots,
  onAdd,
  onRemove,
  busy,
  pending = 0,
  loading,
  uploadProgress,
  label = 'Photos du produit',
}: {
  slots: PhotoSlot[];
  onAdd: (files: File[]) => void;
  onRemove: (key: string) => void;
  /** Compression in progress. */
  busy?: boolean;
  /** Number of photos being compressed (shown as placeholders). */
  pending?: number;
  /** Existing photos still loading from the server. */
  loading?: boolean;
  /** 0–100 while new photos are being sent, null otherwise. */
  uploadProgress?: number | null;
  label?: string;
}) {
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const free = Math.max(0, MAX_PHOTOS - slots.length - pending);
  const uploading = uploadProgress != null;
  const locked = busy || uploading || loading || !free;
  const newCount = slots.filter((s) => s.isNew).length;

  const take = (list: FileList | null | undefined) => {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));
    if (files.length) onAdd(files.slice(0, free));
  };

  const status = loading
    ? 'Chargement des photos…'
    : uploading
      ? `Envoi des photos… ${uploadProgress}%`
      : busy
        ? 'Préparation des photos…'
        : newCount
          ? `${newCount} nouvelle${newCount > 1 ? 's' : ''} photo${newCount > 1 ? 's' : ''} · envoyée${newCount > 1 ? 's' : ''} à l'enregistrement`
          : free
            ? `Jusqu'à ${MAX_PHOTOS} photos · la première est la couverture`
            : 'Maximum atteint : retirez une photo pour en changer';

  return (
    <section
      aria-label={label}
      onDragOver={(e) => {
        if (locked) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (!locked) take(e.dataTransfer.files);
      }}
      className={cn('bd-ui bd-glass rounded-3xl border p-3 transition sm:p-4', dragOver && 'ring-2 ring-bd-pink/60')}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-bd-ink">{label}</p>
          <p className="truncate text-xs font-semibold text-bd-muted" aria-live="polite">
            {status}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-bd-lilac/60 px-2.5 py-1 text-xs font-extrabold text-bd-ink tabular-nums">
          {slots.length}/{MAX_PHOTOS}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-2 sm:gap-3">
        {Array.from({ length: MAX_PHOTOS }, (_, i) => {
          const s = slots[i];
          if (loading && !s) {
            return <div key={`sk-${i}`} className="aspect-square rounded-2xl bd-skeleton" aria-hidden />;
          }
          if (s) {
            return (
              <div key={s.key} className="group relative aspect-square overflow-hidden rounded-2xl border border-bd-line/10 bg-bd-lilac/40 shadow-card bd-anim-pop">
                <SlotImage src={s.src} alt={`Photo ${i + 1}`} />
                {i === 0 ? (
                  <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-extrabold text-white backdrop-blur">
                    <Star size={10} fill="currentColor" aria-hidden /> Couverture
                  </span>
                ) : null}
                {s.isNew && !uploading ? (
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-bd-pink px-2 py-0.5 text-[10px] font-extrabold text-white shadow">Nouvelle</span>
                ) : null}
                {s.isNew && uploading ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 text-white backdrop-blur-[2px]">
                    {uploadProgress! >= 100 ? <CheckCircle2 size={22} aria-hidden /> : <Loader2 size={22} className="animate-spin" aria-hidden />}
                    <span className="text-[11px] font-extrabold tabular-nums">{uploadProgress}%</span>
                    <div className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-white/30">
                      <div className="h-full rounded-full bg-white transition-all" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  </div>
                ) : null}
                {!uploading ? (
                  <button
                    type="button"
                    onClick={() => onRemove(s.key)}
                    aria-label={`Retirer la photo ${i + 1}`}
                    className="bd-focus absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-bd-surface/95 text-bd-danger shadow active:scale-90"
                  >
                    <X size={16} strokeWidth={2.6} aria-hidden />
                  </button>
                ) : null}
              </div>
            );
          }
          if (i < slots.length + pending) {
            return (
              <div key={`pending-${i}`} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl bd-skeleton text-bd-muted" aria-hidden>
                <Loader2 size={20} className="animate-spin" />
                <span className="text-[10px] font-extrabold">Préparation…</span>
              </div>
            );
          }
          const first = i === slots.length + pending;
          return (
            <button
              key={`empty-${i}`}
              type="button"
              disabled={locked}
              onClick={() => gallery.current?.click()}
              className={cn(
                'bd-focus flex aspect-square flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed text-center transition active:scale-[0.97] disabled:opacity-50',
                first ? 'border-bd-pink/60 bg-bd-blush/50 text-bd-pink-strong' : 'border-bd-line/20 bg-bd-surface/60 text-bd-muted',
              )}
            >
              {first ? (
                <>
                  <ImagePlus size={24} aria-hidden />
                  <span className="text-[11px] font-extrabold leading-tight">Ajouter</span>
                </>
              ) : (
                <ImagePlus size={18} className="opacity-60" aria-hidden />
              )}
              <span className="sr-only">Ajouter une photo</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={locked}
          onClick={() => camera.current?.click()}
          className="bd-focus flex h-11 items-center justify-center gap-2 rounded-2xl bd-active text-sm font-extrabold transition active:scale-[0.98] disabled:opacity-50"
        >
          <Camera size={18} aria-hidden /> Prendre une photo
        </button>
        <button
          type="button"
          disabled={locked}
          onClick={() => gallery.current?.click()}
          className="bd-focus flex h-11 items-center justify-center gap-2 rounded-2xl border border-bd-line/15 bg-bd-surface/80 text-sm font-extrabold text-bd-ink transition active:scale-[0.98] disabled:opacity-50"
        >
          <ImageIcon size={18} aria-hidden /> Galerie
        </button>
      </div>
      <p className="mt-2 hidden items-center justify-center gap-1.5 text-xs font-semibold text-bd-muted md:flex">
        <UploadCloud size={14} aria-hidden /> ou glissez-déposez vos photos ici
      </p>

      <input
        ref={gallery}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          take(files);
          e.target.value = '';
        }}
      />
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          take(files);
          e.target.value = '';
        }}
      />
    </section>
  );
}

/** Object URLs for new File photos, revoked when they go away. */
export function useFileUrls(files: Array<string | File>) {
  const urls = useMemo(() => files.map((f) => (f instanceof File ? URL.createObjectURL(f) : f)), [files]);
  useEffect(() => () => urls.forEach((u) => u.startsWith('blob:') && URL.revokeObjectURL(u)), [urls]);
  return urls;
}
