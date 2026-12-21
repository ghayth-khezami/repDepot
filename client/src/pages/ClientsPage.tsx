import { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Loader2, Mail, MapPin, Pencil, Phone, ShoppingBag, Trash2, UserPlus, Users } from 'lucide-react';
import {
  useCreateClientMutation,
  useDeleteClientMutation,
  useGetClientCommandHistoryQuery,
  useGetClientsFeedInfiniteQuery,
  useUpdateClientMutation,
} from '../store/api/clientApi';
import AddressMapSelector from '../components/AddressMapSelector';
import { exportPath } from '../components/ExcelButton';
import { useConfirmDialog } from '../components/ConfirmDialog';
import {
  BottomSheet,
  Button,
  EmptyState,
  Fab,
  FIT_AREA,
  FIT_PAGE,
  InfiniteSentinel,
  ListRow,
  PageHeader,
  Pager,
  PhoneField,
  SearchBar,
  SheetSection,
  Skeleton,
  TextField,
  useDesktopPager,
  useFitGrid,
  useIsDesktop,
  uniqueById,
} from '../components/ui';
import { ORDER_STATUS } from '../features/commands/CommandsList';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useSearchParamSeed } from '../hooks/useSearchParamSeed';
import { apiErrorMessage } from '../lib/apiError';
import { cn } from '../lib/cn';
import { downloadAuthed } from '../lib/download';
import { formatTnd, toMillimes } from '../lib/money';
import type { Client, PaginatedResponse } from '../types';

const fmtPhone = (p: string) => p.replace(/^(\d{2})(\d{3})(\d{3})$/, '$1 $2 $3');
const fmtDate = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const initials = (c: Client) => `${c.firstName[0] ?? ''}${c.lastName[0] ?? ''}`.toUpperCase();

/**
 * Clients (buyers): same layout as Déposants — search, Excel / PDF, glass rows, desktop pager or mobile infinite
 * scroll, one "Nouveau client" button. Tap a row for the details + order history sheet.
 */
export default function ClientsPage() {
  const [q, setQ] = useState('');
  useSearchParamSeed(setQ);
  const search = useDebouncedValue(q.trim());
  const feed = useGetClientsFeedInfiniteQuery({ search: search || undefined });
  const pages = (feed.data?.pages ?? []) as PaginatedResponse<Client>[];
  const rows = useMemo(() => uniqueById(pages.flatMap((p) => p.data)), [pages]);
  const total = pages[0]?.meta?.total;
  const isDesktop = useIsDesktop();
  const fit = useFitGrid({ cols: (w) => (w >= 980 ? 3 : w >= 640 ? 2 : 1), minRowHeight: 76, gap: 8 });
  const pager = useDesktopPager({
    items: rows,
    total,
    hasNextPage: !!feed.hasNextPage,
    isFetchingNextPage: feed.isFetchingNextPage,
    fetchNextPage: () => void feed.fetchNextPage(),
    pageSize: fit.pageSize,
    resetKey: search,
  });
  const visible = isDesktop ? pager.pageItems : rows;

  const [viewId, setViewId] = useState<string | null>(null);
  const viewClient = rows.find((r) => r.id === viewId) ?? null;
  /** null = closed, 'new' = create, Client = edit. */
  const [form, setForm] = useState<Client | 'new' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { showToast } = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const [deleteClient] = useDeleteClientMutation();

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

  const remove = (c: Client) =>
    confirm({
      title: 'Supprimer le client',
      message: `Supprimer ${c.firstName} ${c.lastName} ? Cette action est définitive.`,
      confirmLabel: 'Supprimer',
      onConfirm: async () => {
        try {
          await deleteClient(c.id).unwrap();
          setViewId(null);
          showToast('Client supprimé', 'success');
        } catch (e) {
          showToast(apiErrorMessage(e, 'Suppression impossible'), 'error');
        }
      },
    });

  return (
    <div className={cn('bd-ui w-full pb-24', FIT_PAGE)}>
      <PageHeader
        eyebrow="Boutique"
        title="Clients"
        subtitle="Les acheteurs et leurs commandes"
        actions={
          isDesktop ? (
            <div className="flex flex-[2.6] items-center gap-2">
              <SearchBar value={q} onChange={setQ} placeholder="Nom, email ou téléphone" className="min-w-0 flex-1" />
              <button type="button" onClick={() => setForm('new')} className="bd-focus inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-2xl bg-grad-pink-strong px-5 font-extrabold text-white shadow-glow-pink">
                <UserPlus size={18} aria-hidden /> Nouveau client
              </button>
            </div>
          ) : undefined
        }
      />

      {isDesktop ? null : <SearchBar value={q} onChange={setQ} placeholder="Nom, email ou téléphone" />}

      <div className="mb-2 mt-4 flex items-center justify-between gap-2 md:mt-0 md:shrink-0">
        <p className="text-sm font-bold text-bd-muted tabular-nums">{total != null ? `${total} client${total > 1 ? 's' : ''}` : ' '}</p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy === 'xlsx'}
            onClick={() => void download('xlsx', exportPath('clients', { search }), 'clients.xlsx')}
            className="bd-focus inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-bd-success-bg px-3 text-sm font-extrabold text-bd-success disabled:opacity-60"
          >
            <FileSpreadsheet size={16} aria-hidden /> Excel
          </button>
          <button
            type="button"
            disabled={busy === 'pdf'}
            onClick={() => void download('pdf', '/clients/export/pdf', 'clients.pdf')}
            className="bd-focus inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-bd-blush px-3 text-sm font-extrabold text-bd-pink-strong disabled:opacity-60"
          >
            <FileText size={16} aria-hidden /> PDF
          </button>
        </div>
      </div>

      {isDesktop ? (
        <>
          <div ref={fit.ref} className={FIT_AREA}>
            {feed.isLoading || (pager.loading && !pager.pageItems.length) ? (
              <div className="grid" style={fit.style}>{Array.from({ length: fit.pageSize }, (_, i) => <Skeleton key={i} className="h-full" />)}</div>
            ) : rows.length ? (
              <ul className={cn('grid transition-opacity', feed.isFetching && !feed.isFetchingNextPage && 'opacity-60')} style={fit.style}>
          {visible.map((c) => (
            <ListRow
              key={c.id}
              onClick={() => setViewId(c.id)}
              thumb={<span className="text-base font-black text-bd-violet-strong">{initials(c)}</span>}
              title={`${c.firstName} ${c.lastName}`}
              subtitle={
                <>
                  <span className="tabular-nums">{fmtPhone(c.phoneNumber)}</span>
                  <span className="min-w-0 max-w-full truncate before:mr-1.5 before:content-['·']">{c.email}</span>
                </>
              }
              trailing={
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setForm(c)}
                    aria-label={`Modifier ${c.firstName}`}
                    title="Modifier"
                    className="bd-focus flex h-10 w-10 items-center justify-center rounded-xl bg-bd-lilac/60 text-bd-violet-strong active:scale-90"
                  >
                    <Pencil size={17} aria-hidden />
                  </button>
                </div>
              }
            />
          ))}
              </ul>
            ) : (
        <EmptyState icon={Users} title={search ? 'Aucun client trouvé' : 'Aucun client pour le moment'}>
          {search ? `Rien ne correspond à « ${search} ».` : 'Les clients sont créés avec leurs commandes, ou ajoutez-en un ici.'}
        </EmptyState>
            )}
          </div>
          <Pager className="shrink-0" page={pager.page} totalPages={pager.totalPages} total={pager.total} pageSize={pager.pageSize} loading={pager.loading} onPage={pager.setPage} />
        </>
      ) : feed.isLoading ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px]" />)}</div>
      ) : rows.length ? (
        <ul className={cn('grid grid-cols-1 gap-2 transition-opacity', feed.isFetching && !feed.isFetchingNextPage && 'opacity-60')}>
          {visible.map((c) => (
            <ListRow
              key={c.id}
              onClick={() => setViewId(c.id)}
              thumb={<span className="text-base font-black text-bd-violet-strong">{initials(c)}</span>}
              title={`${c.firstName} ${c.lastName}`}
              subtitle={
                <>
                  <span className="tabular-nums">{fmtPhone(c.phoneNumber)}</span>
                  <span className="min-w-0 max-w-full truncate before:mr-1.5 before:content-['·']">{c.email}</span>
                </>
              }
              trailing={
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setForm(c)}
                    aria-label={`Modifier ${c.firstName}`}
                    title="Modifier"
                    className="bd-focus flex h-10 w-10 items-center justify-center rounded-xl bg-bd-lilac/60 text-bd-violet-strong active:scale-90"
                  >
                    <Pencil size={17} aria-hidden />
                  </button>
                </div>
              }
            />
          ))}
          <li className="list-none">
            <InfiniteSentinel onReach={() => feed.hasNextPage && !feed.isFetchingNextPage && void feed.fetchNextPage()} disabled={!feed.hasNextPage} loading={feed.isFetchingNextPage} />
          </li>
        </ul>
      ) : (
        <EmptyState icon={Users} title={search ? 'Aucun client trouvé' : 'Aucun client pour le moment'}>
          {search ? `Rien ne correspond à « ${search} ».` : 'Les clients sont créés avec leurs commandes, ou ajoutez-en un ici.'}
        </EmptyState>
      )}

      <Fab icon={UserPlus} label="Nouveau client" onClick={() => setForm('new')} mobileOnly />

      {viewClient ? (
        <ClientSheet
          client={viewClient}
          onClose={() => setViewId(null)}
          onEdit={() => setForm(viewClient)}
          onDelete={() => remove(viewClient)}
        />
      ) : null}
      {form ? <ClientFormSheet key={form === 'new' ? 'new' : form.id} client={form === 'new' ? null : form} onClose={() => setForm(null)} /> : null}
      {dialog}
    </div>
  );
}

/* ───────────────────────── Details + order history ───────────────────────── */

function ClientSheet({ client, onClose, onEdit, onDelete }: { client: Client; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const { data: history, isLoading } = useGetClientCommandHistoryQuery(client.id);
  const spent = (history ?? []).filter((c) => c.status !== 'CANCELLED').reduce((s, c) => s + (c.PrixVente || 0), 0);

  return (
    <BottomSheet open onClose={onClose} title={`${client.firstName} ${client.lastName}`} wide>
      <div className="mb-4 flex items-center gap-3 rounded-2xl bd-glass border p-3">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-bd-lilac/70 text-lg font-black text-bd-violet-strong">{initials(client)}</span>
        <div className="min-w-0 flex-1 space-y-1 text-sm font-semibold text-bd-ink">
          <a href={`tel:${client.phoneNumber}`} className="flex items-center gap-2 tabular-nums hover:text-bd-pink-strong">
            <Phone size={15} className="text-bd-muted" aria-hidden /> +216 {fmtPhone(client.phoneNumber)}
          </a>
          <a href={`mailto:${client.email}`} className="flex items-center gap-2 truncate hover:text-bd-pink-strong">
            <Mail size={15} className="shrink-0 text-bd-muted" aria-hidden /> <span className="truncate">{client.email}</span>
          </a>
          <p className="flex items-start gap-2">
            <MapPin size={15} className="mt-0.5 shrink-0 text-bd-muted" aria-hidden /> <span className="line-clamp-2">{client.address || '—'}</span>
          </p>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bd-glass border p-3">
          <p className="text-[11px] font-black uppercase tracking-wide text-bd-muted">Commandes</p>
          <p className="text-xl font-black tabular-nums text-bd-ink">{isLoading ? '…' : history?.length ?? 0}</p>
        </div>
        <div className="rounded-2xl bd-glass border p-3">
          <p className="text-[11px] font-black uppercase tracking-wide text-bd-muted">Total acheté</p>
          <p className="text-xl font-black tabular-nums text-bd-ink">{isLoading ? '…' : formatTnd(toMillimes(spent))}</p>
        </div>
      </div>

      <SheetSection title="Historique des commandes">
        {isLoading ? (
          <div className="space-y-2">{[0, 1].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        ) : !history?.length ? (
          <EmptyState icon={ShoppingBag} title="Aucune commande">Ce client n'a encore rien commandé.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {history.map((cmd) => {
              const st = ORDER_STATUS[cmd.status as keyof typeof ORDER_STATUS] ?? ORDER_STATUS.NOT_DELIVERED;
              return (
                <li key={cmd.id} className="rounded-2xl border border-bd-line/10 bg-bd-surface p-3 shadow-card">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold text-bd-ink">
                      {fmtDate(cmd.createdAt)} <span className="font-bold text-bd-muted">· #{cmd.id.slice(0, 6)}</span>
                    </p>
                    <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-extrabold', st.chip)}>{st.label}</span>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {cmd.products.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate font-semibold text-bd-ink">{p.productName}</span>
                        <span className="shrink-0 font-black tabular-nums text-bd-ink">{formatTnd(toMillimes(p.PrixVente))}</span>
                      </li>
                    ))}
                  </ul>
                  {cmd.adresseLivraison ? <p className="mt-2 truncate text-xs font-semibold text-bd-muted">{cmd.adresseLivraison}</p> : null}
                </li>
              );
            })}
          </ul>
        )}
      </SheetSection>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onDelete} className="text-bd-danger">
          <Trash2 size={16} aria-hidden /> Supprimer
        </Button>
        <Button variant="violet" onClick={onEdit}>
          <Pencil size={16} aria-hidden /> Modifier
        </Button>
      </div>
    </BottomSheet>
  );
}

/* ───────────────────────── Create / edit ───────────────────────── */

function ClientFormSheet({ client, onClose }: { client: Client | null; onClose: () => void }) {
  const [firstName, setFirstName] = useState(client?.firstName ?? '');
  const [lastName, setLastName] = useState(client?.lastName ?? '');
  const [email, setEmail] = useState(client?.email ?? '');
  const [phone, setPhone] = useState(client?.phoneNumber ?? '');
  const [address, setAddress] = useState(client?.address ?? '');
  const [createClient, { isLoading: creating }] = useCreateClientMutation();
  const [updateClient, { isLoading: updating }] = useUpdateClientMutation();
  const saving = creating || updating;
  const { showToast } = useToast();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phone.length !== 8) return showToast('Le téléphone doit contenir 8 chiffres', 'warning');
    if (!address.trim()) return showToast("Indiquez l'adresse du client", 'warning');
    const data = { firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), phoneNumber: phone, address: address.trim() };
    try {
      if (client) await updateClient({ id: client.id, data }).unwrap();
      else await createClient(data).unwrap();
      showToast(client ? 'Client modifié' : 'Client créé', 'success');
      onClose();
    } catch (err) {
      showToast(apiErrorMessage(err, "Erreur lors de l'enregistrement"), 'error');
    }
  };

  return (
    <BottomSheet open onClose={onClose} title={client ? 'Modifier le client' : 'Nouveau client'} wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Prénom" required value={firstName} onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" />
          <TextField label="Nom" required value={lastName} onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" />
        </div>
        <PhoneField label="Téléphone" required value={phone} onChange={setPhone} />
        <TextField label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        <AddressMapSelector value={address} onChange={setAddress} />
        <div className="grid grid-cols-2 gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
            {client ? 'Enregistrer' : 'Créer le client'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
}
