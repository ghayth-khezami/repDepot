import { useMemo, useState, type ReactNode } from 'react';
import { ChevronDown, Edit, Layers, Loader2, Plus, Trash2, type LucideIcon } from 'lucide-react';
import InfinitePickerList, { type PickItem } from './InfinitePickerList';
import {
  BottomSheet,
  Button,
  EmptyState,
  Fab,
  FIT_AREA,
  Field,
  FilterChip,
  InfiniteSentinel,
  ListRow,
  Pager,
  SearchBar,
  Skeleton,
  TextField,
  uniqueById,
  useDesktopPager,
  useFitGrid,
  useIsDesktop,
} from './ui';
import { cn } from '../lib/cn';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useGetCategoriesFeedInfiniteQuery } from '../store/api/categoryApi';
import { useGetSubCategoriesFeedInfiniteQuery } from '../store/api/subCategoryApi';
import { useGetSubSubCategories1FeedInfiniteQuery, useGetSubSubCategories2FeedInfiniteQuery } from '../store/api/subSubCategoryApi';
import type { PaginatedResponse } from '../types';

/* ───────────────────────── Parent pickers ───────────────────────── */

/** Which list a parent is picked from: categories, sub-categories, or sub-sub levels 1 / 2. */
export type ParentKind = 'category' | 'sub' | 'ssc1' | 'ssc2';
export type Picked = { id: string; label: string } | null;

type AnyRow = { id: string; title?: string; categoryName?: string; category?: { categoryName?: string }; subCategory?: { title?: string }; subSubCategory1?: { title?: string } };

const toPickItem = (r: AnyRow): PickItem => ({
  id: r.id,
  label: r.categoryName ?? r.title ?? '—',
  hint: r.category?.categoryName ?? r.subCategory?.title ?? r.subSubCategory1?.title,
});

/** The infinite feed of the given parent kind (only that one is fetched, and only while `enabled`). */
function useParentFeed(kind: ParentKind, search: string, enabled: boolean) {
  const q = { search: search || undefined };
  const cat = useGetCategoriesFeedInfiniteQuery(q, { skip: !enabled || kind !== 'category' });
  const sub = useGetSubCategoriesFeedInfiniteQuery(q, { skip: !enabled || kind !== 'sub' });
  const s1 = useGetSubSubCategories1FeedInfiniteQuery(q, { skip: !enabled || kind !== 'ssc1' });
  const s2 = useGetSubSubCategories2FeedInfiniteQuery(q, { skip: !enabled || kind !== 'ssc2' });
  return { category: cat, sub, ssc1: s1, ssc2: s2 }[kind];
}

/** Searchable, page-by-page list of parents (used in the filter sheet and in the form). */
function ParentList({ kind, selected, onPick, placeholder }: { kind: ParentKind; selected?: string; onPick: (p: Picked) => void; placeholder: string }) {
  const [q, setQ] = useState('');
  const search = useDebouncedValue(q.trim());
  const feed = useParentFeed(kind, search, true);
  return <InfinitePickerList<AnyRow> feed={feed} placeholder={placeholder} search={q} onSearch={setQ} selected={selected} toItem={toPickItem} onPick={(it) => onPick({ id: it.id, label: it.label })} />;
}

/** Filter chip + bottom sheet to narrow the list to one parent. */
export function ParentFilter({ kind, label, icon, value, onChange }: { kind: ParentKind; label: string; icon?: LucideIcon; value: Picked; onChange: (p: Picked) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <FilterChip icon={icon} label={value?.label ?? label} active={!!value} onClick={() => setOpen(true)} onClear={() => onChange(null)} />
      <BottomSheet open={open} onClose={() => setOpen(false)} title={label}>
        {open ? <ParentList kind={kind} selected={value?.id} placeholder={`Rechercher (${label.toLowerCase()})`} onPick={(p) => (onChange(p), setOpen(false))} /> : null}
      </BottomSheet>
    </>
  );
}

/** Form field: shows the chosen parent; tapping it unfolds the searchable list right under it. */
function ParentField({ kind, label, value, onChange }: { kind: ParentKind; label: string; value: Picked; onChange: (p: Picked) => void }) {
  const [open, setOpen] = useState(!value);
  return (
    <Field label={label} required>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn('bd-input bd-focus flex items-center justify-between gap-2 text-left', !value && 'text-bd-muted')}
      >
        <span className="truncate font-bold">{value?.label ?? `Choisir…`}</span>
        <ChevronDown size={18} className={cn('shrink-0 transition', open && 'rotate-180')} aria-hidden />
      </button>
      {open ? (
        <div className="mt-2 rounded-2xl border border-bd-line/10 bg-bd-bg/60 p-2">
          <ParentList kind={kind} selected={value?.id} placeholder="Rechercher" onPick={(p) => (onChange(p), setOpen(false))} />
        </div>
      ) : null}
    </Field>
  );
}

/* ───────────────────────── Create / edit sheet ───────────────────────── */

export function LevelFormSheet({
  title,
  parentKind,
  parentLabel,
  initial,
  onClose,
  onSave,
}: {
  title: string;
  parentKind: ParentKind;
  parentLabel: string;
  initial: { title: string; description: string; parent: Picked };
  onClose: () => void;
  /** Throws on error (the sheet stays open). */
  onSave: (v: { title: string; description?: string; parentId: string }) => Promise<void>;
}) {
  const [name, setName] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [parent, setParent] = useState<Picked>(initial.parent);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parent) return setError(`Choisissez : ${parentLabel.toLowerCase()}`);
    setSaving(true);
    try {
      await onSave({ title: name.trim(), description: description.trim() || undefined, parentId: parent.id });
      onClose();
    } catch {
      /* toast shown by the caller */
    } finally {
      setSaving(false);
    }
  };
  return (
    <BottomSheet open onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-3">
        <TextField label="Titre" required value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <Field label="Description" htmlFor="lvl-desc">
          <textarea id="lvl-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="bd-input min-h-[88px] py-3" />
        </Field>
        <ParentField kind={parentKind} label={parentLabel} value={parent} onChange={(p) => (setParent(p), setError(''))} />
        {error ? <p role="alert" className="text-sm font-bold text-bd-danger">{error}</p> : null}
        <div className="grid grid-cols-2 gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
            {initial.title ? 'Enregistrer' : 'Créer'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}

/* ───────────────────────── List (desktop pages / phone infinite) ───────────────────────── */

export interface LevelRow {
  id: string;
  title: string;
  description?: string | null;
  /** "Catégorie › Sous-catégorie" */
  path?: string;
  products?: number;
}

/** Feed of the list itself (RTK infinite query result). */
export interface LevelFeed {
  data?: { pages: unknown[] };
  isLoading: boolean;
  isFetchingNextPage: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => unknown;
}

export function useLevelRows<T extends { id: string }>(feed: LevelFeed, map: (row: T) => LevelRow) {
  const pages = feed.data?.pages as PaginatedResponse<T>[] | undefined;
  const rows = useMemo(() => uniqueById((pages ?? []).flatMap((p) => p.data)).map(map), [pages, map]);
  return { rows, total: pages?.[0]?.meta.total };
}

/**
 * Same layout as the other list screens: toolbar (search, filters, "Nouvelle …"), a grid that fills the
 * screen on desktop with the pager centred below, infinite list + Fab on phones.
 */
export function LevelList({
  feed,
  rows,
  total,
  resetKey,
  q,
  onQ,
  searchPlaceholder,
  filters,
  noun,
  addLabel,
  onAdd,
  onEdit,
  onDelete,
  emptyHint,
}: {
  feed: LevelFeed;
  rows: LevelRow[];
  total: number | undefined;
  resetKey: unknown;
  q: string;
  onQ: (v: string) => void;
  searchPlaceholder: string;
  filters?: ReactNode;
  /** [singular, plural] */
  noun: [string, string];
  addLabel: string;
  onAdd: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  emptyHint: string;
}) {
  const isDesktop = useIsDesktop();
  const fit = useFitGrid({ cols: (w) => (w >= 1100 ? 3 : w >= 700 ? 2 : 1), minRowHeight: 80, gap: 10 });
  const pager = useDesktopPager({
    items: rows,
    pageSize: fit.pageSize,
    total,
    hasNextPage: feed.hasNextPage,
    isFetchingNextPage: feed.isFetchingNextPage,
    fetchNextPage: () => void feed.fetchNextPage(),
    resetKey,
  });
  const visible = isDesktop ? pager.pageItems : rows;
  const count = total ?? rows.length;

  return (
    <div className="bd-ui pb-24 md:flex md:min-h-0 md:flex-1 md:flex-col md:pb-0">
      <div className="space-y-3 md:mt-3 md:flex md:shrink-0 md:flex-wrap md:items-center md:gap-3 md:space-y-0">
        <SearchBar value={q} onChange={onQ} placeholder={searchPlaceholder} className="md:min-w-[260px] md:flex-1" />
        {filters ? <div className="flex flex-wrap items-center gap-2">{filters}</div> : null}
        <button type="button" onClick={onAdd} className="bd-focus hidden min-h-[48px] shrink-0 items-center gap-2 rounded-2xl bg-grad-pink-strong px-5 font-extrabold text-white shadow-glow-pink md:inline-flex">
          <Plus size={18} aria-hidden /> {addLabel}
        </button>
      </div>
      <p className="mb-2 mt-3 text-sm font-bold text-bd-muted tabular-nums md:shrink-0">{feed.isLoading ? ' ' : `${count} ${count > 1 ? noun[1] : noun[0]}`}</p>

      {feed.isLoading ? (
        <div className="grid gap-2 md:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-[76px]" />)}</div>
      ) : rows.length ? (
        <div ref={isDesktop ? fit.ref : undefined} className={FIT_AREA}>
          <ul className={cn('grid gap-2', !isDesktop && 'grid-cols-1')} style={isDesktop ? fit.style : undefined}>
            {visible.map((row) => (
              <ListRow
                key={row.id}
                className={isDesktop ? 'h-full min-h-0' : undefined}
                onClick={() => onEdit(row.id)}
                thumb={<Layers size={22} aria-hidden />}
                meta={row.path}
                title={row.title}
                subtitle={
                  <>
                    <span className="rounded-full bg-bd-lilac/70 px-2 py-0.5 text-[11px] font-extrabold text-bd-violet-strong">
                      {row.products ?? 0} produit{(row.products ?? 0) > 1 ? 's' : ''}
                    </span>
                    {row.description ? <span className="min-w-0 flex-1 truncate">{row.description}</span> : null}
                  </>
                }
                trailing={
                  <div className="flex shrink-0 items-center">
                    <button type="button" aria-label={`Modifier ${row.title}`} onClick={() => onEdit(row.id)} className="bd-focus flex h-10 w-10 items-center justify-center rounded-xl text-bd-ink hover:bg-bd-lilac/60">
                      <Edit size={17} aria-hidden />
                    </button>
                    <button type="button" aria-label={`Supprimer ${row.title}`} onClick={() => onDelete(row.id)} className="bd-focus flex h-10 w-10 items-center justify-center rounded-xl text-bd-danger hover:bg-bd-blush">
                      <Trash2 size={17} aria-hidden />
                    </button>
                  </div>
                }
              />
            ))}
            {isDesktop ? null : (
              <li className="list-none">
                <InfiniteSentinel onReach={() => feed.hasNextPage && !feed.isFetchingNextPage && void feed.fetchNextPage()} disabled={!feed.hasNextPage} loading={feed.isFetchingNextPage} />
              </li>
            )}
          </ul>
        </div>
      ) : (
        <div className={cn(FIT_AREA, 'md:flex md:items-center md:justify-center')}>
          <EmptyState icon={Layers} title={q ? 'Aucun résultat' : `Aucune ${noun[0]} pour le moment`}>
            {q ? `Rien ne correspond à « ${q} ».` : emptyHint}
          </EmptyState>
        </div>
      )}
      {isDesktop ? <Pager className="shrink-0" page={pager.page} totalPages={pager.totalPages} total={pager.total} pageSize={pager.pageSize} loading={pager.loading} onPage={pager.setPage} /> : null}
      <Fab icon={Plus} label={noun[0].charAt(0).toUpperCase() + noun[0].slice(1)} onClick={onAdd} mobileOnly />
    </div>
  );
}
