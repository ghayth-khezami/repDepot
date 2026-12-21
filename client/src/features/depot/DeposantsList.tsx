import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Plus, UserPlus, Users } from 'lucide-react';
import PersonIllustration from '../../components/PersonIllustration';
import { useGetCoClientsFeedInfiniteQuery } from '../../store/api/coClientApi';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useSearchParamSeed } from '../../hooks/useSearchParamSeed';
import { useToast } from '../../context/ToastContext';
import { downloadAuthed } from '../../lib/download';
import { cn } from '../../lib/cn';
import { exportPath } from '../../components/ExcelButton';
import { EmptyState, Fab, FIT_AREA, FIT_PAGE, InfiniteSentinel, ListRow, PageHeader, Pager, SearchBar, SegmentedFilter, Skeleton, useDesktopPager, useFitGrid, useIsDesktop, uniqueById } from '../../components/ui';
import type { DeposantSummary } from '../../store/api/depotApi';
import type { CoClient } from '../../types';
import DeposantSuivi from './DeposantSuivi';
import DepotChoiceSheet from './DepotChoiceSheet';

type Row = CoClient & { _count?: { products: number; depositRequests: number } };
type Seg = 'all' | 'with' | 'without';

const fmtPhone = (p: string) => p.replace(/^(\d{2})(\d{3})(\d{3})$/, '$1 $2 $3');

/**
 * Déposants (first screen of "Dépôt"): search, Tous / Avec articles / Sans article, Excel + PDF,
 * compact rows (tap = suivi, + = new dépôt for that person), infinite scroll, one "Nouveau déposant" button.
 */
export default function DeposantsList({ onPick, onNew, onDictate }: { onPick: (d: DeposantSummary) => void; onNew: () => void; onDictate: () => void }) {
  const [q, setQ] = useState('');
  useSearchParamSeed(setQ);
  const search = useDebouncedValue(q.trim());
  const [seg, setSeg] = useState<Seg>('all');
  const [suiviId, setSuiviId] = useState<string | null>(null);
  /** "+" → new contract or add to an existing one. */
  const [choice, setChoice] = useState<Row | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { showToast } = useToast();
  const feed = useGetCoClientsFeedInfiniteQuery({ search: search || undefined, articles: seg });
  const pages = feed.data?.pages ?? [];
  const rows = useMemo(() => uniqueById(pages.flatMap((p) => p.data) as Row[]), [pages]);
  const meta = pages[0]?.meta;
  const isDesktop = useIsDesktop();
  // Desktop: 20 per page (4 × 5 on wide screens, 2 × 10 otherwise), cards sized to fill the screen, no page scroll.
  const fit = useFitGrid({ cols: (w) => (w >= 1000 ? 4 : 2), items: 20, gap: 8 });
  const pager = useDesktopPager({
    items: rows,
    total: meta?.total,
    hasNextPage: !!feed.hasNextPage,
    isFetchingNextPage: feed.isFetchingNextPage,
    fetchNextPage: () => void feed.fetchNextPage(),
    pageSize: fit.pageSize,
    resetKey: `${search}|${seg}`,
  });
  const visible = isDesktop ? pager.pageItems : rows;

  const pick = (r: Row) =>
    onPick({
      id: r.id,
      number: r.number ?? 0,
      firstName: r.firstName,
      lastName: r.lastName,
      phone: r.phoneNumber,
      gender: r.gender ?? null,
      productsCount: r._count?.products ?? 0,
      contractsCount: r._count?.depositRequests ?? 0,
    });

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

  return (
    <div className={cn('bd-ui w-full pb-24', FIT_PAGE)}>
      {suiviId ? <DeposantSuivi id={suiviId} onClose={() => setSuiviId(null)} /> : null}
      <PageHeader
        eyebrow="Dépôt-vente"
        title="Déposants"
        onDictate={onDictate}
        actions={
          isDesktop ? (
            <div className="flex flex-[2.6] items-center gap-2">
              <SearchBar value={q} onChange={setQ} placeholder="Nom, téléphone, email ou RIB" className="min-w-0 flex-1" />
              <button type="button" onClick={onNew} className="bd-focus inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-2xl bg-grad-pink-strong px-5 font-extrabold text-white shadow-glow-pink">
                <UserPlus size={18} aria-hidden /> Nouveau déposant
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="space-y-3 md:flex md:shrink-0 md:items-center md:gap-3 md:space-y-0">
        {isDesktop ? null : <SearchBar value={q} onChange={setQ} placeholder="Nom, téléphone, email ou RIB" />}
        <div className="md:w-[460px] md:shrink-0">
        <SegmentedFilter<Seg>
          label="Filtrer les déposants"
          value={seg}
          onChange={setSeg}
          options={[
            { value: 'all', label: 'Tous', count: meta?.counts?.all },
            { value: 'with', label: 'Avec articles', count: meta?.counts?.with },
            { value: 'without', label: 'Sans article', count: meta?.counts?.without },
          ]}
        />
        </div>
      <div className="mb-2 mt-4 flex items-center justify-between gap-2 md:my-0 md:flex-1 md:justify-end md:gap-3">
        <p className="text-sm font-bold text-bd-muted tabular-nums">{meta ? `${meta.total} déposant${meta.total > 1 ? 's' : ''}` : ' '}</p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy === 'xlsx'}
            onClick={() => void download('xlsx', exportPath('co-clients', { search }), 'deposants.xlsx')}
            className="bd-focus inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-bd-success-bg px-3 text-sm font-extrabold text-bd-success disabled:opacity-60"
          >
            <FileSpreadsheet size={16} aria-hidden /> Excel
          </button>
          <button
            type="button"
            disabled={busy === 'pdf'}
            onClick={() => void download('pdf', '/co-clients/export/pdf', 'deposants.pdf')}
            className="bd-focus inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-bd-blush px-3 text-sm font-extrabold text-bd-pink-strong disabled:opacity-60"
          >
            <FileText size={16} aria-hidden /> PDF
          </button>
        </div>
      </div>
      </div>

      {isDesktop ? (
        <>
          <div ref={fit.ref} className={cn('md:mt-3', FIT_AREA)}>
            {feed.isLoading || (pager.loading && !pager.pageItems.length) ? (
              <div className="grid" style={fit.style}>{Array.from({ length: fit.pageSize }, (_, i) => <Skeleton key={i} className="h-full" />)}</div>
            ) : rows.length ? (
              <ul className={cn('grid content-start transition-opacity', feed.isFetching && !feed.isFetchingNextPage && 'opacity-60')} style={fit.style}>
          {visible.map((r) => {
            const n = r._count?.products ?? 0;
            return (
              <ListRow
                key={r.id}
                onClick={() => setSuiviId(r.id)}
                thumb={<PersonIllustration gender={r.gender} size={48} />}
                title={`${r.firstName} ${r.lastName}`}
                subtitle={<span className="tabular-nums">{r.number ? `N° ${r.number} · ` : ''}{fmtPhone(r.phoneNumber)}</span>}
                trailing={
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={cn('rounded-full px-2.5 py-1 text-xs font-extrabold', n ? 'bg-violet-100 text-bd-violet-strong dark:bg-violet-500/20' : 'bg-bd-bg text-bd-muted')}>
                      {n ? `${n} art.` : 'Aucun'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setChoice(r)}
                      aria-label={`Nouveau dépôt pour ${r.firstName}`}
                      title="Nouveau dépôt"
                      className="bd-focus flex h-11 w-11 items-center justify-center rounded-xl bg-grad-pink-strong text-white shadow-glow-pink active:scale-90"
                    >
                      <Plus size={22} strokeWidth={2.6} aria-hidden />
                    </button>
                  </div>
                }
              />
            );
          })}
              </ul>
            ) : (
        <EmptyState icon={Users} title={search ? 'Aucun déposant trouvé' : seg === 'without' ? 'Tous les déposants ont des articles' : 'Aucun déposant pour le moment'}>
          {search ? `Rien ne correspond à « ${search} ».` : 'Créez-le en 3 champs, ou dictez-le avec ✦ Dicter.'}
        </EmptyState>
            )}
          </div>
          <Pager className="shrink-0" page={pager.page} totalPages={pager.totalPages} total={pager.total} pageSize={pager.pageSize} loading={pager.loading} onPage={pager.setPage} />
        </>
      ) : feed.isLoading ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px]" />)}</div>
      ) : rows.length ? (
        <ul className={cn('grid grid-cols-1 gap-2 transition-opacity', feed.isFetching && !feed.isFetchingNextPage && 'opacity-60')}>
          {visible.map((r) => {
            const n = r._count?.products ?? 0;
            return (
              <ListRow
                key={r.id}
                onClick={() => setSuiviId(r.id)}
                thumb={<PersonIllustration gender={r.gender} size={48} />}
                title={`${r.firstName} ${r.lastName}`}
                subtitle={<span className="tabular-nums">{r.number ? `N° ${r.number} · ` : ''}{fmtPhone(r.phoneNumber)}</span>}
                trailing={
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={cn('rounded-full px-2.5 py-1 text-xs font-extrabold', n ? 'bg-violet-100 text-bd-violet-strong dark:bg-violet-500/20' : 'bg-bd-bg text-bd-muted')}>
                      {n ? `${n} art.` : 'Aucun'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setChoice(r)}
                      aria-label={`Nouveau dépôt pour ${r.firstName}`}
                      title="Nouveau dépôt"
                      className="bd-focus flex h-11 w-11 items-center justify-center rounded-xl bg-grad-pink-strong text-white shadow-glow-pink active:scale-90"
                    >
                      <Plus size={22} strokeWidth={2.6} aria-hidden />
                    </button>
                  </div>
                }
              />
            );
          })}
          <li className="list-none">
            <InfiniteSentinel onReach={() => feed.hasNextPage && !feed.isFetchingNextPage && void feed.fetchNextPage()} disabled={!feed.hasNextPage} loading={feed.isFetchingNextPage} />
          </li>
        </ul>
      ) : (
        <EmptyState icon={Users} title={search ? 'Aucun déposant trouvé' : seg === 'without' ? 'Tous les déposants ont des articles' : 'Aucun déposant pour le moment'}>
          {search ? `Rien ne correspond à « ${search} ».` : 'Créez-le en 3 champs, ou dictez-le avec ✦ Dicter.'}
        </EmptyState>
      )}

      <Fab icon={UserPlus} label="Nouveau déposant" onClick={onNew} mobileOnly />
      {choice ? (
        <DepotChoiceSheet
          deposantId={choice.id}
          name={`${choice.firstName} ${choice.lastName}`}
          open
          onClose={() => setChoice(null)}
          onNewContract={() => pick(choice)}
        />
      ) : null}
    </div>
  );
}
