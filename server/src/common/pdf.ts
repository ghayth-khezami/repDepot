import * as jsPDF from "jspdf";
import * as fs from "fs";
import { join } from "path";
import { AsyncLocalStorage } from "async_hooks";

/**
 * Every PDF of the app is created here, so Arabic works EVERYWHERE (names, addresses, descriptions,
 * categories…): any text containing Arabic letters is drawn — and measured — with the Amiri font
 * (Helvetica has no Arabic letters: they used to vanish or turn into « þÞ » garbage), in the right
 * reading order. Latin text keeps the document's own font.
 */
export type Pdf = jsPDF.jsPDF;

export const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
export const ARABIC_FONT = "Amiri";
let arabicFontB64: string | null | undefined;

/** Helvetica has no Arabic glyphs (that is what produced the "þ\"þè…" garbage): embed Amiri when needed. */
export function useArabicFont(doc: jsPDF.jsPDF): boolean {
  if (arabicFontB64 === undefined) {
    arabicFontB64 = null;
    for (const p of [
      join(process.cwd(), "assets", "fonts", "Amiri-Regular.ttf"),
      join(__dirname, "..", "..", "assets", "fonts", "Amiri-Regular.ttf"),
      join(__dirname, "..", "..", "..", "assets", "fonts", "Amiri-Regular.ttf"),
    ]) {
      if (fs.existsSync(p)) {
        arabicFontB64 = fs.readFileSync(p).toString("base64");
        break;
      }
    }
    if (!arabicFontB64) console.warn("[pdf] assets/fonts/Amiri-Regular.ttf introuvable : le texte arabe sera omis du PDF.");
  }
  if (!arabicFontB64) return false;
  if (!doc.getFontList()[ARABIC_FONT]) {
    doc.addFileToVFS("Amiri-Regular.ttf", arabicFontB64);
    doc.addFont("Amiri-Regular.ttf", ARABIC_FONT, "normal");
  }
  return true;
}


const hasArabic = (t: unknown): boolean =>
  typeof t === "string" ? ARABIC.test(t) : Array.isArray(t) ? t.some((x) => hasArabic(Array.isArray(x) ? x[0] : x)) : false;

/** Arabic runs right-to-left: reorder the words of a line so it reads correctly. */
function visualOrder(line: string): string {
  if (!ARABIC.test(line)) return line;
  // Split into runs of Arabic / non-Arabic words, keep each Latin run's inner order, reverse the runs.
  const tokens = line.split(/(\s+)/);
  const runs: Array<{ ar: boolean; words: string[] }> = [];
  for (const tok of tokens) {
    if (!tok) continue;
    const isSpace = /^\s+$/.test(tok);
    const ar = !isSpace && ARABIC.test(tok);
    const last = runs[runs.length - 1];
    if (isSpace || (last && last.ar === ar)) {
      if (last) last.words.push(tok);
      else runs.push({ ar, words: [tok] });
    } else runs.push({ ar, words: [tok] });
  }
  // Paragraph direction = first strong letter (Unicode rule): « Poussette عربة » stays Latin-first.
  const firstStrong = line.match(/[A-Za-zÀ-ÿ]|[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/)?.[0] ?? "";
  const rtl = ARABIC.test(firstStrong);
  const fixed = runs.map((r) => (r.ar ? [...r.words].reverse().join("").trim() : r.words.join("").trim())).filter(Boolean);
  return (rtl ? fixed.reverse() : fixed).join(" ");
}

const orderText = (t: any): any =>
  typeof t === "string" ? t.split("\n").map(visualOrder).join("\n") : Array.isArray(t) ? t.map((x) => (Array.isArray(x) ? [orderText(x[0]), ...x.slice(1)] : orderText(x))) : t;

/** Runs `fn` with the Amiri font when `text` contains Arabic, then restores the previous font. */
function withArabicFont<T>(doc: any, text: unknown, fn: () => T): T {
  if (!hasArabic(text) || !useArabicFont(doc)) return fn();
  const prev = doc.getFont();
  const prevName = prev.fontName as string;
  const prevStyle = prev.fontStyle as string;
  if (prevName === ARABIC_FONT) return fn();
  doc.setFont(ARABIC_FONT, "normal");
  try {
    return fn();
  } finally {
    doc.setFont(prevName, prevStyle);
  }
}

/** Patches one document: text(), splitTextToSize(), getTextWidth() become Arabic-aware. */
export function enableArabic<D extends Pdf>(doc: D): D {
  const d = doc as any;
  if (d.__arabicEnabled) return doc;
  d.__arabicEnabled = true;
  const text = d.text.bind(d);
  const split = d.splitTextToSize.bind(d);
  const width = d.getTextWidth.bind(d);
  d.text = (t: any, x: any, y: any, options?: any, ...rest: any[]) =>
    withArabicFont(d, t, () => {
      if (!hasArabic(t)) return text(t, x, y, options, ...rest);
      // Wrap BEFORE reordering (jsPDF's own maxWidth wrapping would cut the reordered line wrongly).
      let lines = t;
      if (options && typeof options === "object" && options.maxWidth) {
        lines = split(t, options.maxWidth);
        options = { ...options, maxWidth: undefined };
      }
      return text(orderText(lines), x, y, options, ...rest);
    });
  d.splitTextToSize = (t: any, ...rest: any[]) => withArabicFont(d, t, () => split(t, ...rest));
  d.getTextWidth = (t: any) => withArabicFont(d, t, () => width(t));
  return doc;
}

/**
 * « Imprimer » : a PDF requested with ?print=1 opens the print dialog by itself when it is opened
 * (PDF OpenAction). Set per request by the middleware in main.ts, read by createPdf.
 */
const printContext = new AsyncLocalStorage<{ autoPrint: boolean }>();
export function runWithAutoPrint(next: () => void) {
  printContext.run({ autoPrint: true }, next);
}

/** `new jsPDF(...)` with Arabic support (and auto-print when asked). Use this for every PDF. */
export function createPdf(options?: jsPDF.jsPDFOptions): Pdf {
  const doc = enableArabic(new jsPDF.jsPDF(options));
  if (printContext.getStore()?.autoPrint) doc.autoPrint();
  return doc;
}
