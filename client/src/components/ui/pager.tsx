import { useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn';

/** ≥ 768 px. Lists: desktop = pages of cards, phone = infinite scroll. */
export function useIsDesktop() {
  const q = '(min-width: 768px)';
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setDesktop(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return desktop;
}

/**
 * Desktop list pages fill exactly the screen (no page scroll): header + filters on top, the items area
 * takes the rest, pagination centred under it. Put on the page root.
 */
export const FIT_PAGE = 'md:flex md:h-[calc(100dvh-6rem)] md:flex-col md:pb-0';
/** The items area inside a FIT_PAGE root (measured by useFitGrid). */
export const FIT_AREA = 'md:min-h-0 md:flex-1';

/**
 * How many items fit in the measured area: columns from its width, rows from its height
 * (or a fixed number of rows: the cards then shrink to fit). pageSize = cols × rows.
 */
export function useFitGrid<E extends HTMLElement = HTMLDivElement>({
  cols,
  minRowHeight = 72,
  gap = 12,
  rows: fixedRows,
  items,
  fallback = 12,
}: {
  cols: (width: number) => number;
  minRowHeight?: number;
  gap?: number;
  rows?: number;
  /** Fixed number per page: rows = items ÷ columns (the cards then shrink to fit). */
  items?: number;
  fallback?: number;
}) {
  // Callback ref: measures the element whenever it appears (lists rendered after loading too).
  const [el, ref] = useState<E | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  const ready = size.w > 0 && size.h > 0;
  const c = ready ? Math.max(1, cols(size.w)) : 1;
  const r = items ? Math.ceil(items / c) : fixedRows ?? (ready ? Math.max(1, Math.floor((size.h + gap) / (minRowHeight + gap))) : 1);
  const style: CSSProperties = {
    gridTemplateColumns: `repeat(${c}, minmax(0, 1fr))`,
    gridTemplateRows: `repeat(${r}, minmax(0, 1fr))`,
    gap,
    height: '100%',
  };
  return { ref, cols: c, rows: r, pageSize: items ?? (ready ? c * r : fallback), ready, style };
}

/**
 * Desktop pagination on top of an infinite query: shows `pageSize` items per page and fetches the next
 * server pages only when the requested page needs them. Resets to page 1 when the list changes (filters).
 */
export function useDesktopPager<T>({
  items,
  total,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
  pageSize = 12,
  resetKey,
}: {
  items: T[];
  total: number | undefined;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  pageSize?: number;
  resetKey?: unknown;
}) {
  const [rawPage, setPage] = useState(1);
  useEffect(() => setPage(1), [resetKey]);
  const knownTotal = total ?? items.length;
  const totalPages = Math.max(1, Math.ceil(knownTotal / pageSize));
  const page = Math.min(rawPage, totalPages); // filters changed → never past the last page
  const needed = page * pageSize;
  useEffect(() => {
    if (items.length < needed && hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [items.length, needed, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const pageItems = useMemo(() => items.slice((page - 1) * pageSize, page * pageSize), [items, page, pageSize]);
  const loading = items.length < Math.min(needed, knownTotal) && (hasNextPage || isFetchingNextPage);
  return { page, setPage: (p: number) => setPage(Math.min(Math.max(1, p), totalPages)), totalPages, pageItems, loading, total: knownTotal, pageSize };
}

function pagesToShow(page: number, total: number): Array<number | '…'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: Array<number | '…'> = [1];
  const from = Math.max(2, page - 1);
  const to = Math.min(total - 1, page + 1);
  if (from > 2) out.push('…');
  for (let i = from; i <= to; i++) out.push(i);
  if (to < total - 1) out.push('…');
  out.push(total);
  return out;
}

/** "1 2 … 9" pagination bar with the result range. */
export function Pager({ page, totalPages, total, pageSize, loading, onPage, className }: { page: number; totalPages: number; total: number; pageSize: number; loading?: boolean; onPage: (p: number) => void; className?: string }) {
  // Always shown (even with a single page) so the bar keeps its place in the layout.
  totalPages = Math.max(1, totalPages);
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  const btn = 'bd-focus flex h-10 min-w-[40px] items-center justify-center rounded-xl px-2 text-sm font-extrabold transition disabled:opacity-40';
  return (
    <nav aria-label="Pagination" className={cn('flex flex-col items-center justify-center gap-1 py-2', className)}>
      <div className="flex items-center gap-1">
        <button type="button" className={cn(btn, 'border border-bd-line/15 bg-bd-surface text-bd-ink')} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Page précédente">
          <ChevronLeft size={18} aria-hidden />
        </button>
        {pagesToShow(page, totalPages).map((p, i) =>
          p === '…' ? (
            <span key={`e${i}`} className="px-1 text-bd-muted">…</span>
          ) : (
            <button
              key={p}
              type="button"
              aria-current={p === page ? 'page' : undefined}
              onClick={() => onPage(p)}
              className={cn(btn, p === page ? 'bg-grad-pink-strong text-white shadow-glow-pink' : 'bg-bd-surface text-bd-ink hover:bg-bd-lilac/60')}
            >
              {p}
            </button>
          ),
        )}
        <button type="button" className={cn(btn, 'border border-bd-line/15 bg-bd-surface text-bd-ink')} disabled={page >= totalPages} onClick={() => onPage(page + 1)} aria-label="Page suivante">
          <ChevronRight size={18} aria-hidden />
        </button>
      </div>
      <p className="text-xs font-bold text-bd-muted tabular-nums">
        {total ? `${from}–${to} sur ${total}` : 'Aucun résultat'}
        {loading ? <Loader2 size={12} className="ml-1.5 inline animate-spin" aria-label="Chargement" /> : null}
      </p>
    </nav>
  );
}

/** Keeps the first occurrence of each id (pages fetched while the list changes can overlap). */
export function uniqueById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((it) => !seen.has(it.id) && !!seen.add(it.id));
}
