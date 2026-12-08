import { useState } from 'react';
import { CheckCircle2, ChevronRight, X } from 'lucide-react';
import { useGetProductsTodoQuery } from '../../store/api/productApi';
import { MISSING_META, type MissingKey } from './missing';
import { cn } from '../../lib/cn';

const HIDE_KEY = 'bd-products-todo-hidden';

/**
 * « À compléter » guide at the top of Produits: how many products for sale have no photo, no
 * surcharge, no sub-category. Each count filters the list on those products.
 */
export default function ProductsTodoGuide({ active, onPick, inline }: { active: MissingKey | null; onPick: (k: MissingKey | null) => void; /** Desktop: one slim line (the list keeps the space). */ inline?: boolean }) {
  const { data } = useGetProductsTodoQuery();
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(HIDE_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (!data || (hidden && !active)) return null;

  const hide = () => {
    setHidden(true);
    onPick(null);
    try {
      sessionStorage.setItem(HIDE_KEY, '1');
    } catch {
      /* ignore */
    }
  };

  if (inline) {
    if (!data.total) return null;
    return (
      <section aria-label="Produits à compléter" className="bd-anim-pop flex w-max min-w-full items-center gap-2 rounded-2xl border border-amber-300/60 bg-gradient-to-r from-amber-50 to-orange-50 py-1 pl-2 pr-1 dark:from-amber-500/10 dark:to-orange-500/10">
        <span className="bd-missing flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-black text-amber-950">!</span>
        <span className="shrink-0 text-xs font-black text-amber-900 dark:text-amber-100">{data.total} à compléter</span>
        {(Object.keys(MISSING_META) as MissingKey[]).map((k) => {
          const n = data[k];
          const { label, icon: Icon } = MISSING_META[k];
          const on = active === k;
          return (
            <button
              key={k}
              type="button"
              disabled={!n}
              onClick={() => onPick(on ? null : k)}
              aria-pressed={on}
              title={`${label} : afficher ces produits`}
              className={cn(
                'bd-focus inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-xl px-2 text-xs font-extrabold transition disabled:opacity-50',
                on ? 'bg-amber-500 text-white' : 'bg-white/80 text-amber-950 hover:bg-white dark:bg-white/10 dark:text-amber-100',
              )}
            >
              <Icon size={14} aria-hidden /> <span className="hidden xl:inline">{label}</span>
              <span className={cn('rounded-full px-1.5 text-[11px] font-black tabular-nums', on ? 'bg-white/25' : 'bg-amber-200 text-amber-900')}>{n}</span>
            </button>
          );
        })}
        <button type="button" onClick={hide} aria-label="Masquer le guide" className="bd-focus shrink-0 rounded-full p-1 text-amber-800/70 hover:bg-amber-100 dark:text-amber-200/70">
          <X size={14} aria-hidden />
        </button>
      </section>
    );
  }

  if (!data.total) {
    return (
      <p className="bd-anim-pop mt-3 flex items-center gap-2 rounded-2xl bg-bd-success-bg px-4 py-2.5 text-sm font-extrabold text-bd-success">
        <CheckCircle2 size={18} aria-hidden /> Tous les produits en vente sont complets 🎉
      </p>
    );
  }

  return (
    <section aria-label="Produits à compléter" className="bd-anim-pop relative mt-3 overflow-hidden rounded-3xl border border-amber-300/60 bg-gradient-to-br from-amber-50 to-orange-50 p-4 dark:from-amber-500/10 dark:to-orange-500/10">
      <button
        type="button"
        onClick={hide}
        aria-label="Masquer le guide"
        className="bd-focus absolute right-2 top-2 rounded-full p-1.5 text-amber-800/70 hover:bg-amber-100 dark:text-amber-200/70"
      >
        <X size={16} aria-hidden />
      </button>
      <p className="flex items-center gap-2 pr-8 text-sm font-black text-amber-900 dark:text-amber-100">
        <span className="bd-missing flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-amber-950">!</span>
        {data.total} produit{data.total > 1 ? 's' : ''} en vente à compléter
      </p>
      <p className="mt-0.5 text-xs font-bold text-amber-800/80 dark:text-amber-200/80">Touchez une ligne pour les afficher, puis ouvrez chaque produit pour le compléter.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {(Object.keys(MISSING_META) as MissingKey[]).map((k, i) => {
          const n = data[k];
          const { label, icon: Icon } = MISSING_META[k];
          const on = active === k;
          return (
            <button
              key={k}
              type="button"
              disabled={!n}
              onClick={() => onPick(on ? null : k)}
              aria-pressed={on}
              style={{ animationDelay: `${i * 0.06}s` }}
              className={cn(
                'bd-anim-fade-up bd-focus flex min-h-[48px] items-center gap-2.5 rounded-2xl px-3 text-left text-sm font-extrabold transition active:scale-[0.98] disabled:opacity-50',
                on ? 'bg-amber-500 text-white shadow-lg' : 'bg-white/80 text-amber-950 hover:bg-white dark:bg-white/10 dark:text-amber-100',
              )}
            >
              <Icon size={18} className="shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">{label}</span>
              <span className={cn('rounded-full px-2 py-0.5 text-xs font-black tabular-nums', on ? 'bg-white/25' : 'bg-amber-200 text-amber-900')}>{n}</span>
              <ChevronRight size={16} className="shrink-0 opacity-60" aria-hidden />
            </button>
          );
        })}
      </div>
    </section>
  );
}
