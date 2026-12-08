import { Barcode, CalendarCheck, Check, EyeOff, Globe, Package } from 'lucide-react';
import PhotoCarousel from '../../components/PhotoCarousel';
import HeartButton from './HeartButton';
import OrderBadge from './OrderBadge';
import StageControl, { stageFrom } from './StageControl';
import { MissingBadge, missingOf } from './missing';
import { uploadUrl } from '../../lib/apiBase';
import { formatTnd, toMillimes } from '../../lib/money';
import { cn } from '../../lib/cn';
import type { Product } from '../../types';

/** "Vendu le 08/12/2026" under the price of a sold article. */
export function SoldDate({ soldAt, className, short }: { soldAt?: string | null; className?: string; /** "27/11/26" only (tight cards). */ short?: boolean }) {
  if (!soldAt) return null;
  const d = new Date(soldAt);
  return (
    <p className={cn('flex items-center gap-1 font-extrabold text-bd-success', className)} title={`Vendu le ${d.toLocaleDateString('fr-FR')}`}>
      <CalendarCheck size={13} aria-hidden className="shrink-0" />
      <span className="truncate">{short ? d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : `Vendu le ${d.toLocaleDateString('fr-FR')}`}</span>
    </p>
  );
}

export function SiteBadge({ published, className }: { published?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold', published ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600', className)} title={published ? 'Visible sur le site' : 'Non publié sur le site'}>
      {published ? <Globe size={11} aria-hidden /> : <EyeOff size={11} aria-hidden />} {published ? 'En ligne' : 'Hors ligne'}
    </span>
  );
}

/**
 * Product card for the grid (desktop: 3–5 per row; phone: 2 per row).
 * Photos swipe / change every 3 s; a small animated warning shows what is still missing.
 */
export default function ProductGridCard({
  p,
  compact,
  fill,
  selecting,
  selected,
  onOpen,
  onToggle,
  onLabels,
}: {
  p: Product;
  /** Phone: 2 per row, smaller texts. */
  compact?: boolean;
  /** Desktop page grid: the card takes its grid cell's height (the photo shrinks), compact texts. */
  fill?: boolean;
  selecting: boolean;
  selected: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onLabels: () => void;
}) {
  const orderStatus = (p as { orderStatus?: string | null }).orderStatus;
  const missing = missingOf(p);
  const photos = (p.photos ?? []).map((ph) => uploadUrl(ph.photoDoc));
  const open = () => (selecting ? onToggle() : onOpen());

  if (fill) {
    return (
      <li
        className={cn(
          'bd-anim-fade-up group flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border bg-bd-surface shadow-card transition hover:-translate-y-0.5 hover:shadow-[0_14px_32px_rgba(76,29,149,0.14)]',
          selecting && selected ? 'border-bd-violet ring-4 ring-bd-violet/20' : 'border-bd-line/10',
        )}
      >
        <div role="button" tabIndex={0} onClick={open} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())} className="bd-focus relative min-h-0 flex-1 cursor-pointer">
          <PhotoCarousel
            photos={photos}
            alt={p.productName}
            className="h-full w-full bg-bd-lilac/50"
            imgClassName="transition duration-500 group-hover:scale-105"
            empty={<Package size={32} aria-hidden className="absolute inset-0 m-auto text-bd-violet/50" />}
          />
          {selecting ? (
            <span className={cn('absolute right-2 top-2 z-[1] flex h-7 w-7 items-center justify-center rounded-lg border-2 shadow', selected ? 'border-bd-violet bg-bd-violet text-white' : 'border-white bg-white/80')}>
              {selected ? <Check size={16} strokeWidth={3} aria-hidden /> : null}
            </span>
          ) : null}
          <span className={cn('absolute left-2 top-2 rounded-full bg-bd-surface/95 px-2 py-0.5 text-[10px] font-extrabold shadow', p.isDepot ? 'text-bd-violet-strong' : 'text-bd-pink-strong')}>
            {p.isDepot ? 'Dépôt' : 'Achat'}
          </span>
          <span
            title={p.isPublished ? 'Visible sur le site' : 'Non publié sur le site'}
            aria-label={p.isPublished ? 'En ligne' : 'Hors ligne'}
            className={cn('absolute bottom-2 right-2 z-[1] flex h-6 w-6 items-center justify-center rounded-full shadow', p.isPublished ? 'bg-emerald-100 text-emerald-700' : 'bg-white/90 text-gray-500', selecting && 'hidden')}
          >
            {p.isPublished ? <Globe size={12} aria-hidden /> : <EyeOff size={12} aria-hidden />}
          </span>
          {missing.length && stageFrom(p) === 'EN_VENTE' ? <MissingBadge missing={missing} compact className="absolute bottom-2 left-2 z-[1]" /> : null}
        </div>
        <div className="flex shrink-0 flex-col gap-0.5 px-2.5 pb-2 pt-1.5">
          <button type="button" onClick={open} className="bd-focus min-w-0 rounded text-left">
            <span className="block truncate text-[10px] font-extrabold uppercase tracking-wide text-bd-muted">
              {p.ref ?? ''}
              {p.depositRequest?.contractNumber ? ` · ${p.depositRequest.contractNumber}` : ''}
            </span>
            <span className="block truncate text-[13px] font-extrabold leading-tight text-bd-ink" title={p.productName}>
              {p.productName}
            </span>
          </button>
          <div className="flex items-center justify-between gap-1">
            <p className="whitespace-nowrap text-[14px] font-black tabular-nums text-bd-ink">{formatTnd(toMillimes(p.PrixVente))}</p>
            {p.status === 'VENDU' ? <SoldDate soldAt={p.soldAt} short className="min-w-0 text-[11px]" /> : null}
          </div>
          <div className="flex items-center gap-0.5">
            <StageControl productId={p.id} stage={stageFrom(p)} isDepot={p.isDepot} inOrder={!!orderStatus} size="sm" />
            <OrderBadge status={orderStatus} />
            <span className="flex-1" />
            <HeartButton productId={p.id} name={p.productName} className="h-8 w-8" />
            <button
              type="button"
              aria-label={`Étiquette code-barres de ${p.productName}`}
              title="Étiquette code-barres"
              onClick={onLabels}
              className="bd-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-bd-violet hover:bg-bd-lilac/60"
            >
              <Barcode size={16} aria-hidden />
            </button>
          </div>
        </div>
      </li>
    );
  }

  return (
    <li
      className={cn(
        'bd-anim-fade-up group flex flex-col overflow-hidden border bg-bd-surface shadow-card transition',
        compact ? 'rounded-[22px]' : 'rounded-3xl hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(76,29,149,0.16)]',
        selecting && selected ? 'border-bd-violet ring-4 ring-bd-violet/20' : 'border-bd-line/10',
      )}
    >
      <div role="button" tabIndex={0} onClick={open} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open())} className={cn('bd-focus relative block w-full cursor-pointer text-left', compact ? 'p-1.5 pb-0' : '')}>
        <PhotoCarousel
          photos={photos}
          alt={p.productName}
          className={cn('aspect-square w-full bg-bd-lilac/50', compact ? 'rounded-[18px]' : 'aspect-[4/3]')}
          imgClassName={compact ? '' : 'transition duration-500 group-hover:scale-105'}
          empty={<Package size={compact ? 34 : 40} aria-hidden className="absolute inset-0 m-auto text-bd-violet/50" />}
        />
        {selecting ? (
          <span className={cn('absolute right-3 top-3 z-[1] flex h-8 w-8 items-center justify-center rounded-lg border-2 shadow', selected ? 'border-bd-violet bg-bd-violet text-white' : 'border-white bg-white/80')}>
            {selected ? <Check size={18} strokeWidth={3} aria-hidden /> : null}
          </span>
        ) : null}
        <span className={cn('absolute rounded-full px-2 py-0.5 font-extrabold shadow', compact ? 'left-3 top-3 text-[10px]' : 'left-3 top-3 px-2.5 py-1 text-[11px]', p.isDepot ? 'bg-bd-surface/95 text-bd-violet-strong' : 'bg-bd-surface/95 text-bd-pink-strong')}>
          {p.isDepot ? 'Dépôt' : 'Achat'}
        </span>
        {compact ? (
          <span className="absolute bottom-1 right-3 z-[1] rounded-full bg-white/90 shadow" onClick={(e) => e.stopPropagation()}>
            <HeartButton productId={p.id} name={p.productName} className="h-8 w-8" />
          </span>
        ) : null}
        {missing.length && stageFrom(p) === 'EN_VENTE' ? (
          <MissingBadge missing={missing} compact={compact} className={cn('absolute z-[1]', compact ? 'bottom-2 left-3' : 'bottom-3 left-3')} />
        ) : null}
      </div>

      {compact ? (
        <div className="flex flex-1 flex-col gap-1 p-2.5 pt-2">
          <div className="flex items-center gap-1">
            <button type="button" onClick={open} className="bd-focus min-w-0 flex-1 truncate rounded text-left text-[10px] font-extrabold uppercase tracking-wide text-bd-muted">
              {p.ref ?? ''}
            </button>
            <button type="button" aria-label={`Étiquette code-barres de ${p.productName}`} title="Étiquette code-barres" onClick={onLabels} className="bd-focus -my-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-bd-violet hover:bg-bd-lilac/60">
              <Barcode size={15} aria-hidden />
            </button>
          </div>
          <button type="button" onClick={open} className="bd-focus min-w-0 rounded-lg text-left">
            <span className="line-clamp-2 min-h-[2.5em] text-[13px] font-extrabold leading-tight text-bd-ink">{p.productName}</span>
          </button>
          <div className="flex items-center justify-between gap-1">
            <p className="whitespace-nowrap text-[14px] font-black tabular-nums text-bd-ink">{formatTnd(toMillimes(p.PrixVente))}</p>
            <span
              title={p.isPublished ? 'Visible sur le site' : 'Non publié sur le site'}
              aria-label={p.isPublished ? 'En ligne' : 'Hors ligne'}
              className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', p.isPublished ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-100 text-gray-500')}
            >
              {p.isPublished ? <Globe size={13} aria-hidden /> : <EyeOff size={13} aria-hidden />}
            </span>
          </div>
          {p.status === 'VENDU' ? <SoldDate soldAt={p.soldAt} className="text-[11px]" /> : null}
          <div className="mt-auto flex flex-wrap items-center gap-1 pt-0.5">
            <StageControl productId={p.id} stage={stageFrom(p)} isDepot={p.isDepot} inOrder={!!orderStatus} size="sm" />
            <OrderBadge status={orderStatus} />
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-2 p-4">
          <button type="button" onClick={open} className="bd-focus min-w-0 rounded-lg text-left">
            <span className="block truncate text-[11px] font-extrabold uppercase tracking-wide text-bd-muted">
              {p.ref ?? ''} · {p.depositRequest?.contractNumber ?? (p.isDepot ? 'Dépôt' : 'Stock boutique')}
            </span>
            <span className="mt-0.5 line-clamp-2 min-h-[2.6em] text-[15px] font-extrabold leading-tight text-bd-ink">{p.productName}</span>
          </button>
          <p className="text-lg font-black tabular-nums text-bd-ink">{formatTnd(toMillimes(p.PrixVente))}</p>
          {p.status === 'VENDU' ? <SoldDate soldAt={p.soldAt} className="-mt-1 text-xs" /> : null}
          <div className="mt-auto flex flex-wrap items-center gap-1">
            <StageControl productId={p.id} stage={stageFrom(p)} isDepot={p.isDepot} inOrder={!!orderStatus} size="sm" />
            <OrderBadge status={orderStatus} />
            <SiteBadge published={p.isPublished} />
            <span className="flex-1" />
            <HeartButton productId={p.id} name={p.productName} />
            <button
              type="button"
              aria-label={`Étiquette code-barres de ${p.productName}`}
              title="Étiquette code-barres"
              onClick={onLabels}
              className="bd-focus flex h-10 w-10 items-center justify-center rounded-xl text-bd-violet hover:bg-bd-lilac/60"
            >
              <Barcode size={18} aria-hidden />
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
