import * as QRCode from "qrcode";
import type * as jsPDF from "jspdf";

/**
 * Vector QR code in a jsPDF document (sharp at any zoom / printer, no image). `size` = side in mm,
 * quiet zone not included (keep ≥ 2 modules of white around it).
 */
export function drawQr(doc: jsPDF.jsPDF, text: string, x: number, y: number, size: number, color: [number, number, number] = [0, 0, 0]) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const m = size / n;
  doc.setFillColor(...color);
  for (let r = 0; r < n; r++) {
    // One rectangle per horizontal run of dark modules (fewer shapes, no hairline gaps).
    let c = 0;
    while (c < n) {
      if (!qr.modules.get(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && qr.modules.get(r, c)) c++;
      doc.rect(x + start * m, y + r * m, (c - start) * m + 0.01, m + 0.01, "F");
    }
  }
  return { modules: n };
}
