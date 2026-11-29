import { AlertTriangle, Coins, ImageOff, Tag } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn';

/** What a product still needs before it is complete (admin « À compléter » guide). */
export type MissingKey = 'photo' | 'surcharge' | 'category';

export const MISSING_META: Record<MissingKey, { label: string; short: string; icon: LucideIcon }> = {
  photo: { label: 'Sans photo', short: 'Photo', icon: ImageOff },
  surcharge: { label: 'Surcharge non remplie', short: 'Surcharge', icon: Coins },
  category: { label: 'Sous-catégorie manquante', short: 'Catégorie', icon: Tag },
};

export function missingOf(p: { photos?: unknown[] | null; surcharge?: number | null; subCategoryId?: string | null; categoryId?: string | null }): MissingKey[] {
  const out: MissingKey[] = [];
  if (!p.photos?.length) out.push('photo');
  if (!p.surcharge) out.push('surcharge');
  if (!p.categoryId || !p.subCategoryId) out.push('category');
  return out;
}

/** Small animated warning on a product card: what is missing, at a glance. */
export function MissingBadge({ missing, className, compact }: { missing: MissingKey[]; className?: string; compact?: boolean }) {
  if (!missing.length) return null;
  const text = missing.map((k) => MISSING_META[k].label).join(' · ');
  return (
    <span
      title={`À compléter : ${text}`}
      aria-label={`À compléter : ${text}`}
      className={cn('bd-missing inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-1 text-[10px] font-black text-amber-950 shadow-lg', className)}
    >
      <AlertTriangle size={12} className="bd-missing-icon shrink-0" aria-hidden />
      {compact ? (
        missing.map((k) => {
          const Icon = MISSING_META[k].icon;
          return <Icon key={k} size={12} className="shrink-0" aria-hidden />;
        })
      ) : (
        <span className="truncate">{missing.map((k) => MISSING_META[k].short).join(' · ')}</span>
      )}
    </span>
  );
}
