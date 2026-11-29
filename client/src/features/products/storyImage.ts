
/** Instagram story format. */
export const STORY_W = 1080;
export const STORY_H = 1920;

export type StoryTheme = 'rose' | 'violet' | 'creme';

export const STORY_THEMES: Record<StoryTheme, { label: string; bg: [string, string, string]; ink: string; sub: string; accent: string; pill: string; pillInk: string; swatch: string }> = {
  rose: { label: 'Rose', bg: ['#FFE4F1', '#FBCFE8', '#F9A8D4'], ink: '#4A1236', sub: '#9D174D', accent: '#DB2777', pill: '#BE185D', pillInk: '#FFFFFF', swatch: 'linear-gradient(135deg,#FFE4F1,#F9A8D4)' },
  violet: { label: 'Violet', bg: ['#4C1D95', '#6D28D9', '#DB2777'], ink: '#FFFFFF', sub: '#EDE9FE', accent: '#FBCFE8', pill: '#FFFFFF', pillInk: '#6D28D9', swatch: 'linear-gradient(135deg,#4C1D95,#DB2777)' },
  creme: { label: 'Crème', bg: ['#FFFBF5', '#FDF2E9', '#F5E6D8'], ink: '#2D2346', sub: '#7C5E4C', accent: '#E04672', pill: '#2D2346', pillInk: '#FFFFFF', swatch: 'linear-gradient(135deg,#FFFBF5,#F5E6D8)' },
};

export interface StoryProduct {
  name: string;
  description?: string | null;
  /** Not printed on the story any more (kept for callers). */
  priceMillimes?: number;
  ref?: string | null;
  category?: string | null;
  photoUrl?: string | null;
  url: string;
  isDepot?: boolean;
}


function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Word-wrap into at most `maxLines` lines (last one with "…"). */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxW) line = test;
    else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (ctx.measureText(`${last}…`).width > maxW && last.length) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.trimEnd()}…`;
    return kept;
  }
  return lines;
}

/** Photo as a bitmap (CORS fetch). null → a soft placeholder is drawn instead. */
async function loadPhoto(url?: string | null): Promise<ImageBitmap | HTMLImageElement | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { mode: 'cors', cache: 'no-store' }); // fresh copy: a cached <img> response may lack CORS headers
    if (!res.ok) throw new Error(String(res.status));
    const blob = await res.blob();
    if ('createImageBitmap' in window) return await createImageBitmap(blob);
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

function drawCover(ctx: CanvasRenderingContext2D, img: ImageBitmap | HTMLImageElement, x: number, y: number, w: number, h: number) {
  const iw = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const ih = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

/** Shop logo (light version with « BÉBÉ-DÉPÔT by Mme Khezami »), from the app's public files. */
async function loadLogo(): Promise<ImageBitmap | HTMLImageElement | null> {
  try {
    const res = await fetch('/app-icon-512.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    if ('createImageBitmap' in window) return await createImageBitmap(blob);
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

/**
 * Renders the story (1080×1920 PNG): logo, product photo, name, description and
 * « Disponible chez bebedepot.tn » — the link itself is added in Instagram (« Lien » sticker).
 */
export async function renderStory(p: StoryProduct, theme: StoryTheme): Promise<Blob> {
  const t = STORY_THEMES[theme];
  try {
    await document.fonts?.load('900 80px Nunito');
    await document.fonts?.load('700 40px Nunito');
  } catch {
    /* system font fallback */
  }
  const canvas = document.createElement('canvas');
  canvas.width = STORY_W;
  canvas.height = STORY_H;
  const ctx = canvas.getContext('2d')!;
  const font = (weight: number, size: number) => `${weight} ${size}px Nunito, "Segoe UI", system-ui, sans-serif`;
  const [photo, logo] = await Promise.all([loadPhoto(p.photoUrl), loadLogo()]);

  // Background: theme gradient + soft light spots + sparkles
  const g = ctx.createLinearGradient(0, 0, STORY_W, STORY_H);
  g.addColorStop(0, t.bg[0]);
  g.addColorStop(0.55, t.bg[1]);
  g.addColorStop(1, t.bg[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, STORY_W, STORY_H);
  ctx.fillStyle = '#FFFFFF';
  ctx.globalAlpha = 0.16;
  for (const [x, y, r] of [[960, 260, 300], [90, 1500, 340], [880, 1820, 220]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.55;
  for (const [x, y, r] of [[150, 170, 22], [930, 520, 16], [110, 1180, 14], [985, 1260, 24], [210, 1840, 18]] as const) sparkle(ctx, x, y, r);
  ctx.globalAlpha = 1;

  // Logo badge (top centre)
  const lg = 250;
  const lx = (STORY_W - lg) / 2;
  const ly = 70;
  ctx.save();
  ctx.shadowColor = 'rgba(76, 29, 149, 0.28)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  roundRect(ctx, lx - 10, ly - 10, lg + 20, lg + 20, 66);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, lx, ly, lg, lg, 58);
  ctx.clip();
  if (logo) ctx.drawImage(logo, lx, ly, lg, lg);
  else {
    ctx.fillStyle = '#F3E8FF';
    ctx.fillRect(lx, ly, lg, lg);
    ctx.fillStyle = '#6D28D9';
    ctx.font = font(900, 46);
    ctx.textAlign = 'center';
    ctx.fillText('BÉBÉ-DÉPÔT', STORY_W / 2, ly + lg / 2 + 16);
  }
  ctx.restore();

  // Photo card
  const px = 120;
  const py = ly + lg + 70;
  const pw = STORY_W - 2 * px;
  const ph = pw;
  ctx.save();
  ctx.shadowColor = 'rgba(30, 27, 75, 0.3)';
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 28;
  roundRect(ctx, px, py, pw, ph, 60);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, px + 16, py + 16, pw - 32, ph - 32, 46);
  ctx.clip();
  if (photo) drawCover(ctx, photo, px + 16, py + 16, pw - 32, ph - 32);
  else {
    const pg = ctx.createLinearGradient(px, py, px + pw, py + ph);
    pg.addColorStop(0, '#F5F0FF');
    pg.addColorStop(1, '#FFE4F1');
    ctx.fillStyle = pg;
    ctx.fillRect(px, py, pw, ph);
    ctx.font = font(800, 220);
    ctx.textAlign = 'center';
    ctx.fillText('🧸', STORY_W / 2, py + ph / 2 + 80);
  }
  ctx.restore();

  // Name + description, centred between the photo and the « Disponible » pill
  const ctaH = 118;
  const ctaY = STORY_H - 110 - ctaH;
  ctx.textAlign = 'center';
  ctx.font = font(900, 70);
  const nameLines = wrap(ctx, p.name, STORY_W - 180, 2);
  ctx.font = font(700, 38);
  const descLines = p.description?.trim() ? wrap(ctx, p.description.trim(), STORY_W - 220, 3) : [];
  const blockH = nameLines.length * 82 + (descLines.length ? 24 + descLines.length * 52 : 0);
  const top = py + ph;
  let y = top + Math.max(40, (ctaY - top - blockH) / 2) + 62;
  ctx.fillStyle = t.ink;
  ctx.font = font(900, 70);
  for (const line of nameLines) {
    ctx.fillText(line, STORY_W / 2, y);
    y += 82;
  }
  if (descLines.length) {
    y += 12;
    ctx.fillStyle = t.sub;
    ctx.font = font(700, 38);
    for (const line of descLines) {
      ctx.fillText(line, STORY_W / 2, y);
      y += 52;
    }
  }

  // « Disponible chez bebedepot.tn » pill (put Instagram's « Lien » sticker on it)
  ctx.font = font(900, 46);
  const label = 'Disponible chez bebedepot.tn';
  const cw = ctx.measureText(label).width + 150;
  const cx = (STORY_W - cw) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(30, 27, 75, 0.3)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  roundRect(ctx, cx, ctaY, cw, ctaH, ctaH / 2);
  ctx.fillStyle = t.pill;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = t.pillInk;
  ctx.textAlign = 'left';
  ctx.font = font(900, 46);
  ctx.fillText('🛍️', cx + 44, ctaY + 75);
  ctx.fillText(label, cx + 112, ctaY + 76);
  ctx.textAlign = 'center';
  ctx.fillStyle = t.ink;
  ctx.globalAlpha = 0.85;
  ctx.font = font(800, 32);
  ctx.fillText('Visitez-nous sur bebedepot.tn 💜', STORY_W / 2, ctaY + ctaH + 62);
  ctx.globalAlpha = 1;

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image impossible'))), 'image/png'));
}
