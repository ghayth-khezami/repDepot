import * as jsPDF from "jspdf";
import { ARABIC, ARABIC_FONT, useArabicFont } from "../depot/contract-pdf";
import { buildQrCardsPdf, clampLines, drawCode128, fitLine, formatTnd, QrCardProduct } from "./barcode-label.util";
import { code128 } from "./code128";
import { createPdf } from "./pdf";

/**
 * Labels for a thermal label printer (TSC TE200 & co, 203 dpi, roll of adhesive labels):
 * ONE label per PDF page, the page being exactly the label size → print at « Taille réelle »
 * with the driver's paper set to the same size, and every label lands on its sticker.
 *
 * Layout (black only — thermal printers print one colour):
 *   Product name (bold)          150,00 TND
 *   description (as many lines as fit)
 *   ▌▍▌▌▍▌▍▌▌▍▌▍▌▌▍  ← Code 128 of the ref, read by the douchette
 *        D-12-03
 */

export const LABEL_MIN_MM = { w: 25, h: 15 } as const;
export const LABEL_MAX_MM = { w: 108, h: 160 } as const; // TE200: 108 mm print width

/** "a4" = the old A4 sheet of 12 cards; "50x30" = a 50 × 30 mm label roll. */
export type LabelFormat = { kind: "a4" } | { kind: "roll"; w: number; h: number };

/**
 * Printable width of the label printer, in mm ("72" for an 80 mm printer). The stickers of its roll are
 * centred under the print head, so each page is this wide and the label is drawn in the middle: the
 * driver's paper is then « 72 × label height » and nothing is rotated or enlarged. Empty = page as wide
 * as the label (printers whose roll is pushed against the left edge, like the TSC TE200).
 */
export function parsePaperWidth(raw?: string | null): number | null {
  const n = Number((raw ?? "").trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(LABEL_MAX_MM.w, Math.max(LABEL_MIN_MM.w, n));
}

export function parseLabelFormat(raw?: string | null): LabelFormat {
  const m = (raw ?? "").trim().toLowerCase().match(/^(\d{2,3}(?:\.\d)?)x(\d{2,3}(?:\.\d)?)$/);
  if (!m) return { kind: "a4" };
  const w = Math.min(LABEL_MAX_MM.w, Math.max(LABEL_MIN_MM.w, Number(m[1])));
  const h = Math.min(LABEL_MAX_MM.h, Math.max(LABEL_MIN_MM.h, Number(m[2])));
  return { kind: "roll", w, h };
}

const PT = 0.3528; // 1 pt in mm
const DOT_MM = 25.4 / 203; // one TSC TE200 print dot
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function setNameFont(doc: any, text: string, bold: boolean) {
  if (ARABIC.test(text) && useArabicFont(doc)) doc.setFont(ARABIC_FONT, "normal");
  else doc.setFont("helvetica", bold ? "bold" : "normal");
}

/**
 * Custom layout drawn by the back-office label editor (all values in mm from the label's top-left corner).
 * Text boxes are top-aligned and wrapped inside (w × h); the barcode is centred in its box.
 * `dx`/`dy` shift the whole content on the paper (fine-tuning for a printer that prints off-centre).
 */
export type LabelBox = { x: number; y: number; w: number; h: number; show: boolean; size: number; align: "left" | "center" | "right"; bold: boolean };
export const LABEL_KEYS = ["name", "desc", "price", "barcode", "ref"] as const;
export type LabelKey = (typeof LABEL_KEYS)[number];
export type LabelLayout = { dx: number; dy: number } & Record<LabelKey, LabelBox>;

const TEXT_ASCENT = 0.9365; // baseline of the 1st line below the top of a 1.18-line-height box, in em (same as the HTML preview)
const num = (v: unknown, a: number, b: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);

/** Parses the `layout` query parameter (JSON); null when absent or invalid → automatic layout. */
export function parseLayout(raw: string | null | undefined, w: number, h: number): LabelLayout | null {
  if (!raw || raw.length > 4000) return null;
  try {
    const o = JSON.parse(raw);
    const out: any = { dx: num(o?.dx, -20, 20, 0), dy: num(o?.dy, -20, 20, 0) };
    for (const k of LABEL_KEYS) {
      const b = o?.[k];
      if (!b || typeof b !== "object") return null;
      out[k] = {
        x: num(b.x, -w, 2 * w, 0),
        y: num(b.y, -h, 2 * h, 0),
        w: num(b.w, 1, 200, 10),
        h: num(b.h, 1, 200, 5),
        show: b.show !== false,
        size: num(b.size, 3, 60, 8),
        align: b.align === "center" || b.align === "right" ? b.align : "left",
        bold: b.bold === true,
      };
    }
    return out as LabelLayout;
  } catch {
    return null;
  }
}

function drawLayoutLabel(doc: any, p: QrCardProduct, w: number, h: number, ox: number, L: LabelLayout) {
  const X = ox + L.dx;
  const Y = L.dy;
  doc.setTextColor(0, 0, 0);

  const text = (b: LabelBox, value: string, kind: "name" | "plain" = "plain", max?: number) => {
    if (kind === "name") setNameFont(doc, value, b.bold);
    else doc.setFont("helvetica", b.bold ? "bold" : "normal");
    doc.setFontSize(b.size);
    const lh = b.size * PT * 1.18;
    const lines = max === 1 ? [fitLine(doc, value, b.w)] : clampLines(doc, value, b.w, max ?? Math.max(1, Math.floor(b.h / lh + 0.05)));
    const ax = b.align === "center" ? X + b.x + b.w / 2 : b.align === "right" ? X + b.x + b.w : X + b.x;
    lines.forEach((line, i) => doc.text(line, ax, Y + b.y + TEXT_ASCENT * b.size * PT + i * lh, { align: b.align }));
  };

  const bc = code128((p.ref || p.id).trim());
  if (L.barcode.show) {
    const b = L.barcode;
    const moduleW = clamp(Math.floor(b.w / bc.width / DOT_MM), 1, 6) * DOT_MM;
    drawCode128(doc, bc.text, X + b.x + (b.w - bc.width * moduleW) / 2, Y + b.y, moduleW, b.h, [0, 0, 0]);
  }
  if (L.ref.show) text(L.ref, bc.text, "plain", 1);
  if (L.name.show) text(L.name, p.productName, "name");
  const desc = (p.description ?? "").trim();
  if (L.desc.show && desc) text(L.desc, desc, "name");
  if (L.price.show) {
    const b = { ...L.price };
    doc.setFont("helvetica", b.bold ? "bold" : "normal");
    doc.setFontSize(b.size);
    let t = formatTnd(p.PrixVente);
    if (doc.getTextWidth(t) > b.w) t = t.replace(" TND", " DT");
    while (doc.getTextWidth(t) > b.w && b.size > 5) {
      b.size -= 0.5;
      doc.setFontSize(b.size);
    }
    text(b, t, "plain", 1);
  }
}

function drawLabel(doc: any, p: QrCardProduct, w: number, h: number, ox = 0, layout?: LabelLayout | null) {
  if (layout) return drawLayoutLabel(doc, p, w, h, ox, layout);
  const pad = clamp(h * 0.07, 1.5, 3);
  const tw = w - 2 * pad;
  doc.setTextColor(0, 0, 0);

  const nameSize = clamp(h * 0.3, 6.5, 14);
  const descSize = nameSize * 0.72;
  const priceSize = clamp(nameSize * 1.25, 8, 18);
  const refSize = clamp(nameSize * 0.7, 5, 9);
  const lh = (pt: number) => pt * PT * 1.18;

  // Bottom: the ref in clear under the barcode
  const bc = code128((p.ref || p.id).trim());
  doc.setFont("helvetica", "bold");
  doc.setFontSize(refSize);
  const refBase = h - pad;
  doc.text(fitLine(doc, bc.text, tw), ox + w / 2, refBase, { align: "center" });

  // Barcode: bars = a whole number of printer dots (203 dpi) → sharp edges, reliable scans;
  // ≥ 10 modules of white on each side; at most 4 dots (0.5 mm) per module.
  const dots = clamp(Math.floor(tw / (bc.width + 20) / DOT_MM), 1, 4);
  const moduleW = dots * DOT_MM;
  const barW = bc.width * moduleW;
  const barH = clamp(h * 0.34, 5, 22);
  const barBottom = refBase - refSize * PT - 0.6;
  const barTop = barBottom - barH;
  drawCode128(doc, bc.text, ox + (w - barW) / 2, barTop, moduleW, barH, [0, 0, 0]);

  // Top line: price on the right, name on the left
  let y = pad;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(priceSize);
  let priceText = formatTnd(p.PrixVente);
  if (doc.getTextWidth(priceText) > tw * 0.5) priceText = priceText.replace(" TND", " DT");
  while (doc.getTextWidth(priceText) > tw * 0.5 && doc.getFontSize() > 6) doc.setFontSize(doc.getFontSize() - 0.5);
  const priceW = doc.getTextWidth(priceText);
  const priceH = doc.getFontSize() * PT;
  doc.text(priceText, ox + w - pad, y + priceH, { align: "right" });

  const nameW = tw - priceW - 1.5;
  setNameFont(doc, p.productName, true);
  doc.setFontSize(nameSize);
  const room = barTop - 0.8;
  // Name: 1 line next to the price, a 2nd line if the label is tall enough
  const nameLines = clampLines(doc, p.productName, nameW, y + priceH + lh(nameSize) < room - lh(descSize) ? 2 : 1);
  nameLines.forEach((line, i) => {
    y = i === 0 ? pad + priceH : y + lh(nameSize);
    doc.text(line, ox + pad, y);
  });

  const desc = (p.description ?? "").trim();
  if (desc) {
    setNameFont(doc, desc, false);
    doc.setFontSize(descSize);
    const lines = Math.floor((room - y - 0.4) / lh(descSize));
    if (lines > 0) {
      y += 0.4;
      clampLines(doc, desc, tw, Math.min(lines, 4)).forEach((line) => {
        y += lh(descSize);
        doc.text(line, ox + pad, y);
      });
    }
  }
}

/** Gap between two stickers on the roll, in mm (0–10): the page is the sticker + this gap, so the printer feeds exactly one pitch. */
export function parseGap(raw?: string | null): number {
  const n = Number((raw ?? "").trim());
  return Number.isFinite(n) && n > 0 ? Math.min(10, Math.round(n * 10) / 10) : 0;
}

/** One label per page; page = label size (+ gap below), or printer width × that with the label centred. */
export function buildLabelRollPdf(products: QrCardProduct[], w: number, h: number, paperW?: number | null, layout?: LabelLayout | null, gap = 0): Buffer {
  const pw = paperW && paperW > w ? paperW : w;
  const ph = h + gap;
  const ox = (pw - w) / 2;
  const doc: any = createPdf({ unit: "mm", format: [pw, ph], orientation: pw >= ph ? "landscape" : "portrait" });
  doc.setProperties({ title: `Étiquettes ${w}×${h} mm — Bébé-Dépôt` });
  if (!products.length) {
    doc.setFontSize(8);
    doc.text("Aucun produit", pw / 2, h / 2, { align: "center" });
  }
  products.forEach((p, i) => {
    if (i > 0) doc.addPage([pw, ph], pw >= ph ? "landscape" : "portrait");
    drawLabel(doc, p, w, h, ox, layout);
  });
  return Buffer.from(doc.output("arraybuffer"));
}

/** A4 sheet of cards, or a label roll, depending on `format` ("a4" | "50x30"…), the printer width `paper` ("72") and the sticker `gap` ("3"). */
export function buildProductLabels(products: QrCardProduct[], format?: string | null, paper?: string | null, layout?: string | null, gap?: string | null): Promise<Buffer> {
  const f = parseLabelFormat(format);
  return f.kind === "roll" ? Promise.resolve(buildLabelRollPdf(products, f.w, f.h, parsePaperWidth(paper), parseLayout(layout, f.w, f.h), parseGap(gap))) : buildQrCardsPdf(products);
}
