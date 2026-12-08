import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Check, ChevronDown, Clock3, RotateCcw, ShoppingBag, Store, Truck } from 'lucide-react';
import { useCreateSurPlaceCommandMutation } from '../../store/api/commandApi';
import { store } from '../../store/store';
import { productApi, useChangeLifecycleMutation, type NotifySummary, type ProductStage } from '../../store/api/productApi';
import { todayIso } from './SoldDateEditor';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../lib/apiError';
import { cn } from '../../lib/cn';
import { BottomSheet } from '../../components/ui';

export const STAGE_META: Record<ProductStage, { label: string; chip: string; dot: string; hint: string }> = {
  EN_VENTE: { label: 'En vente', chip: 'bg-bd-blush text-bd-pink-strong', dot: 'bg-bd-pink', hint: 'Visible en boutique' },
  VENDU: { label: 'Vendu', chip: 'bg-bd-success-bg text-bd-success', dot: 'bg-bd-success', hint: 'Puis : commande ou achat sur place (le déposant est prévenu)' },
  PAYE: { label: 'Payé', chip: 'bg-violet-100 text-bd-violet-strong dark:bg-violet-500/20', dot: 'bg-bd-violet', hint: 'Paiement prêt — déposant prévenu' },
  RETIRE: { label: 'Retiré', chip: 'bg-gray-100 text-gray-700 dark:bg-white/10 dark:text-gray-200', dot: 'bg-gray-400', hint: 'Rendu au déposant' },
};

/** Same rules as the API (server/src/product/lifecycle.ts). */
export function canGo(from: ProductStage, to: ProductStage, isDepot: boolean) {
  if (from === to) return false;
  if (to === 'PAYE' && !isDepot) return false;
  return (from === 'EN_VENTE' && to === 'VENDU') || (from === 'VENDU' && to === 'PAYE') || (from === 'EN_VENTE' && to === 'RETIRE') || to === 'EN_VENTE';
}

export function stageFrom(p: { status?: string | null; payoutStatus?: string | null; stage?: string | null }): ProductStage {
  if (p.stage) return p.stage as ProductStage;
  if (p.status === 'VENDU') return p.payoutStatus === 'PAYE' ? 'PAYE' : 'VENDU';
  if (p.status === 'RETIRE') return 'RETIRE';
  return 'EN_VENTE';
}

export function notifyMessage(n: NotifySummary | null | undefined) {
  if (!n) return null;
  if (n.sent > 0) return `Déposant notifié ✅ (${n.channels.join(' + ')})`;
  if (n.failed > 0) return `Notification échouée : ${n.errors[0] ?? 'erreur inconnue'}`;
  return 'Statut enregistré — aucun canal pour prévenir le déposant (ni alerte app, ni email).';
}

/* Commits 5 s after the tap, unless "Annuler" — survives leaving the screen. */
const pendingCommits = new Map<string, number>();

export function scheduleStage(
  id: string,
  from: ProductStage,
  to: ProductStage,
  ui: { showToast: ReturnType<typeof useToast>['showToast']; onRollback: () => void; onDone?: () => void },
) {
  window.clearTimeout(pendingCommits.get(id));
  const commit = async () => {
    pendingCommits.delete(id);
    try {
      const res = await store.dispatch(productApi.endpoints.changeLifecycle.initiate({ id, to })).unwrap();
      const msg = to === 'VENDU' ? 'Vendu enregistré · le déposant sera prévenu dès que la commande est créée' : notifyMessage(res.notification);
      if (msg) ui.showToast(msg, res.notification && res.notification.failed > 0 && res.notification.sent === 0 ? 'error' : 'success', 6000);
      ui.onDone?.();
    } catch (e) {
      ui.onRollback();
      ui.showToast(apiErrorMessage(e, 'Changement de statut impossible.'), 'error', 6000);
    }
  };
  pendingCommits.set(id, window.setTimeout(() => void commit(), 5000));
  ui.showToast(`${STAGE_META[from].label} → ${STAGE_META[to].label}`, 'info', 5000, {
    label: 'Annuler',
    onClick: () => {
      window.clearTimeout(pendingCommits.get(id));
      pendingCommits.delete(id);
      ui.onRollback();
    },
  });
}

/**
 * Status chip → bottom sheet picker (2 taps). Optimistic, 5 s undo, rollback on error,
 * confirmation before putting a sold/paid article back on sale.
 */
export default function StageControl({
  productId,
  stage,
  isDepot,
  size = 'md',
  onChanged,
  variant = 'chip',
  inOrder,
}: {
  productId: string;
  stage: ProductStage;
  isDepot: boolean;
  size?: 'sm' | 'md';
  onChanged?: (s: ProductStage) => void;
  /** "action": one big button for the next step (Marquer comme vendu → Marquer comme payé). */
  variant?: 'chip' | 'action';
  /** Already part of an order? If not, "Vendu" and "Payé" both ask for the order (commande / sur place). */
  inOrder?: boolean;
}) {
  const [local, setLocal] = useState<ProductStage | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  /**
   * Sale popup, every time an article becomes « Vendu » (also after a reset to « En vente »):
   * sale date (not only today) + how it sold — in the shop, in a customer order, or just « Vendu ».
   * `sell`: the article is still « En vente » (the popup does the change); `order`: already Payé, only the order is missing.
   */
  const [sale, setSale] = useState<null | 'sell' | 'order'>(null);
  const [saleDate, setSaleDate] = useState(todayIso);
  const [createSurPlace, { isLoading: creatingSale }] = useCreateSurPlaceCommandMutation();
  const [changeLifecycle, { isLoading: marking }] = useChangeLifecycleMutation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const current = local ?? stage;
  const meta = STAGE_META[current];

  const pick = (to: ProductStage) => {
    if (to === 'VENDU' && current === 'EN_VENTE') {
      setOpen(false);
      setSaleDate(todayIso());
      setSale('sell');
      return;
    }
    if (to === 'EN_VENTE' && (current === 'VENDU' || current === 'PAYE') && !confirmReset) {
      setConfirmReset(true);
      return;
    }
    const from = current;
    setOpen(false);
    setConfirmReset(false);
    setLocal(to);
    onChanged?.(to);
    scheduleStage(productId, from, to, {
      showToast,
      onRollback: () => {
        setLocal(from);
        onChanged?.(from);
      },
      onDone: () => setLocal(null),
    });
    // « Payé » without an order yet: ask how it was sold (in the shop / customer order).
    if (to === 'PAYE' && !inOrder) {
      setSaleDate(todayIso());
      setSale('order');
    }
  };

  const sold = () => {
    setLocal('VENDU');
    onChanged?.('VENDU');
  };
  const dateLabel = () => new Date(`${saleDate}T12:00:00`).toLocaleDateString('fr-FR');

  /** In the shop: « Client sur place » order, delivered, dated with the chosen day (it also marks the article sold). */
  const sellInShop = async () => {
    try {
      await createSurPlace({ productIds: [productId], date: saleDate }).unwrap();
      if (sale === 'sell') sold();
      showToast(`Vendu en boutique le ${dateLabel()} · commande créée`, 'success');
      setSale(null);
    } catch (e) {
      showToast(apiErrorMessage(e, 'Création de la vente impossible'), 'error', 6000);
    }
  };

  /** Mark « Vendu » on the chosen day (the order, if any, is made after). */
  const markSold = async () => {
    const res = await changeLifecycle({ id: productId, to: 'VENDU', soldAt: saleDate }).unwrap();
    sold();
    return res;
  };

  const sellWithOrder = async () => {
    try {
      if (sale === 'sell') await markSold();
      setSale(null);
      navigate(`/commands?productId=${productId}&date=${saleDate}`);
    } catch (e) {
      showToast(apiErrorMessage(e, 'Changement de statut impossible.'), 'error', 6000);
    }
  };

  const onlySold = async () => {
    try {
      await markSold();
      showToast(`Vendu le ${dateLabel()}`, 'success');
      setSale(null);
    } catch (e) {
      showToast(apiErrorMessage(e, 'Changement de statut impossible.'), 'error', 6000);
    }
  };
  const busy = creatingSale || marking;

  const options: ProductStage[] = isDepot ? ['EN_VENTE', 'VENDU', 'PAYE', 'RETIRE'] : ['EN_VENTE', 'VENDU', 'RETIRE'];

  const nextAction: { to: ProductStage; label: string; icon: typeof Check } | null =
    current === 'EN_VENTE' ? { to: 'VENDU', label: 'Marquer comme vendu', icon: ShoppingBag } : current === 'VENDU' && isDepot ? { to: 'PAYE', label: 'Marquer comme payé', icon: Check } : null;

  return (
    <>
      {variant === 'action' ? (
        nextAction ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              pick(nextAction.to);
            }}
            className={cn(
              'bd-focus inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-extrabold text-white transition active:scale-[0.98]',
              nextAction.to === 'VENDU' ? 'bg-grad-green-strong shadow-[0_10px_24px_rgba(22,163,74,0.3)]' : 'bg-grad-violet-strong shadow-glow-violet',
            )}
          >
            <nextAction.icon size={18} aria-hidden /> {nextAction.label}
          </button>
        ) : (
          <span className={cn('inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-extrabold', meta.chip)}>
            <Check size={16} aria-hidden /> {meta.label}
          </span>
        )
      ) : (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        aria-label={`Statut : ${meta.label}. Changer`}
        className={cn(
          'bd-focus inline-flex shrink-0 items-center gap-1.5 rounded-full font-extrabold transition active:scale-95',
          size === 'sm' ? 'min-h-[32px] px-2.5 text-xs' : 'min-h-[40px] px-3.5 text-sm',
          meta.chip,
        )}
      >
        <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
        {meta.label}
        <ChevronDown size={size === 'sm' ? 12 : 14} aria-hidden />
      </button>
      )}
      <BottomSheet
        open={open}
        onClose={() => {
          setOpen(false);
          setConfirmReset(false);
        }}
        title={confirmReset ? 'Remettre en vente ?' : "Statut de l'article"}
      >
        {confirmReset ? (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-bd-muted">
              L'article redevient disponible en boutique. La date de vente{current === 'PAYE' ? ' et le paiement' : ''} seront effacés.
            </p>
            <button type="button" onClick={() => pick('EN_VENTE')} className="bd-focus flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-grad-pink-strong font-extrabold text-white">
              <RotateCcw size={18} aria-hidden /> Oui, remettre en vente
            </button>
            <button type="button" onClick={() => setConfirmReset(false)} className="bd-focus min-h-[48px] w-full rounded-2xl font-extrabold text-bd-ink">
              Annuler
            </button>
          </div>
        ) : (
          <ul className="space-y-2">
            {options.map((s) => {
              const allowed = s === current || canGo(current, s, isDepot);
              const m = STAGE_META[s];
              return (
                <li key={s}>
                  <button
                    type="button"
                    disabled={!allowed || s === current}
                    onClick={() => pick(s)}
                    className={cn(
                      'bd-focus flex min-h-[56px] w-full items-center gap-3 rounded-2xl border px-4 text-left transition',
                      s === current ? 'border-bd-violet bg-bd-lilac/50' : 'border-bd-line/10 hover:bg-bd-bg',
                      !allowed && 'opacity-40',
                    )}
                  >
                    <span aria-hidden className={cn('h-3 w-3 shrink-0 rounded-full', m.dot)} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-extrabold text-bd-ink">{m.label}</span>
                      <span className="block text-xs font-semibold text-bd-muted">{allowed || s === current ? m.hint : 'Étape suivante uniquement : En vente → Vendu → Payé'}</span>
                    </span>
                    {s === current ? <Check size={18} className="text-bd-violet" aria-hidden /> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </BottomSheet>

      <BottomSheet open={sale !== null} onClose={() => !busy && setSale(null)} title={sale === 'order' ? 'Article payé ✅ Et la vente ?' : 'Article vendu 🎉'}>
        <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
          <div className="bd-glass rounded-2xl border p-3">
            <label htmlFor={`sale-date-${productId}`} className="mb-1.5 flex items-center gap-2 text-sm font-extrabold text-bd-ink">
              <CalendarDays size={18} className="text-bd-violet" aria-hidden /> Date de la vente
            </label>
            <input
              id={`sale-date-${productId}`}
              type="date"
              data-dictation="off"
              value={saleDate}
              max={todayIso()}
              onChange={(e) => setSaleDate(e.target.value)}
              className="bd-input"
            />
            <p className="mt-1.5 text-xs font-semibold text-bd-muted">Aujourd'hui par défaut — choisissez le vrai jour de la vente.</p>
          </div>

          <button
            type="button"
            disabled={busy || !saleDate}
            onClick={() => void sellInShop()}
            className="bd-focus bd-active flex min-h-[64px] w-full items-center gap-3 rounded-2xl px-4 text-left active:scale-[0.99] disabled:opacity-60"
          >
            <Store size={22} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-extrabold">{creatingSale ? 'Création…' : 'Vendu en boutique'}</span>
              <span className="block text-xs font-semibold text-white/85">Client sur place · commande créée et livrée</span>
            </span>
          </button>

          <button
            type="button"
            disabled={busy || !saleDate}
            onClick={() => void sellWithOrder()}
            className="bd-focus flex min-h-[64px] w-full items-center gap-3 rounded-2xl bg-grad-pink-strong px-4 text-left text-white shadow-glow-pink active:scale-[0.99] disabled:opacity-60"
          >
            <Truck size={22} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-extrabold">Commande avec un client</span>
              <span className="block text-xs font-semibold text-white/85">Client, adresse et livraison · datée du jour choisi</span>
            </span>
          </button>

          {sale === 'sell' ? (
            <button
              type="button"
              disabled={busy || !saleDate}
              onClick={() => void onlySold()}
              className="bd-focus bd-glass flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border font-extrabold text-bd-ink disabled:opacity-60"
            >
              <ShoppingBag size={18} className="text-bd-violet" aria-hidden /> {marking ? 'Enregistrement…' : 'Marquer vendu seulement'}
            </button>
          ) : (
            <button type="button" onClick={() => setSale(null)} className="bd-focus flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl font-extrabold text-bd-muted">
              <Clock3 size={16} aria-hidden /> Plus tard
            </button>
          )}
        </div>
      </BottomSheet>
    </>
  );
}
