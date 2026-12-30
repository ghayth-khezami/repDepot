import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { AlignCenter, AlignHorizontalJustifyCenter, AlignLeft, AlignRight, Eye, EyeOff, Minus, Plus, RotateCcw } from 'lucide-react';
import Barcode from '../../components/Barcode';
import { code128 } from '../../lib/code128';
import { cn } from '../../lib/cn';
import { LABEL_KEYS, LABEL_KEY_NAMES, LINE_HEIGHT, OFFSET_LIMIT, PT_MM, barcodeGeometry, fitPrice, type LabelBox, type LabelKey, type LabelLayout } from '../../lib/labelFormat';

export interface LabelSample {
  name: string;
  description?: string | null;
  price: string;
  ref?: string | null;
}

const snap = (v: number) => Math.round(v * 2) / 2; // 0.5 mm grid
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

type Drag = { key: LabelKey; mode: 'move' | 'resize'; sx: number; sy: number; box: LabelBox };

/**
 * WYSIWYG editor of one label: drag the name, price, barcode… where you want them (arrow keys nudge by
 * 0.5 mm), drag the corner to resize. The dashed frame is the paper of the printer, the solid one the sticker;
 * « Décalage » moves everything on the paper to correct a printer that prints off-centre.
 * Positions are in mm, exactly what the PDF uses.
 */
export default function LabelEditor({
  size,
  pageW,
  gap = 0,
  layout,
  onChange,
  onReset,
  sample,
}: {
  size: { w: number; h: number };
  /** Width of the paper (≥ label width): the label is centred on it. */
  pageW: number;
  /** Space between two stickers: the page is `size.h + gap` tall, the label at its top. */
  gap?: number;
  layout: LabelLayout;
  onChange: (l: LabelLayout) => void;
  onReset: () => void;
  sample: LabelSample;
}) {
  const [sel, setSel] = useState<LabelKey>('name');
  const drag = useRef<Drag | null>(null);
  const px = clamp(Math.min(360 / pageW, 240 / (size.h + gap)), 1.5, 9); // px per mm
  const offX = (pageW - size.w) / 2;
  const code = sample.ref || 'BD';
  const modules = code128(code).width;

  const setBox = (key: LabelKey, patch: Partial<LabelBox>) => onChange({ ...layout, [key]: { ...layout[key], ...patch } });
  const keepInside = (b: LabelBox): Partial<LabelBox> => ({
    x: clamp(b.x, 0, Math.max(0, size.w - b.w)),
    y: clamp(b.y, 0, Math.max(0, size.h - b.h)),
  });

  const down = (e: PointerEvent<HTMLElement>, key: LabelKey, mode: Drag['mode']) => {
    e.stopPropagation();
    if (mode === 'move') e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSel(key);
    drag.current = { key, mode, sx: e.clientX, sy: e.clientY, box: layout[key] };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.sx) / px;
    const dy = (e.clientY - d.sy) / px;
    if (d.mode === 'move') {
      setBox(d.key, keepInside({ ...d.box, x: snap(d.box.x + dx), y: snap(d.box.y + dy) }));
    } else {
      setBox(d.key, { w: clamp(snap(d.box.w + dx), 3, Math.max(3, size.w - d.box.x)), h: clamp(snap(d.box.h + dy), 1.5, Math.max(1.5, size.h - d.box.y)) });
    }
  };
  const up = () => {
    drag.current = null;
  };
  const keys = (e: KeyboardEvent<HTMLElement>, key: LabelKey) => {
    const step = e.shiftKey ? 2 : 0.5;
    const b = layout[key];
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    setBox(key, keepInside({ ...b, x: b.x + d[0], y: b.y + d[1] }));
  };

  const s = layout[sel];
  const isText = sel !== 'barcode';
  const geom = barcodeGeometry(modules, layout.barcode.w);

  const textOf = (key: LabelKey) => (key === 'name' ? sample.name : key === 'desc' ? sample.description ?? '' : key === 'price' ? sample.price : code);

  const renderText = (key: Exclude<LabelKey, 'barcode'>, b: LabelBox) => {
    const single = key === 'price' || key === 'ref';
    const price = key === 'price' ? fitPrice(textOf(key), b.size, b.w, b.bold) : null;
    const pt = price ? price.size : b.size;
    const lineMm = pt * PT_MM * LINE_HEIGHT;
    const lines = Math.max(1, Math.floor(b.h / lineMm + 0.05));
    const style: CSSProperties = {
      fontSize: pt * PT_MM * px,
      lineHeight: LINE_HEIGHT,
      textAlign: b.align,
      fontWeight: b.bold ? 700 : 400,
      fontFamily: 'Helvetica, Arial, sans-serif',
      overflow: 'hidden',
      ...(single ? { whiteSpace: 'nowrap', textOverflow: 'ellipsis' } : { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, wordBreak: 'break-word' }),
    };
    return (
      <div className="h-full w-full text-black" style={style}>
        {price ? price.text : textOf(key)}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-center overflow-auto pb-1">
        <div
          className="relative shrink-0 rounded-[4px] bg-slate-200/70"
          style={{ width: pageW * px, height: (size.h + gap) * px, outline: pageW > size.w || gap > 0 ? '1px dashed rgba(100,116,139,.7)' : undefined }}
          aria-label="Aperçu de l'étiquette"
        >
          <div className="absolute rounded-[3px] bg-white shadow-[0_6px_18px_rgba(15,10,40,0.22)] ring-1 ring-black/15" style={{ left: offX * px, top: 0, width: size.w * px, height: size.h * px }} />
          <div className="absolute" style={{ left: (offX + layout.dx) * px, top: layout.dy * px, width: size.w * px, height: size.h * px }}>
            {LABEL_KEYS.filter((k) => layout[k].show).map((key) => {
              const b = layout[key];
              const active = sel === key;
              const bad = key === 'barcode' && geom.tooWide;
              return (
                <div
                  key={key}
                  role="button"
                  tabIndex={0}
                  aria-label={`${LABEL_KEY_NAMES[key]} : déplacer`}
                  onPointerDown={(e) => down(e, key, 'move')}
                  onPointerMove={move}
                  onPointerUp={up}
                  onPointerCancel={up}
                  onFocus={() => setSel(key)}
                  onKeyDown={(e) => keys(e, key)}
                  className={cn('absolute cursor-move touch-none select-none outline-none', active ? 'z-10 bg-violet-500/10' : 'hover:bg-violet-500/5')}
                  style={{
                    left: b.x * px,
                    top: b.y * px,
                    width: b.w * px,
                    height: b.h * px,
                    boxShadow: bad ? '0 0 0 1.5px #dc2626' : active ? '0 0 0 1.5px #7c3aed' : '0 0 0 1px rgba(124,58,237,.3)',
                  }}
                >
                  {key === 'barcode' ? (
                    <div className="mx-auto h-full" style={{ width: geom.widthMm * px }}>
                      <Barcode value={code} quiet={false} className="h-full w-full" />
                    </div>
                  ) : (
                    renderText(key, b)
                  )}
                  {active ? (
                    <span
                      role="presentation"
                      onPointerDown={(e) => down(e, key, 'resize')}
                      onPointerMove={move}
                      onPointerUp={up}
                      onPointerCancel={up}
                      className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize touch-none rounded-full border-2 border-white bg-violet-600 shadow"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {geom.tooWide && layout.barcode.show ? <p className="text-center text-[11px] font-extrabold text-red-600">Code-barres trop étroit : agrandissez sa largeur pour qu'il reste lisible.</p> : null}

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Éléments de l'étiquette">
        {LABEL_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setSel(k)}
            aria-pressed={sel === k}
            className={cn(
              'bd-focus min-h-[36px] rounded-xl border-2 px-3 text-xs font-extrabold transition',
              sel === k ? 'border-bd-violet bg-bd-lilac/60 text-bd-violet-strong' : 'border-bd-line/15 bg-bd-surface text-bd-ink',
              !layout[k].show && 'opacity-50 line-through',
            )}
          >
            {LABEL_KEY_NAMES[k]}
          </button>
        ))}
      </div>

      <div className="space-y-2 rounded-2xl bg-bd-lilac/40 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-black uppercase tracking-[0.12em] text-bd-muted">{LABEL_KEY_NAMES[sel]}</span>
          <button type="button" onClick={() => setBox(sel, { show: !s.show })} className="bd-focus inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-bd-surface px-3 text-xs font-extrabold text-bd-ink">
            {s.show ? <Eye size={14} aria-hidden /> : <EyeOff size={14} aria-hidden />}
            {s.show ? 'Visible' : 'Masqué'}
          </button>
          <button
            type="button"
            onClick={() => setBox(sel, { x: clamp((size.w - s.w) / 2, 0, size.w) })}
            className="bd-focus inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-bd-surface px-3 text-xs font-extrabold text-bd-ink"
          >
            <AlignHorizontalJustifyCenter size={14} aria-hidden /> Centrer
          </button>
          {isText ? (
            <>
              <div className="inline-flex items-center overflow-hidden rounded-xl bg-bd-surface" role="group" aria-label="Taille du texte">
                <button type="button" aria-label="Plus petit" onClick={() => setBox(sel, { size: clamp(s.size - 0.5, 3, 60) })} className="bd-focus grid h-9 w-9 place-items-center text-bd-ink">
                  <Minus size={14} aria-hidden />
                </button>
                <span className="min-w-[44px] text-center text-xs font-extrabold tabular-nums text-bd-ink">{s.size} pt</span>
                <button type="button" aria-label="Plus grand" onClick={() => setBox(sel, { size: clamp(s.size + 0.5, 3, 60) })} className="bd-focus grid h-9 w-9 place-items-center text-bd-ink">
                  <Plus size={14} aria-hidden />
                </button>
              </div>
              <button type="button" onClick={() => setBox(sel, { bold: !s.bold })} aria-pressed={s.bold} className={cn('bd-focus h-9 w-9 rounded-xl text-sm font-black', s.bold ? 'bg-bd-violet text-white' : 'bg-bd-surface text-bd-ink')}>
                G
              </button>
              <div className="inline-flex overflow-hidden rounded-xl bg-bd-surface" role="group" aria-label="Alignement">
                {([
                  ['left', AlignLeft, 'Gauche'],
                  ['center', AlignCenter, 'Centre'],
                  ['right', AlignRight, 'Droite'],
                ] as const).map(([a, Icon, label]) => (
                  <button key={a} type="button" aria-label={label} aria-pressed={s.align === a} onClick={() => setBox(sel, { align: a })} className={cn('bd-focus grid h-9 w-9 place-items-center', s.align === a ? 'bg-bd-violet text-white' : 'text-bd-ink')}>
                    <Icon size={15} aria-hidden />
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {([
            ['x', 'X'],
            ['y', 'Y'],
            ['w', 'Larg.'],
            ['h', 'Haut.'],
          ] as const).map(([k, label]) => (
            <MmField key={k} label={label} value={s[k]} min={k === 'w' || k === 'h' ? 1 : 0} max={k === 'x' || k === 'w' ? size.w : size.h} onChange={(v) => setBox(sel, { [k]: v })} />
          ))}
        </div>
        <p className="text-[11px] font-bold text-bd-muted">Glissez un élément sur l'étiquette (flèches du clavier : 0,5 mm). Le point violet redimensionne. Valeurs en mm.</p>
      </div>

      <div className="space-y-2 rounded-2xl border border-bd-line/15 p-3">
        <p className="text-xs font-black uppercase tracking-[0.12em] text-bd-muted">Décalage sur le papier</p>
        <div className="grid grid-cols-2 gap-2">
          <MmField label="Horizontal (→)" value={layout.dx} min={-OFFSET_LIMIT} max={OFFSET_LIMIT} onChange={(v) => onChange({ ...layout, dx: v })} />
          <MmField label="Vertical (↓)" value={layout.dy} min={-OFFSET_LIMIT} max={OFFSET_LIMIT} onChange={(v) => onChange({ ...layout, dy: v })} />
        </div>
        <p className="text-[11px] font-bold text-bd-muted">Si l'impression sort décalée, corrigez ici (ex. −3 mm pour décaler vers la gauche) puis réimprimez.</p>
        <button type="button" onClick={onReset} className="bd-focus inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-bd-surface px-3 text-xs font-extrabold text-bd-ink ring-1 ring-bd-line/15">
          <RotateCcw size={14} aria-hidden /> Mise en page automatique
        </button>
      </div>
    </div>
  );
}

function MmField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="min-w-0 text-[11px] font-extrabold text-bd-muted">
      {label}
      <input
        type="number"
        step={0.5}
        inputMode="decimal"
        value={Math.round(value * 10) / 10}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(clamp(v, min, max));
        }}
        className="bd-focus mt-0.5 block min-h-[38px] w-full rounded-xl border border-bd-line/20 bg-bd-surface px-2 text-sm font-bold tabular-nums text-bd-ink"
      />
    </label>
  );
}
