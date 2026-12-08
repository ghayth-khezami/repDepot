import L from 'leaflet';
import { personSvg, type Gender } from './PersonIllustration';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Shopping-bag "order" illustration (soft 3D gradients), as an SVG string. */
export function orderSvg(px = 44, tone: 'pink' | 'violet' = 'pink'): string {
  const [a, b] = tone === 'pink' ? ['#F472B6', '#DB2777'] : ['#A78BFA', '#6D28D9'];
  const id = `o${tone}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${px}" height="${px}" aria-hidden="true">
<defs>
<linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
<linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs>
<ellipse cx="32" cy="58" rx="16" ry="3.5" fill="#1E1B4B" opacity=".18"/>
<path d="M22 22v-4a10 10 0 0 1 20 0v4" fill="none" stroke="${b}" stroke-width="4" stroke-linecap="round"/>
<path d="M12 22h40l-3.5 30a5 5 0 0 1-5 4.4H20.5a5 5 0 0 1-5-4.4z" fill="url(#${id}b)"/>
<path d="M12 22h40l-1 8H13z" fill="#fff" opacity=".18"/>
<path d="M15 24h14l-2 30h-7.5a4 4 0 0 1-4-3.5z" fill="url(#${id}s)"/>
<circle cx="24" cy="30" r="2.2" fill="#fff" opacity=".9"/><circle cx="40" cy="30" r="2.2" fill="#fff" opacity=".9"/>
<path d="M27 40c1.8 2.4 8.2 2.4 10 0" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>
</svg>`;
}

export type PinAlert = 'red' | 'yellow' | 'pulse' | null;

function wrap(inner: string, label?: string, alert?: PinAlert) {
  const ring = alert ? `<span class="bd-pin-alert bd-pin-alert--${alert}"></span>` : '';
  const name = label ? `<span class="bd-person-pin__name">${esc(label)}</span>` : '';
  return `<div class="bd-person-pin__wrap">${ring}${inner}${name}</div>`;
}

export function orderIcon(opts: { label?: string; alert?: PinAlert; tone?: 'pink' | 'violet' } = {}) {
  return L.divIcon({
    className: 'bd-person-pin',
    html: wrap(orderSvg(44, opts.tone), opts.label, opts.alert),
    iconSize: [60, 70],
    iconAnchor: [30, 60],
    popupAnchor: [0, -56],
  });
}

/** Full-body illustrations (public/pins): Monsieur / Madame, from the déposant's illustration choice. */
const FIGURE: Partial<Record<'F' | 'M', { src: string; w: number }>> = {
  M: { src: '/pins/monsieur.png', w: 23 },
  F: { src: '/pins/madame.png', w: 21 },
};
const FIGURE_H = 72;

/**
 * Déposant pin: the Monsieur / Madame illustration with the full name under it.
 * `shiftX` (px) moves the drawing sideways without moving the position: used to show several
 * déposants living at the same place side by side instead of on top of each other.
 */
export function personIcon(gender: Gender, label?: string, alert?: PinAlert, shiftX = 0) {
  const fig = gender === 'F' || gender === 'M' ? FIGURE[gender] : undefined;
  if (!fig) {
    return L.divIcon({
      className: 'bd-person-pin',
      html: wrap(personSvg(gender, 46), label, alert),
      iconSize: [96, 70],
      iconAnchor: [48 - shiftX, 62],
      popupAnchor: [shiftX, -58],
    });
  }
  const ring = alert ? `<span class="bd-pin-alert bd-pin-alert--figure bd-pin-alert--${alert}"></span>` : '';
  const name = label ? `<span class="bd-person-pin__name bd-person-pin__name--full">${esc(label)}</span>` : '';
  return L.divIcon({
    className: 'bd-person-pin',
    html: `<div class="bd-person-pin__wrap bd-person-pin__wrap--figure">${ring}<img src="${fig.src}" alt="" width="${fig.w}" height="${FIGURE_H}" draggable="false" />${name}</div>`,
    iconSize: [96, FIGURE_H + 34],
    // The feet are the exact position.
    iconAnchor: [48 - shiftX, FIGURE_H],
    popupAnchor: [shiftX, -FIGURE_H + 4],
  });
}

/** Shop storefront illustration (awning + window + door), same soft 3D style as the order bag. */
export function shopSvg(px = 56): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${px}" height="${px}" aria-hidden="true">
<defs>
<linearGradient id="shw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#EDE9FE"/></linearGradient>
<linearGradient id="sha" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F472B6"/><stop offset="1" stop-color="#DB2777"/></linearGradient>
<linearGradient id="shd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A78BFA"/><stop offset="1" stop-color="#6D28D9"/></linearGradient>
<linearGradient id="shg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E0F2FE"/><stop offset="1" stop-color="#BAE6FD"/></linearGradient>
</defs>
<ellipse cx="32" cy="58.5" rx="22" ry="3.5" fill="#1E1B4B" opacity=".18"/>
<rect x="10" y="24" width="44" height="33" rx="3" fill="url(#shw)" stroke="#C4B5FD" stroke-width="1.5"/>
<path d="M7 14h50l-2.5 12H9.5z" fill="url(#sha)"/>
<path d="M7 14h50v-2.5a3.5 3.5 0 0 0-3.5-3.5h-43A3.5 3.5 0 0 0 7 11.5z" fill="#6D28D9"/>
<path d="M9.5 26a4.2 4.2 0 0 0 8.4 0a4.2 4.2 0 0 0 8.4 0a4.2 4.2 0 0 0 8.4 0a4.2 4.2 0 0 0 8.4 0a4.2 4.2 0 0 0 8.4 0a4.2 4.2 0 0 0 2.5 0" fill="#fff" opacity=".95"/>
<path d="M17.9 14l-1.6 12M26.3 14l-.8 12M34.7 14v12M43.1 14l.8 12" stroke="#fff" stroke-width="2.6" opacity=".55"/>
<rect x="14" y="34" width="18" height="13" rx="2" fill="url(#shg)" stroke="#93C5FD" stroke-width="1.2"/>
<path d="M16 44l5-6M20 45l7-8" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".9"/>
<rect x="37" y="34" width="12" height="23" rx="2" fill="url(#shd)"/>
<circle cx="46" cy="46" r="1.3" fill="#fff"/>
</svg>`;
}

/** The shop on the order map: storefront + the number of in-shop sales under it (one pin for all of them). */
export function shopIcon(count: number) {
  const label = `${count} vente${count > 1 ? 's' : ''}`;
  return L.divIcon({
    className: 'bd-person-pin bd-shop-pin',
    html: `<div class="bd-person-pin__wrap bd-shop-pin__wrap">${shopSvg(56)}<span class="bd-shop-pin__count">${esc(label)}</span></div>`,
    iconSize: [84, 86],
    iconAnchor: [42, 60],
    popupAnchor: [0, -56],
  });
}
