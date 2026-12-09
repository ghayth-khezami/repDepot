import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownUp,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Package,
  PackagePlus,
  Plus,
  Barcode,
  Tag,
  UserRound,
  CircleDot,
  Globe,
} from 'lucide-react';
import { useGetProductsFeedInfiniteQuery, type ProductFeedArgs, type ProductStage } from '../../store/api/productApi';
import { useGetCategoriesFeedInfiniteQuery } from '../../store/api/categoryApi';
import { useGetCoClientsFeedInfiniteQuery } from '../../store/api/coClientApi';
import InfinitePickerList from '../../components/InfinitePickerList';
import { usePublishProductsMutation } from '../../store/api/productApi';

import type { Category, CoClient } from '../../types';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useToast } from '../../context/ToastContext';
import { downloadAuthed } from '../../lib/download';
import { cn } from '../../lib/cn';
import { exportPath } from '../../components/ExcelButton';
import {
  BottomSheet,
  EmptyState,
  Fab,
  FilterChip,
  FilterChips,
  InfiniteSentinel,
  PageHeader,
  SearchBar,
  SegmentedFilter,
  SheetAction,
  SheetSection,
  SheetTile,
  Skeleton,
  Pager,
  useDesktopPager,
  useFitGrid,
  useIsDesktop,
  uniqueById,
  FIT_AREA,
  FIT_PAGE,
} from '../../components/ui';
import { STAGE_META } from './StageControl';
import LabelPrintSheet, { productLabelTarget, type LabelTarget } from './LabelPrintSheet';
import ProductGridCard from './ProductGridCard';
import ProductsTodoGuide from './ProductsTodoGuide';
import type { MissingKey } from './missing';
import type { Product } from '../../types';

type Segment = 'all' | 'depot' | 'achat';
type Picker = 'category' | 'stage' | 'deposant' | 'site' | 'actions' | null;

const SORTS: Array<{ value: ProductFeedArgs['sort'] | undefined; label: string }> = [
  { value: undefined, label: 'Plus récents' },
  { value: 'price_desc', label: 'Prix ↓' },
  { value: 'price_asc', label: 'Prix ↑' },
];

function qs(params: Record<string, unknown>) {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== '' && q.set(k, String(v)));
  const s = q.toString();
  return s ? `?${s}` : '';
}

export default function ProductsList({
  initialSearch = '',
  contractId,
  onClearContract,
  onAdd,
  onOpen,
}: {
  initialSearch?: string;
  contractId?: string;
  onClearContract: () => void;
  onAdd: () => void;
  onOpen: (p: Product) => void;
}) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [q, setQ] = useState(initialSearch);
  const search = useDebouncedValue(q.trim());
  const [segment, setSegment] = useState<Segment>('all');
  const [category, setCategory] = useState<{ id: string; label: string } | null>(null);
  const [lot, setLot] = useState<{ id: string; label: string } | null>(contractId ? { id: contractId, label: 'Contrat filtré' } : null);
  const [stage, setStage] = useState<ProductStage | null>(null);
  const [deposant, setDeposant] = useState<{ id: string; label: string } | null>(null);
  const [sort, setSort] = useState(0);
  const [picker, setPicker] = useState<Picker>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  /** Label sheet target: all the listed products, or one product (download / print). */
  const [labelTarget, setLabelTarget] = useState<LabelTarget | null>(null);
  const [site, setSite] = useState<'yes' | 'no' | null>(null);
  /** « À compléter » guide filter. */
  const [missing, setMissing] = useState<MissingKey | null>(null);
  /** Selection mode: pick products, then "Publier" / "Retirer du site". */
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [publish, { isLoading: publishing }] = usePublishProductsMutation();
  const toggleSel = (id: string) =>
    setSelected((cur) => {
      const n = new Set(cur);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const doPublish = async (published: boolean) => {
    const ids = [...selected];
    if (!ids.length) return;
    try {
      const r = await publish({ ids, published }).unwrap();
      showToast(published ? `${r.updated} produit(s) publié(s) sur le site` : `${r.updated} produit(s) retiré(s) du site`, 'success');
      setSelected(new Set());
      setSelecting(false);
    } catch (e) {
      showToast((e as Error).message || 'Publication impossible', 'error');
    }
  };

  const args: ProductFeedArgs = {
    search: search || undefined,
    isDepot: segment === 'all' ? undefined : segment === 'depot',
    categoryId: category?.id,
    depositRequestId: lot?.id,
    stage: stage ?? undefined,
    coclientId: deposant?.id,
    sort: SORTS[sort].value,
    published: site ?? undefined,
    missing: missing ?? undefined,
  };
  const feed = useGetProductsFeedInfiniteQuery(args);
  const pages = feed.data?.pages ?? [];
  const products = useMemo(() => uniqueById(pages.flatMap((p) => p.data)), [pages]);
  const meta = pages[0]?.meta;
  const counts = meta?.counts;

  // Picker data (only while open), page by page with server-side search
  const pSearch = useDebouncedValue(pickerSearch.trim()) || undefined;
  const catFeed = useGetCategoriesFeedInfiniteQuery({ search: pSearch }, { skip: picker !== 'category' });
  const depFeed = useGetCoClientsFeedInfiniteQuery({ search: pSearch }, { skip: picker !== 'deposant' });
  const isDesktop = useIsDesktop();
  // Desktop: 2 rows of 7 cards = 14 per page (fewer columns on narrow windows), filling the screen, no page scroll.
  const fit = useFitGrid({ cols: (w) => (w >= 1100 ? 7 : w >= 900 ? 6 : w >= 760 ? 5 : 4), rows: 2, gap: 12 });
  const pager = useDesktopPager({
    items: products,
    total: meta?.total,
    hasNextPage: !!feed.hasNextPage,
    isFetchingNextPage: feed.isFetchingNextPage,
    fetchNextPage: () => void feed.fetchNextPage(),
    pageSize: fit.pageSize,
    resetKey: JSON.stringify(args),
  });

  const openPicker = (p: Picker) => {
    setPickerSearch('');
    setPicker(p);
  };

  const download = async (key: string, path: string, name: string) => {
    setBusy(key);
    try {
      await downloadAuthed(path, name);
    } catch (e) {
      showToast((e as Error).message || 'Téléchargement impossible', 'error');
    } finally {
      setBusy(null);
    }
  };
  const searchAndActions = (
    <>
      <SearchBar value={q} onChange={setQ} placeholder="Nom, réf., déposant ou téléphone…" className="min-w-0 flex-1" />
      <button
        type="button"
        onClick={() => {
          setSelecting((v) => !v);
          setSelected(new Set());
        }}
        aria-pressed={selecting}
        className={cn('bd-focus inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-2xl px-3 font-extrabold md:px-4', selecting ? 'bg-bd-ink text-white' : 'border border-bd-line/15 bg-bd-surface text-bd-ink')}
      >
        <Globe size={18} aria-hidden /> <span className="hidden sm:inline">{selecting ? 'Annuler' : 'Publier'}</span>
      </button>
      <button type="button" onClick={onAdd} className="bd-focus hidden min-h-[48px] shrink-0 items-center gap-2 rounded-2xl bg-grad-pink-strong px-5 font-extrabold text-white shadow-glow-pink md:inline-flex">
        <Plus size={18} aria-hidden /> Ajouter
      </button>
    </>
  );
  const filterParams = { search: search || undefined, isDepot: args.isDepot, categoryId: category?.id, depositRequestId: lot?.id, stage: stage ?? undefined, coclientId: deposant?.id };

  return (
    <div className={cn('bd-ui w-full pb-24', FIT_PAGE)}>
      <PageHeader
        eyebrow="Catalogue"
        title="Produits"
        subtitle={isDesktop ? undefined : 'Achats et articles déposés (D-…)'}
        onMore={() => openPicker('actions')}
        actions={isDesktop ? <div className="flex flex-[2.6] items-center gap-2">{searchAndActions}</div> : undefined}
      />

      <div className={cn('space-y-3 md:shrink-0 md:space-y-2', selecting && 'max-md:sticky max-md:top-14 max-md:z-20 max-md:-mx-4 max-md:bg-bd-bg/60 max-md:px-4 max-md:pb-3 max-md:backdrop-blur-2xl')}>
        {isDesktop ? null : <div className="flex items-center gap-3">{searchAndActions}</div>}
        <div className="space-y-3 md:flex md:items-center md:gap-3 md:space-y-0">
        <div className="md:w-[340px] md:shrink-0">
        <SegmentedFilter<Segment>
          label="Type de produit"
          value={segment}
          onChange={setSegment}
          options={[
            { value: 'all', label: 'Tous', count: counts?.all },
            { value: 'depot', label: 'Dépôts', count: counts?.depot },
            { value: 'achat', label: 'Achats', count: counts?.achat },
          ]}
        />
        </div>
        <div className="min-w-0 md:flex-1">
        <FilterChips>
          <FilterChip icon={Tag} label={category?.label ?? 'Catégorie'} active={!!category} onClick={() => openPicker('category')} onClear={() => setCategory(null)} />
          {lot ? <FilterChip icon={Layers} label={lot.label} active onClick={() => (setLot(null), onClearContract())} onClear={() => (setLot(null), onClearContract())} /> : null}
          <FilterChip icon={CircleDot} label={stage ? STAGE_META[stage].label : 'Statut'} active={!!stage} onClick={() => openPicker('stage')} onClear={() => setStage(null)} />
          <FilterChip icon={UserRound} label={deposant?.label ?? 'Déposant'} active={!!deposant} onClick={() => openPicker('deposant')} onClear={() => setDeposant(null)} />
          <FilterChip icon={Globe} label={site === 'yes' ? 'En ligne' : site === 'no' ? 'Hors ligne' : 'Site'} active={!!site} onClick={() => openPicker('site')} onClear={() => setSite(null)} />
        </FilterChips>
        </div>
        </div>
        {selecting ? (
          <div className="bd-glass bd-glass-strong bd-anim-fade-up flex flex-wrap items-center gap-2 rounded-2xl border p-2" role="region" aria-label="Publication des produits sélectionnés">
            <span className="px-2 text-sm font-extrabold text-bd-ink">
              {selected.size ? `${selected.size} sélectionné${selected.size > 1 ? 's' : ''}` : 'Touchez les produits à publier'}
            </span>
            <span className="flex-1" />
            <button
              type="button"
              onClick={() => {
                const visible = (isDesktop ? pager.pageItems : products).map((p) => p.id);
                const all = visible.every((id) => selected.has(id));
                setSelected((cur) => {
                  const n = new Set(cur);
                  visible.forEach((id) => (all ? n.delete(id) : n.add(id)));
                  return n;
                });
              }}
              className="bd-focus min-h-[44px] shrink-0 rounded-xl border border-bd-line/15 px-3 text-sm font-extrabold text-bd-ink"
            >
              Tout
            </button>
            <button type="button" disabled={!selected.size || publishing} onClick={() => void doPublish(false)} className="bd-focus min-h-[44px] shrink-0 rounded-xl border border-bd-line/15 px-3 text-sm font-extrabold text-bd-ink disabled:opacity-50">
              Retirer
            </button>
            <button type="button" disabled={!selected.size || publishing} onClick={() => void doPublish(true)} className="bd-focus bd-active inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold disabled:opacity-50">
              <Globe size={16} aria-hidden /> {selected.size ? `Publier ${selected.size}` : 'Publier'}
            </button>
          </div>
        ) : null}
      </div>

      {isDesktop ? null : (
        <div className="mt-3 overflow-x-auto [scrollbar-width:none]">
          <ProductsTodoGuide
            inline
            active={missing}
            onPick={(k) => {
              setMissing(k);
              if (k) setStage('EN_VENTE');
            }}
          />
        </div>
      )}

      <div className="mb-2 mt-4 flex items-center justify-between gap-3 md:mb-2 md:mt-2 md:shrink-0">
        {isDesktop ? (
          <div className="min-w-0 flex-1">
            <ProductsTodoGuide
              inline
              active={missing}
              onPick={(k) => {
                setMissing(k);
                if (k) setStage('EN_VENTE');
              }}
            />
          </div>
        ) : null}
        <p className="text-sm font-bold text-bd-muted tabular-nums">{meta ? `${meta.total} produit${meta.total > 1 ? 's' : ''}` : ' '}</p>
        <button type="button" onClick={() => setSort((s) => (s + 1) % SORTS.length)} className="bd-focus inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-2 text-sm font-extrabold text-bd-ink">
          <ArrowDownUp size={15} aria-hidden /> {SORTS[sort].label}
        </button>
      </div>

      {isDesktop ? (
        <>
          <div ref={fit.ref} className={FIT_AREA}>
            {feed.isError ? (
              <EmptyState icon={Package} title="Impossible de charger les produits" action={<button type="button" onClick={() => void feed.refetch()} className="bd-focus rounded-full bg-grad-pink-strong px-5 py-2.5 font-extrabold text-white">Réessayer</button>} />
            ) : feed.isLoading || (pager.loading && !pager.pageItems.length) ? (
              <div className="grid" style={fit.style}>
                {Array.from({ length: fit.pageSize }, (_, i) => <Skeleton key={i} className="h-full rounded-2xl" />)}
              </div>
            ) : products.length ? (
              <ul className={cn('grid transition-opacity', (pager.loading || (feed.isFetching && !feed.isFetchingNextPage)) && 'opacity-60')} style={fit.style}>
                {pager.pageItems.map((p) => (
                  <ProductGridCard
                    key={p.id}
                    p={p}
                    fill
                    selecting={selecting}
                    selected={selected.has(p.id)}
                    onOpen={() => onOpen(p)}
                    onToggle={() => toggleSel(p.id)}
                    onLabels={() => setLabelTarget(productLabelTarget(p))}
                  />
                ))}
              </ul>
            ) : (
              <EmptyState icon={Package} title={search || category || lot || stage || deposant || missing ? 'Aucun produit pour ces filtres' : 'Aucun produit pour le moment'}>
                {search ? `Rien ne correspond à « ${search} ».` : 'Ajoutez un produit ou créez un dépôt.'}
              </EmptyState>
            )}
          </div>
          <Pager className="shrink-0" page={pager.page} totalPages={pager.totalPages} total={pager.total} pageSize={pager.pageSize} loading={pager.loading} onPage={pager.setPage} />
        </>
      ) : feed.isLoading ? (
        <div className="grid grid-cols-2 gap-2.5">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="aspect-[3/4] rounded-[22px]" />)}</div>
      ) : feed.isError ? (
        <EmptyState icon={Package} title="Impossible de charger les produits" action={<button type="button" onClick={() => void feed.refetch()} className="bd-focus rounded-full bg-grad-pink-strong px-5 py-2.5 font-extrabold text-white">Réessayer</button>} />
      ) : products.length ? (
        <ul className={cn('grid grid-cols-2 gap-2.5 transition-opacity', feed.isFetching && !feed.isFetchingNextPage && 'opacity-60')}>
          {products.map((p) => (
            <ProductGridCard
              key={p.id}
              p={p}
              compact
              selecting={selecting}
              selected={selected.has(p.id)}
              onOpen={() => onOpen(p)}
              onToggle={() => toggleSel(p.id)}
              onLabels={() => setLabelTarget(productLabelTarget(p))}
            />
          ))}
          <li className="col-span-2" aria-hidden={!feed.hasNextPage}><InfiniteSentinel onReach={() => feed.hasNextPage && !feed.isFetchingNextPage && void feed.fetchNextPage()} disabled={!feed.hasNextPage} loading={feed.isFetchingNextPage} /></li>
        </ul>
      ) : (
        <EmptyState icon={Package} title={search || category || lot || stage || deposant || missing ? 'Aucun produit pour ces filtres' : 'Aucun produit pour le moment'}>
          {search ? `Rien ne correspond à « ${search} ».` : 'Ajoutez un produit ou créez un dépôt.'}
        </EmptyState>
      )}

      {!selecting ? (
        <Fab icon={Plus} label="Ajouter" onClick={onAdd} mobileOnly />
      ) : null}

      <BottomSheet open={picker === 'site'} onClose={() => setPicker(null)} title="Visibilité sur le site">
        <ul className="space-y-2">
          {([
            [null, 'Tous les produits'],
            ['yes', 'En ligne (publiés)'],
            ['no', 'Hors ligne (non publiés)'],
          ] as const).map(([v, label]) => (
            <li key={label}>
              <button
                type="button"
                onClick={() => (setSite(v), setPicker(null))}
                className={cn('bd-focus flex min-h-[52px] w-full items-center gap-3 rounded-2xl border px-4 font-extrabold', site === v ? 'border-bd-violet bg-bd-lilac/50' : 'border-bd-line/10')}
              >
                {label}
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>

      {/* Pickers */}
      <BottomSheet open={picker === 'category'} onClose={() => setPicker(null)} title="Catégorie">
        <InfinitePickerList<Category>
          feed={catFeed}
          placeholder="Rechercher une catégorie"
          search={pickerSearch}
          onSearch={setPickerSearch}
          selected={category?.id}
          toItem={(c) => ({ id: c.id, label: c.categoryName })}
          onPick={(it) => (setCategory({ id: it.id, label: it.label }), setPicker(null))}
        />
      </BottomSheet>
      <BottomSheet open={picker === 'stage'} onClose={() => setPicker(null)} title="Statut">
        <ul className="space-y-2">
          {(Object.keys(STAGE_META) as ProductStage[]).map((s) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => (setStage(s), setPicker(null))}
                className={cn('bd-focus flex min-h-[52px] w-full items-center gap-3 rounded-2xl border px-4 font-extrabold', stage === s ? 'border-bd-violet bg-bd-lilac/50' : 'border-bd-line/10')}
              >
                <span aria-hidden className={cn('h-3 w-3 rounded-full', STAGE_META[s].dot)} /> {STAGE_META[s].label}
              </button>
            </li>
          ))}
        </ul>
      </BottomSheet>
      <BottomSheet open={picker === 'deposant'} onClose={() => setPicker(null)} title="Déposant">
        <InfinitePickerList<CoClient>
          feed={depFeed}
          placeholder="Nom, téléphone ou N°"
          search={pickerSearch}
          onSearch={setPickerSearch}
          selected={deposant?.id}
          toItem={(d) => ({ id: d.id, label: `${d.firstName} ${d.lastName}`, hint: d.number ? `N° ${d.number}` : undefined })}
          onPick={(it) => (setDeposant({ id: it.id, label: it.label }), setPicker(null))}
        />
      </BottomSheet>

      {labelTarget ? <LabelPrintSheet open onClose={() => setLabelTarget(null)} {...labelTarget} /> : null}

      {/* Secondary actions */}
      <BottomSheet open={picker === 'actions'} onClose={() => setPicker(null)} title="Actions produits">
        <SheetSection title="Créer">
          <SheetAction icon={PackagePlus} label="Nouveau dépôt" hint="Enregistrer les articles d'un déposant" onClick={() => navigate('/depots/nouveau')} />
          <SheetAction icon={Plus} tone="violet" label="Ajouter un produit" hint="Produit acheté pour la boutique" onClick={() => (setPicker(null), onAdd())} />
        </SheetSection>
        <SheetSection title="Exporter et imprimer (filtres appliqués)">
          <div className="grid grid-cols-2 gap-2">
            <SheetTile icon={FileSpreadsheet} tone="green" label="Export Excel" loading={busy === 'xlsx'} onClick={() => void download('xlsx', exportPath('products', filterParams), 'produits.xlsx')} />
            <SheetTile icon={FileText} tone="pink" label="Liste en PDF" loading={busy === 'pdf'} onClick={() => void download('pdf', '/products/export/pdf', 'produits.pdf')} />
            <SheetTile icon={Download} label="Télécharger CSV" loading={busy === 'csv'} onClick={() => void download('csv', '/products/export/csv', 'produits.csv')} />
            <SheetTile icon={Barcode} label="Étiquettes code-barres à imprimer" onClick={() => (setPicker(null), setLabelTarget({ path: `/products/export/qr-cards/pdf${qs(filterParams)}`, filename: 'etiquettes-produits', subtitle: 'Tous les produits de la liste (filtres appliqués)' }))} />
          </div>
        </SheetSection>
      </BottomSheet>
    </div>
  );
}
