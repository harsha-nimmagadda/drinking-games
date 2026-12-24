/** Pulp paperback artwork: the hat, the Boss, flat dice for the cover. Original SVG. */
import { h } from '../../ui/dom';

export function svg(cls: string, box: string, inner: string): HTMLElement {
  const el = h('span', { class: cls, attrs: { 'aria-hidden': 'true' } });
  el.innerHTML = `<svg viewBox="${box}">${inner}</svg>`;
  return el;
}

/** The hat, 100 x 62: brim, crown with a dent, a red band. */
const HAT = `<path d="M3 47Q22 55 50 55T97 47Q99 42 91 41L77 40L70 12Q66 4 57 8Q50 12 43 8Q34 4 30 12L23 40L9 41Q1 42 3 47Z" fill="#170c0a"/><path d="M25 31Q50 39 75 31L77 41Q50 48 23 41Z" fill="#b3271f"/><path d="M34 13Q31 20 29 29" stroke="#f2e3c2" stroke-width="2.500" fill="none" stroke-linecap="round" opacity=".55"/>`;

export const hat = (cls = 'sd-hat'): HTMLElement => svg(cls, '0 0 100 62', HAT);

/** Head and shoulders in a trench coat, 200 x 200. The face stays in the shadow of the brim. */
const BOSS = `
  <path d="M10 200Q14 138 62 122L100 142L138 122Q186 138 190 200Z" fill="#170c0a"/>
  <path d="M62 122L52 158L78 152L88 200H112L122 152L148 158L138 122L100 146Z" fill="#3a1a14"/>
  <path d="M92 146H108L113 200H87Z" fill="#b3271f"/>
  <path d="M68 70Q66 122 100 130Q134 122 132 70Z" fill="#cfae78"/>
  <path d="M100 70V130Q134 122 132 70Z" fill="#8f6a3c"/>
  <path d="M66 68H134V88Q100 100 66 88Z" fill="#170c0a"/>
  <path d="M76 86L92 90M124 86L108 90" stroke="#f2e3c2" stroke-width="3" stroke-linecap="round"/>
  <path d="M88 113Q101 117 114 110" stroke="#170c0a" stroke-width="4" fill="none" stroke-linecap="round"/>
  <g transform="translate(35 8) scale(1.3)">${HAT}</g>`;

export const bossFigure = (cls = 'sd-figure'): HTMLElement => svg(cls, '0 0 200 200', BOSS);

const PIP: Record<number, [number, number][]> = {
  5: [[-20, -20], [20, -20], [0, 0], [-20, 20], [20, 20]],
  2: [[-18, -18], [18, 18]],
};
function flatDie(x: number, y: number, r: number, v: number): string {
  return `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-32" y="-29" width="80" height="80" rx="13" fill="#170c0a" opacity=".6"/><rect x="-38" y="-38" width="76" height="76" rx="13" fill="#f2e3c2"/><path d="M-25 38H25Q38 38 38 25V-25L27 27Z" fill="#cfae78"/>${PIP[v]!.map(([a, b]) => `<circle cx="${a - 3}" cy="${b - 3}" r="7.500" fill="#7c1d1a"/>`).join('')}</g>`;
}

/** The front cover on the game page. */
export function renderHero(): HTMLElement {
  return svg(
    'sd-hero',
    '0 0 360 226',
    `<rect width="360" height="226" fill="#7c1d1a"/><path d="M360 0V226H142Z" fill="#170c0a"/><path d="M0 0H214L88 226H0Z" fill="#e0a526"/>
    <g transform="translate(-6 84) scale(.72)">${BOSS}</g>
    <text x="14" y="50" font-size="46" fill="#170c0a" class="sd-slab">SIP</text><text x="126" y="50" font-size="46" fill="#f2e3c2" class="sd-slab" stroke="#170c0a" stroke-width="7" paint-order="stroke" stroke-linejoin="round">DICE</text>
    <text x="16" y="76" font-size="19" fill="#7c1d1a" class="sd-cond">Pay the Boss</text>
    ${flatDie(190, 142, -14, 5)}${flatDie(286, 124, 16, 2)}
    <text x="346" y="212" font-size="22" fill="#f2e3c2" text-anchor="end" class="sd-cond">SEVEN: LEFT DRINKS</text>
    <g transform="translate(318 34)"><circle r="25" fill="#e0a526"/><text y="-2" font-size="13" fill="#170c0a" text-anchor="middle" class="sd-cond">Dice No.</text><text y="16" font-size="18" fill="#170c0a" text-anchor="middle" class="sd-slab">36</text></g>`,
  );
}
