/**
 * Code 128 barcode (the 1D symbology every laser / CCD douchette reads).
 * Pure function, no dependency: the same file lives in server/src/common and client/src/lib.
 *
 * Code set B for text (refs « D-12-03 », contracts « DV-2026-0143 »), code set C for even-length
 * digit-only values (denser). Output: bar positions in module units, plus the total width.
 * Quiet zones (≥ 10 modules of white on each side) are left to the caller.
 */

/** Bar/space widths of the 107 symbols (values 0–105, then STOP). */
const PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];
const START_B = 104;
const START_C = 105;
const STOP = 106;

/** Printable ASCII only (code set B); anything else is dropped. */
export function code128Text(value: string): string {
  const clean = (value ?? "").replace(/[^\x20-\x7E]/g, "").trim();
  return clean || "-";
}

/** Symbol values: start, data, checksum, stop. */
export function code128Values(value: string): number[] {
  const text = code128Text(value);
  const numeric = /^\d+$/.test(text) && text.length >= 4 && text.length % 2 === 0;
  const data = numeric
    ? Array.from({ length: text.length / 2 }, (_, i) => Number(text.slice(i * 2, i * 2 + 2)))
    : Array.from(text, (ch) => ch.charCodeAt(0) - 32);
  const start = numeric ? START_C : START_B;
  const check = data.reduce((sum, v, i) => sum + v * (i + 1), start) % 103;
  return [start, ...data, check, STOP];
}

export interface Code128 {
  /** [x, width] of each black bar, in modules. */
  bars: Array<[number, number]>;
  /** Total width in modules (without quiet zones). */
  width: number;
  /** What the barcode reads as (printed under it). */
  text: string;
}

export function code128(value: string): Code128 {
  const bars: Array<[number, number]> = [];
  let x = 0;
  for (const v of code128Values(value)) {
    const pattern = PATTERNS[v];
    for (let i = 0; i < pattern.length; i++) {
      const w = Number(pattern[i]);
      if (i % 2 === 0) bars.push([x, w]);
      x += w;
    }
  }
  return { bars, width: x, text: code128Text(value) };
}
