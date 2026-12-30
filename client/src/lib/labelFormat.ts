/**
 * Print format of the barcode labels, remembered on this device.
 *  - "50x30" (mm): a roll of adhesive labels for the thermal printer (TSC TE200) → one label per PDF page;
 *  - "a4": A4 sheet of 12 cards (normal printer, cut with scissors).
 */
export type LabelFormat = 'a4' | `${number}x${number}`;

export const LABEL_PRESETS: Array<{ value: LabelFormat; hint?: string }> = [
  { value: '40x30' },
  { value: '50x25' },
  { value: '50x30', hint: 'Le plus courant' },
  { value: '60x40' },
  { value: '70x50' },
  { value: '100x50' },
];

export const LABEL_LIMITS = { minW: 25, maxW: 108, minH: 15, maxH: 160 } as const; // TE200: 108 mm print width

const KEY = 'bd-label-format';
export const DEFAULT_LABEL_FORMAT: LabelFormat = '50x30';

export function parseSize(f: string): { w: number; h: number } | null {
  const m = f.match(/^(\d{2,3})x(\d{2,3})$/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}

export function getLabelFormat(): LabelFormat {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'a4' || (v && parseSize(v))) return v as LabelFormat;
  } catch {
    /* ignore */
  }
  return DEFAULT_LABEL_FORMAT;
}

export function saveLabelFormat(f: LabelFormat) {
  try {
    localStorage.setItem(KEY, f);
  } catch {
    /* ignore */
  }
}

/**
 * The label printer:
 *  - "80": 80 mm roll printer (« 80mm Series Printer »), 72 mm printable, stickers centred under the
 *    head → each page is 72 mm wide × label height with the label in the middle (default);
 *  - "label": page = label size (roll against the left edge, e.g. TSC TE200);
 *  - "custom": page as wide as the paper width typed by the user (centred label).
 */
export type LabelPrinter = '80' | 'label' | 'custom';
const PRINTER_KEY = 'bd-label-printer';
const PAPER_KEY = 'bd-label-paper';
export const PRINTER_80_WIDTH_MM = 72;

export function getLabelPrinter(): LabelPrinter {
  try {
    const v = localStorage.getItem(PRINTER_KEY);
    return v === 'label' || v === 'custom' ? v : '80';
  } catch {
    return '80';
  }
}

export function saveLabelPrinter(p: LabelPrinter) {
  try {
    localStorage.setItem(PRINTER_KEY, p);
  } catch {
    /* ignore */
  }
}

export function getCustomPaperWidth(): number {
  try {
    const n = Number(localStorage.getItem(PAPER_KEY));
    if (Number.isFinite(n) && n >= LABEL_LIMITS.minW && n <= LABEL_LIMITS.maxW) return n;
  } catch {
    /* ignore */
  }
  return PRINTER_80_WIDTH_MM;
}

export function saveCustomPaperWidth(n: number) {
  try {
    localStorage.setItem(PAPER_KEY, String(n));
  } catch {
    /* ignore */
  }
}

/** Gap between two stickers on the roll (mm): each page is the sticker + this gap, so the printer feeds exactly one pitch. */
const GAP_KEY = 'bd-label-gap';
export const DEFAULT_GAP_MM = 3;
export const MAX_GAP_MM = 10;

export function getLabelGap(): number {
  try {
    const raw = localStorage.getItem(GAP_KEY);
    const n = raw === null ? DEFAULT_GAP_MM : Number(raw);
    if (Number.isFinite(n) && n >= 0 && n <= MAX_GAP_MM) return n;
  } catch {
    /* ignore */
  }
  return DEFAULT_GAP_MM;
}

export function saveLabelGap(n: number) {
  try {
    localStorage.setItem(GAP_KEY, String(n));
  } catch {
    /* ignore */
  }
}

/** Size of one printed page (= the paper to set in the printer) for a label format. */
export function printedPageMm(
  f: LabelFormat,
  printer: LabelPrinter = getLabelPrinter(),
  customPaper: number = getCustomPaperWidth(),
  gap: number = getLabelGap(),
): { w: number; h: number } | null {
  const s = parseSize(f);
  if (!s) return null;
  const pw = printer === '80' ? PRINTER_80_WIDTH_MM : printer === 'custom' ? customPaper : s.w;
  return { w: Math.max(pw, s.w), h: Math.round((s.h + gap) * 10) / 10 };
}

/** Adds `format=` (and the printer width, the sticker gap and the custom layout) to an export path (which may already have a query string). */
export function withLabelFormat(
  path: string,
  f: LabelFormat = getLabelFormat(),
  printer: LabelPrinter = getLabelPrinter(),
  layout?: LabelLayout | null,
  customPaper: number = getCustomPaperWidth(),
  gap: number = getLabelGap(),
) {
  const page = printedPageMm(f, printer, customPaper, gap);
  const s = parseSize(f);
  const paper = page && s && page.w > s.w ? `&paper=${page.w}` : '';
  const g = s && gap > 0 ? `&gap=${gap}` : '';
  const lay = layout && s ? `&layout=${encodeURIComponent(JSON.stringify(roundLayout(layout)))}` : '';
  return `${path}${path.includes('?') ? '&' : '?'}format=${f}${paper}${g}${lay}`;
}

export function labelFormatName(f: LabelFormat) {
  if (f === 'a4') return 'Feuille A4 (12 cartes)';
  const s = parseSize(f);
  return s ? `Étiquette ${s.w} × ${s.h} mm` : f;
}

/* ───────────── Custom sizes remembered on this device ───────────── */

const CUSTOMS_KEY = 'bd-label-customs';

export function getSavedSizes(): LabelFormat[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOMS_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((v): v is LabelFormat => typeof v === 'string' && !!parseSize(v)) : [];
  } catch {
    return [];
  }
}

export function setSavedSizes(list: LabelFormat[]) {
  try {
    localStorage.setItem(CUSTOMS_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    /* ignore */
  }
}

/* ───────────── Label layout (what the editor moves around) ───────────── */

export type LabelKey = 'name' | 'desc' | 'price' | 'barcode' | 'ref';
export const LABEL_KEYS: LabelKey[] = ['name', 'desc', 'price', 'barcode', 'ref'];
export const LABEL_KEY_NAMES: Record<LabelKey, string> = { name: 'Nom', desc: 'Description', price: 'Prix', barcode: 'Code-barres', ref: 'Référence' };

/** Position and style of one element, in mm from the top-left corner of the label. */
export interface LabelBox {
  x: number;
  y: number;
  w: number;
  h: number;
  show: boolean;
  /** Font size in pt (text elements). */
  size: number;
  align: 'left' | 'center' | 'right';
  bold: boolean;
}
export type LabelLayout = { dx: number; dy: number } & Record<LabelKey, LabelBox>;

export const PT_MM = 0.3528; // 1 pt in mm
export const LINE_HEIGHT = 1.18;
export const DOT_MM = 25.4 / 203; // one print dot of a 203 dpi thermal printer
export const OFFSET_LIMIT = 20;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const lh = (pt: number) => pt * PT_MM * LINE_HEIGHT;

/** The automatic layout (the same one the server uses when no layout is sent). */
export function defaultLayout(w: number, h: number): LabelLayout {
  const pad = clamp(h * 0.07, 1.5, 3);
  const tw = w - 2 * pad;
  const nameSize = clamp(h * 0.3, 6.5, 14);
  const descSize = nameSize * 0.72;
  const priceSize = clamp(nameSize * 1.25, 8, 18);
  const refSize = clamp(nameSize * 0.7, 5, 9);
  const refH = lh(refSize);
  const refY = h - pad - refH;
  const barH = clamp(h * 0.34, 5, 22);
  const barY = refY - barH - 0.4;
  const nameLines = pad + lh(nameSize) * 2 < barY - lh(descSize) ? 2 : 1;
  const descY = pad + lh(nameSize) * nameLines + 0.4;
  const descH = barY - 0.8 - descY;
  const priceW = tw * 0.38;
  const text = (x: number, y: number, bw: number, bh: number, size: number, align: LabelBox['align'], bold: boolean, show = true): LabelBox => ({
    x: r1(x), y: r1(y), w: r1(bw), h: r1(bh), show, size: r1(size), align, bold,
  });
  return {
    dx: 0,
    dy: 0,
    name: text(pad, pad, tw - priceW - 1.5, lh(nameSize) * nameLines, nameSize, 'left', true),
    price: text(w - pad - priceW, pad, priceW, lh(priceSize), priceSize, 'right', true),
    desc: text(pad, descY, tw, Math.max(descH, lh(descSize)), descSize, 'left', false, descH >= lh(descSize) * 0.9),
    barcode: text(pad, barY, tw, barH, 0, 'center', false),
    ref: text(pad, refY, tw, refH, refSize, 'center', true),
  };
}

/** Stored layouts come from localStorage: check every field, fall back to the automatic layout. */
export function normalizeLayout(raw: unknown, w: number, h: number): LabelLayout {
  const base = defaultLayout(w, h);
  const o = raw as Partial<LabelLayout> | null;
  if (!o || typeof o !== 'object') return base;
  const n = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : d);
  const out: LabelLayout = { ...base, dx: n(o.dx, -OFFSET_LIMIT, OFFSET_LIMIT, 0), dy: n(o.dy, -OFFSET_LIMIT, OFFSET_LIMIT, 0) };
  for (const k of LABEL_KEYS) {
    const b = o[k] as Partial<LabelBox> | undefined;
    const d = base[k];
    if (!b || typeof b !== 'object') continue;
    out[k] = {
      x: n(b.x, -w, 2 * w, d.x),
      y: n(b.y, -h, 2 * h, d.y),
      w: n(b.w, 1, 200, d.w),
      h: n(b.h, 1, 200, d.h),
      show: typeof b.show === 'boolean' ? b.show : d.show,
      size: n(b.size, 3, 60, d.size),
      align: b.align === 'left' || b.align === 'center' || b.align === 'right' ? b.align : d.align,
      bold: typeof b.bold === 'boolean' ? b.bold : d.bold,
    };
  }
  return out;
}

function roundLayout(l: LabelLayout): LabelLayout {
  const out: any = { dx: r1(l.dx), dy: r1(l.dy) };
  for (const k of LABEL_KEYS) {
    const b = l[k];
    out[k] = { ...b, x: r1(b.x), y: r1(b.y), w: r1(b.w), h: r1(b.h), size: r1(b.size) };
  }
  return out;
}

const LAYOUTS_KEY = 'bd-label-layouts';

/** Layout remembered for this label size (each size keeps its own arrangement). */
export function getLabelLayout(f: LabelFormat): LabelLayout | null {
  const s = parseSize(f);
  if (!s) return null;
  try {
    const all = JSON.parse(localStorage.getItem(LAYOUTS_KEY) ?? '{}');
    return all?.[f] ? normalizeLayout(all[f], s.w, s.h) : defaultLayout(s.w, s.h);
  } catch {
    return defaultLayout(s.w, s.h);
  }
}

/** `null` forgets the saved layout of this size (back to automatic). */
export function saveLabelLayout(f: LabelFormat, layout: LabelLayout | null) {
  try {
    const all = JSON.parse(localStorage.getItem(LAYOUTS_KEY) ?? '{}') ?? {};
    if (layout) all[f] = roundLayout(layout);
    else delete all[f];
    localStorage.setItem(LAYOUTS_KEY, JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

/** Barcode bars: a whole number of printer dots per module (sharp, scannable), centred in its box. Same maths as the server. */
export function barcodeGeometry(modules: number, boxW: number) {
  const dots = clamp(Math.floor(boxW / modules / DOT_MM), 1, 6);
  const moduleMm = dots * DOT_MM;
  const widthMm = modules * moduleMm;
  return { moduleMm, widthMm, tooWide: widthMm > boxW + 0.01 };
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Width in mm of a text at `size` pt in Helvetica/Arial (metric-compatible with the PDF font). */
export function textWidthMm(text: string, size: number, bold: boolean): number {
  if (measureCtx === undefined) measureCtx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * size * PT_MM * 0.55;
  measureCtx.font = `${bold ? 'bold ' : ''}100px Helvetica, Arial, sans-serif`;
  return (measureCtx.measureText(text).width / 100) * size * PT_MM;
}

/** Price on one line, like the PDF: « TND » → « DT » then a smaller font when the box is too narrow. */
export function fitPrice(text: string, size: number, boxW: number, bold: boolean): { text: string; size: number } {
  let t = text;
  let s = size;
  if (textWidthMm(t, s, bold) > boxW) t = t.replace(' TND', ' DT');
  while (textWidthMm(t, s, bold) > boxW && s > 5) s -= 0.5;
  return { text: t, size: s };
}
