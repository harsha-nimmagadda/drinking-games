/** Tavern art, all drawn for this game: the pewter tankard, candles, role tokens and the title picture. */
import { h, svgEl, svgFragment } from '../../ui/dom';
import { backSvg, faceSvg } from './cards';

const INK = '#2a1a10';
const STOCK = '#efe0bd';
const PEWTER = '#a9adad';
const PEWTER_LIGHT = '#cfd3d1';
const PEWTER_DARK = '#7b8182';
const ALE = '#b06a1c';

const draw = (viewBox: string, inner: string): SVGSVGElement => svgEl('svg', { viewBox, 'aria-hidden': 'true' }, ...svgFragment(inner));

let ids = 0;

/** Height of the window in the side of the tankard. */
const PANE = 66;

const FOAM = `<path d="M24 24Q16 22 19 13Q24 5 33 9Q38 0 49 4Q58-3 67 4Q79 0 83 9Q93 8 93 17Q93 24 86 25Q88 38 83 41Q78 40 79 30Q70 28 66 32Q64 45 59 44Q54 42 56 30Q44 27 36 31Q35 38 31 37Q27 35 29 27Z" fill="${STOCK}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M34 16Q40 11 46 15M56 13Q62 9 69 14M78 17Q82 14 86 17" stroke="${INK}" stroke-width="2" fill="none"/>`;

/**
 * The Cup: a pewter tankard with a horn window, so everyone sees how full it is. `kings` 0..4 fills it a quarter each;
 * at 4 the foam runs over the brim.
 */
export class Tankard {
  readonly el: HTMLElement;
  private ale: SVGElement;

  constructor(kings = 0) {
    const id = `rr-pane-${++ids}`;
    const art = draw(
      '0 -4 130 136',
      `<path d="M92 46Q124 42 122 72Q120 100 90 100L91 90Q109 90 110 71Q111 54 93 56Z" fill="${PEWTER}" stroke="${INK}" stroke-width="3.500"/>
<path d="M20 26H94L98 120Q58 132 16 120Z" fill="${PEWTER}" stroke="${INK}" stroke-width="3.500" stroke-linejoin="round"/>
<path d="M26 32L23 118M31 32L29 120M88 32L91 118" stroke="${PEWTER_LIGHT}" stroke-width="3"/><path d="M82 32L85 120" stroke="${PEWTER_DARK}" stroke-width="3"/>
<clipPath id="${id}"><path d="M38 44Q57 38 76 44L78 108Q57 114 36 108Z"/></clipPath>
<path d="M38 44Q57 38 76 44L78 108Q57 114 36 108Z" fill="#3b2818"/>
<g clip-path="url(#${id})"><g class="rr-ale"><rect x="30" y="44" width="56" height="${PANE + 8}" fill="${ALE}"/><path d="M30 44Q38 39 46 44T62 44T78 44T94 44V51H30Z" fill="${STOCK}"/><path d="M44 62V72M52 80V94M64 58V66M69 78V90" stroke="#d99a45" stroke-width="2.500"/></g></g>
<path d="M36 92.500H46M36.500 76H46M37 59.500H46" stroke="${STOCK}" stroke-width="2.500"/>
<path d="M38 44Q57 38 76 44L78 108Q57 114 36 108Z" fill="none" stroke="${INK}" stroke-width="3"/>
<path d="M17 26Q57 18 97 26L96 34Q57 27 18 34Z" fill="${PEWTER_LIGHT}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M15 114Q57 126 99 114L100 122Q57 135 14 122Z" fill="${PEWTER_DARK}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
<g class="rr-foam">${FOAM}</g>`,
    );
    this.ale = art.querySelector('.rr-ale')!;
    this.el = h('div', { class: 'rr-tankard' }, art);
    this.set(kings);
  }

  set(kings: number): void {
    this.ale.style.transform = `translateY(${((4 - kings) / 4) * PANE}px)`;
    this.el.classList.toggle('empty', kings === 0);
    this.el.classList.toggle('full', kings >= 4);
  }
}

/** The tankard after the fourth king: on its side, a last drop on the table. */
export const emptiedTankard = (): SVGSVGElement =>
  draw(
    '0 0 220 118',
    `<path d="M10 104Q60 96 120 102T214 100" stroke="${INK}" stroke-width="3" fill="none"/>
<path d="M150 98Q170 92 196 96Q212 99 200 104Q176 110 152 105Q142 102 150 98Z" fill="${ALE}" stroke="${INK}" stroke-width="2.500"/><path d="M160 100Q172 97 184 99" stroke="${STOCK}" stroke-width="2" fill="none"/>
<path d="M86 34Q84 4 112 8Q136 12 132 40L122 38Q124 20 110 18Q96 18 97 34Z" fill="${PEWTER}" stroke="${INK}" stroke-width="3.500"/>
<path d="M40 34L142 28Q150 64 142 101L40 98Q34 66 40 34Z" fill="${PEWTER}" stroke="${INK}" stroke-width="3.500" stroke-linejoin="round"/>
<path d="M50 42L134 37M50 48L134 44" stroke="${PEWTER_LIGHT}" stroke-width="3"/><path d="M50 90L134 93" stroke="${PEWTER_DARK}" stroke-width="3"/>
<ellipse cx="142" cy="64.500" rx="13" ry="37" fill="#3b2818" stroke="${INK}" stroke-width="3.500"/><path d="M137 92Q143 98 149 88" stroke="${ALE}" stroke-width="4" fill="none"/>
<path d="M44 32Q36 66 44 99L34 98Q27 66 34 33Z" fill="${PEWTER_DARK}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
<path d="M62 54H112Q116 68 112 82H62Q58 68 62 54Z" fill="#3b2818" stroke="${INK}" stroke-width="3"/>
<path d="M176 74Q182 84 177 88Q171 88 172 82Z" fill="${ALE}" stroke="${INK}" stroke-width="2"/>`,
  );

export const candle = (cls = ''): HTMLElement =>
  h(
    'span',
    { class: `rr-candle ${cls}`.trim(), attrs: { 'aria-hidden': 'true' } },
    draw(
      '0 0 40 84',
      `<path class="rr-smoke" d="M20 24Q14 17 20 11T19 1" stroke="${PEWTER_LIGHT}" stroke-width="2.500" fill="none" stroke-linecap="round"/>
<g class="rr-flame"><path d="M20 4Q30 16 26 25Q20 31 14 25Q10 17 20 4Z" fill="#e8a33a" stroke="${INK}" stroke-width="2.500"/><path d="M20 15Q24 21 20 26Q16 21 20 15Z" fill="${STOCK}"/></g>
<path d="M20 26V34" stroke="${INK}" stroke-width="2.500"/><path d="M12 34Q20 30 28 34V70H12Z" fill="${STOCK}" stroke="${INK}" stroke-width="2.500"/><path d="M12 38Q15 40 15 48Q17 52 18 46V37M23 36V43" stroke="${INK}" stroke-width="1.600" fill="none"/>
<path d="M5 68H35L31 80H9Z" fill="${PEWTER}" stroke="${INK}" stroke-width="2.500" stroke-linejoin="round"/>`,
    ),
  );

export type TokenKind = 'thumb' | 'quiz' | 'mate';
const TOKEN: Record<TokenKind, string> = {
  thumb: `<path d="M8 11.500H11.500V20H8ZM12.500 11.500L15 5.500Q18 5.500 17.300 10H21Q22 14 20 19.500L13 20Z" fill="${INK}"/>`,
  quiz: `<path d="M10 11Q10 6 14.500 6T19 10.500Q19 13 16 14.200Q14.600 15 14.600 17" stroke="${INK}" stroke-width="2.800" fill="none"/><circle cx="14.600" cy="21" r="1.800" fill="${INK}"/>`,
  mate: `<g fill="none" stroke="${INK}" stroke-width="2.400"><rect x="5.500" y="10" width="10.500" height="8" rx="4"/><rect x="12" y="10" width="10.500" height="8" rx="4"/></g>`,
};
/** A stamped pewter token. */
export const token = (kind: TokenKind, label: string): HTMLElement =>
  h(
    'span',
    { class: 'rr-token', attrs: { role: 'img', 'aria-label': label, title: label } },
    draw('0 0 28 28', `<circle cx="14" cy="14" r="12.500" fill="${PEWTER_LIGHT}" stroke="${INK}" stroke-width="2"/><circle cx="14" cy="14" r="10.300" fill="none" stroke="${PEWTER_DARK}" stroke-width="1"/>${TOKEN[kind]}`),
  );

/** One small crown per king: solid once it has been drawn. */
export function crowns(kings: number): HTMLElement {
  return h(
    'span',
    { class: 'rr-crowns', attrs: { 'aria-hidden': 'true' } },
    ...Array.from({ length: 4 }, (_, i) =>
      draw('0 0 24 20', `<path d="M3 17L2 5L8 10L12 2L16 10L22 5L21 17Z" fill="${i < kings ? STOCK : 'none'}" stroke="${STOCK}" stroke-width="2" stroke-linejoin="round" opacity="${i < kings ? 1 : 0.6}"/>`),
    ),
  );
}

/** Title picture: the table from above, the ring round the tankard, and the fourth king in the light. */
export function renderHero(): HTMLElement {
  const backs: SVGElement[] = [];
  for (let i = 0; i < 22; i++) {
    if (i === 5) continue; // the king has been pulled from here
    const a = (i / 22) * Math.PI * 2;
    const card = backSvg();
    const g = svgEl('g', { transform: `translate(${(196 + Math.sin(a) * 128).toFixed(1)} ${(128 - Math.cos(a) * 92).toFixed(1)}) rotate(${((a * 180) / Math.PI).toFixed(1)}) scale(.36) translate(-50 -70)` });
    g.append(...card.childNodes);
    backs.push(g);
  }
  const king = svgEl('g', { transform: 'translate(384 118) rotate(9) scale(1.05) translate(-50 -70)' });
  king.append(...faceSvg({ r: 13, s: 'H' }).childNodes);
  const cup = svgEl('g', { transform: 'translate(137 66)' });
  cup.append(...new Tankard(3).el.firstElementChild!.childNodes);
  const title = svgEl('text', { x: 240, y: 288, 'text-anchor': 'middle', class: 'rr-hero-title' });
  title.textContent = 'Ring of Rules';
  const planks = svgFragment(
    `<rect width="480" height="310" fill="#6b4122"/><path d="M0 62H480M0 124H480M0 186H480M0 248H480" stroke="#3c2110" stroke-width="3"/>
<path d="M0 20Q120 10 230 24T480 16M0 44Q160 52 300 40T480 46M0 84Q110 74 250 90T480 80M0 106Q180 114 330 102T480 110M0 146Q140 156 260 142T480 152M0 168Q90 162 210 172T480 166M0 208Q120 198 230 212T480 204M0 230Q170 238 310 226T480 234M0 270Q130 262 250 274T480 266M0 294Q180 300 320 290T480 296" stroke="#54301a" stroke-width="2" fill="none"/>`,
  );
  return h('div', { class: 'rr-hero', attrs: { role: 'img', 'aria-label': 'A ring of cards round a pewter tankard on an oak table' } }, svgEl('svg', { viewBox: '0 0 480 310' }, ...planks, ...backs, cup, king, title));
}
