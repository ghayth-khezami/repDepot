import { fetchAuthedBlob } from './download';

/**
 * « Imprimer directement » : opens the system print dialog so the user picks a printer.
 *
 *  - Labels (a roll size like 50 × 30 mm) and every print on a phone: a dedicated print page is opened
 *    in a new tab, containing ONLY the pages (one label per page, at its real size, never rotated).
 *    The print dialog opens on it — the app's screen is never printed. See pageCss for the paper.
 *  - A4 documents (contract) on a computer: the PDF itself opens in a new tab and its print dialog
 *    appears by itself (vector quality).
 *
 * Must be called straight from the click: the tab is opened before any waiting (pop-up blockers).
 */
export async function printPdf(path: string, opts: { pageMm?: { w: number; h: number } } = {}): Promise<void> {
  const tab = window.open('', '_blank');
  if (tab) writeWaiting(tab);
  try {
    if (!isTouchDevice() && !opts.pageMm) {
      // Computer + A4: the PDF with its « print when opened » instruction.
      const blob = await fetchAuthedBlob(`${path}${path.includes('?') ? '&' : '?'}print=1`);
      const pdfUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      if (tab && !tab.closed) tab.location.href = pdfUrl;
      else window.location.assign(pdfUrl);
      setTimeout(() => URL.revokeObjectURL(pdfUrl), 10 * 60_000);
      return;
    }
    const pages = await renderPages(await fetchAuthedBlob(path));
    if (!pages.length) throw new Error('Aucune page à imprimer.');
    const size = opts.pageMm ?? { w: pages[0].wMm, h: pages[0].hMm };
    if (tab && !tab.closed) writePrintPage(tab, pages, size);
    else printInPage(pages, size); // pop-ups blocked
  } catch (e) {
    tab?.close();
    throw e;
  }
}

function isTouchDevice() {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

interface PageImage {
  src: string;
  wMm: number;
  hMm: number;
}

/** PDF pages → PNG images (~300 dpi, capped for memory). */
async function renderPages(blob: Blob): Promise<PageImage[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    // Bundled as a .js worker: servers often send .mjs files with a MIME type browsers refuse to run.
    const PdfWorker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker')).default;
    pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
  }
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  const pages: PageImage[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const base = page.getViewport({ scale: 1 }); // 1 unit = 1 pt = 1/72 inch
    const scale = Math.min(300 / 72, 3600 / Math.max(base.width, base.height));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    pages.push({ src: canvas.toDataURL('image/png'), wMm: (base.width * 25.4) / 72, hMm: (base.height * 25.4) / 72 });
    canvas.width = canvas.height = 0;
  }
  await pdf.destroy();
  return pages;
}

/**
 * No `size` in @page on purpose: when the CSS page is wider than tall (a 50 × 30 label), Chrome switches
 * the job to « paysage » and the roll printer gets the label turned 90° and enlarged across several
 * stickers. Without `size`, the page is the printer's own paper (set it to the label size once in the
 * printer's preferences), always « portrait », and each label is drawn at its real size, unrotated,
 * centred across the roll. Slightly smaller than the paper so rounding never spills onto a blank page.
 */
function pageCss(size: { w: number; h: number }) {
  const w = Math.max(1, size.w - 0.4).toFixed(1);
  const h = Math.max(1, size.h - 0.6).toFixed(1);
  return `
    @page { margin: 0; }
    .bd-print-page { display: block; width: ${w}mm; height: ${h}mm; margin: 0 auto; object-fit: contain; page-break-after: always; break-after: page; }
    .bd-print-page:last-of-type { page-break-after: auto; break-after: auto; }`;
}

function writeWaiting(tab: Window) {
  tab.document.open();
  tab.document.write(
    '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Impression…</title></head>' +
      '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f7f3fd;font:700 16px system-ui,sans-serif;color:#4c1d95">Préparation de l’impression…</body></html>',
  );
  tab.document.close();
}

/** The print page: only the pages, at their exact size; the dialog opens by itself. */
function writePrintPage(tab: Window, pages: PageImage[], size: { w: number; h: number }) {
  const imgs = pages.map((p) => `<img class="bd-print-page" src="${p.src}" alt="">`).join('');
  tab.document.open();
  tab.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Imprimer — ${pages.length} page${pages.length > 1 ? 's' : ''} ${size.w.toFixed(0)}×${size.h.toFixed(0)} mm</title>
<style>
  ${pageCss(size)}
  html, body { margin: 0; padding: 0; background: #fff; }
  .bar { position: sticky; top: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 16px; background: #f7f3fd; border-bottom: 1px solid #e9e3ff; font: 700 14px system-ui, sans-serif; color: #2d2346; }
  .bar button { min-height: 44px; border: 0; border-radius: 14px; padding: 0 20px; background: linear-gradient(120deg, #7c3aed, #db2777); color: #fff; font: 800 15px system-ui, sans-serif; cursor: pointer; }
  .bar small { color: #6b6889; font-weight: 600; }
  .sheet { padding: 16px; display: flex; flex-wrap: wrap; gap: 12px; }
  .sheet .bd-print-page { box-shadow: 0 2px 10px rgba(0,0,0,.18); }
  @media print {
    .bar { display: none !important; }
    .sheet { padding: 0; display: block; }
    .sheet .bd-print-page { box-shadow: none; }
  }
</style></head><body>
<div class="bar"><button onclick="print()">🖨️ Imprimer</button>
<span>${pages.length} page${pages.length > 1 ? 's' : ''} · ${size.w.toFixed(0)} × ${size.h.toFixed(0)} mm</span>
<small>Imprimante d’étiquettes · papier = ${size.w.toFixed(0)} × ${size.h.toFixed(0)} mm · Mise en page : Portrait · Marges : Aucune · Échelle : Par défaut.</small></div>
<div class="sheet">${imgs}</div>
<script>
  Promise.all([].map.call(document.images, function (i) { return i.decode ? i.decode().catch(function () {}) : null; }))
    .then(function () { setTimeout(function () { print(); }, 300); });
</script>
</body></html>`);
  tab.document.close();
}

/** Pop-ups blocked: print from this page, showing only the pages (kept until the next interaction). */
function printInPage(pages: PageImage[], size: { w: number; h: number }) {
  const holder = document.createElement('div');
  holder.id = 'bd-print-pages';
  holder.innerHTML = pages.map((p) => `<img class="bd-print-page" src="${p.src}" alt="" />`).join('');
  const style = document.createElement('style');
  style.textContent = `
    #bd-print-pages { display: none; }
    @media print {
      ${pageCss(size)}
      html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
      body > *:not(#bd-print-pages) { display: none !important; }
      #bd-print-pages { display: block !important; }
    }`;
  document.head.appendChild(style);
  document.body.appendChild(holder);
  // Phones return from print() before the preview is drawn: never remove the pages on afterprint;
  // clean up at the next tap in the app instead.
  setTimeout(() => {
    window.addEventListener(
      'pointerdown',
      () => {
        holder.remove();
        style.remove();
      },
      { once: true },
    );
  }, 1500);
  void Promise.all(Array.from(holder.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined))).then(() => window.print());
}
