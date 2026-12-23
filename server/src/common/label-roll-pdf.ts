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

function drawLabel(doc: any, p: QrCardProduct, w: number, h: number, ox = 0) {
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

/** One label per page; page = label size, or printer width × label height with the label centred. */
export function buildLabelRollPdf(products: QrCardProduct[], w: number, h: number, paperW?: number | null): Buffer {
  const pw = paperW && paperW > w ? paperW : w;
  const ox = (pw - w) / 2;
  const doc: any = createPdf({ unit: "mm", format: [pw, h], orientation: pw >= h ? "landscape" : "portrait" });
  doc.setProperties({ title: `Étiquettes ${w}×${h} mm — Bébé-Dépôt` });
  if (!products.length) {
    doc.setFontSize(8);
    doc.text("Aucun produit", pw / 2, h / 2, { align: "center" });
  }
  products.forEach((p, i) => {
    if (i > 0) doc.addPage([pw, h], pw >= h ? "landscape" : "portrait");
    drawLabel(doc, p, w, h, ox);
  });
  return Buffer.from(doc.output("arraybuffer"));
}

/** A4 sheet of cards, or a label roll, depending on `format` ("a4" | "50x30"…) and the printer width `paper` ("72"). */
export function buildProductLabels(products: QrCardProduct[], format?: string | null, paper?: string | null): Promise<Buffer> {
  const f = parseLabelFormat(format);
  return f.kind === "roll" ? Promise.resolve(buildLabelRollPdf(products, f.w, f.h, parsePaperWidth(paper))) : buildQrCardsPdf(products);
}
