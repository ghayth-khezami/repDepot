import { fetchAuthedBlob } from './download';

/**
 * « Imprimer » : opens the system print dialog so the user picks a printer (Wi-Fi, USB, TSC…).
 *
 *  - Computer: the PDF opens in a new tab and the print dialog appears by itself (the server adds a
 *    "print when opened" instruction for ?print=1). Vector quality, the printer's real page size.
 *  - Phone / tablet: browsers cannot print a PDF directly there (Android has no PDF viewer), so the
 *    pages are drawn as images in the page and the phone's own print screen opens
 *    (Android « Sélectionner une imprimante », iPhone AirPrint).
 *
 * Must be called straight from the click (the new tab is opened before any waiting, else the
 * browser blocks it as a pop-up).
 */
export async function printPdf(path: string): Promise<void> {
  const url = `${path}${path.includes('?') ? '&' : '?'}print=1`;
  if (isTouchDevice()) return printOnPhone(url);

  const tab = window.open('', '_blank');
  if (tab) {
    tab.document.title = 'Impression…';
    tab.document.body.innerHTML =
      '<p style="font:700 16px system-ui,sans-serif;color:#4c1d95;text-align:center;margin-top:40vh">Préparation de l’impression…</p>';
  }
  try {
    const blob = await fetchAuthedBlob(url);
    const pdfUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
    if (tab && !tab.closed) tab.location.href = pdfUrl;
    else window.location.assign(pdfUrl); // pop-ups blocked: open here instead
    setTimeout(() => URL.revokeObjectURL(pdfUrl), 10 * 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

function isTouchDevice() {
  const ua = navigator.userAgent;
  return /Android|iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Phone: PDF pages → images at the PDF's real page size → window.print(). */
async function printOnPhone(url: string) {
  const blob = await fetchAuthedBlob(url);
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const workerUrl = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  const pages: Array<{ src: string; wMm: number; hMm: number }> = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const base = page.getViewport({ scale: 1 }); // 1 unit = 1 pt = 1/72 inch
    const scale = Math.min(250 / 72, 4000 / Math.max(base.width, base.height)); // ~250 dpi, capped for memory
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
  if (!pages.length) return;

  const { wMm, hMm } = pages[0];
  const holder = document.createElement('div');
  holder.id = 'bd-print-pages';
  holder.innerHTML = pages.map((p) => `<img src="${p.src}" alt="" />`).join('');
  const style = document.createElement('style');
  style.textContent = `
    #bd-print-pages { display: none; }
    @media print {
      @page { size: ${wMm.toFixed(1)}mm ${hMm.toFixed(1)}mm; margin: 0; }
      html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
      body > *:not(#bd-print-pages) { display: none !important; }
      #bd-print-pages { display: block !important; }
      #bd-print-pages img { display: block; width: ${wMm.toFixed(1)}mm; height: ${hMm.toFixed(1)}mm; page-break-after: always; break-after: page; }
      #bd-print-pages img:last-child { page-break-after: auto; break-after: auto; }
    }`;
  document.head.appendChild(style);
  document.body.appendChild(holder);
  await Promise.all(Array.from(holder.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined)));

  const cleanup = () => {
    holder.remove();
    style.remove();
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  window.print();
  setTimeout(() => {
    // Some phones never fire afterprint: clean up later (the print screen has the pages by then).
    window.removeEventListener('afterprint', cleanup);
    cleanup();
  }, 60_000);
}
