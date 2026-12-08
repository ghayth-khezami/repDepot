import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import { CalendarCheck, Pencil } from 'lucide-react';
import { BottomSheet } from '../../components/ui';
import { useUpdateSoldAtMutation } from '../../store/api/productApi';
import { useToast } from '../../context/ToastContext';
import { apiErrorMessage } from '../../lib/apiError';
import { cn } from '../../lib/cn';

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const isoOf = (x: string) => {
  const d = new Date(x);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * "Vendu le 08/12/2026 ✎": tap to change the sale date of a sold article.
 * Rendered as a span[role=button] so it can sit inside a clickable row without opening it.
 */
export default function SoldDateEditor({
  productId,
  soldAt,
  className,
  prefix = 'Vendu le',
  format = 'short',
}: {
  productId: string;
  soldAt: string;
  className?: string;
  prefix?: string;
  format?: 'short' | 'long';
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(() => isoOf(soldAt));
  const [save, { isLoading }] = useUpdateSoldAtMutation();
  const { showToast } = useToast();
  const label =
    format === 'long'
      ? new Date(soldAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
      : new Date(soldAt).toLocaleDateString('fr-FR');

  const openEditor = (e: MouseEvent | KeyboardEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setValue(isoOf(soldAt));
    setOpen(true);
  };

  const submit = async () => {
    try {
      await save({ id: productId, soldAt: value }).unwrap();
      showToast(`Date de vente : ${new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR')}`, 'success');
      setOpen(false);
    } catch (e) {
      showToast(apiErrorMessage(e, 'Modification de la date impossible.'), 'error', 6000);
    }
  };

  return (
    <>
      <span
        role="button"
        tabIndex={0}
        title="Changer la date de vente"
        onClick={openEditor}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && openEditor(e)}
        className={cn('bd-focus inline-flex cursor-pointer items-center gap-1 rounded-full font-extrabold text-bd-success underline-offset-2 hover:underline', className)}
      >
        <CalendarCheck size={13} aria-hidden className="shrink-0" />
        <span>
          {prefix} {label}
        </span>
        <Pencil size={11} aria-hidden className="shrink-0 opacity-70" />
      </span>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="Date de vente">
        <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
          <label htmlFor={`sold-${productId}`} className="block text-sm font-bold text-bd-muted">
            Quand l'article a-t-il été vendu ?
          </label>
          <input
            id={`sold-${productId}`}
            type="date"
            data-dictation="off"
            value={value}
            max={todayIso()}
            onChange={(e) => setValue(e.target.value)}
            className="bd-input"
          />
          <button
            type="button"
            disabled={!value || isLoading}
            onClick={() => void submit()}
            className="bd-focus bd-active flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl font-extrabold disabled:opacity-60"
          >
            {isLoading ? 'Enregistrement…' : 'Enregistrer la date'}
          </button>
        </div>
      </BottomSheet>
    </>
  );
}
