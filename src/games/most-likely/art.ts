/** Drawings for Most Likely To: title art, ballot box, envelope. Original SVG, no outside artwork. */
import { h } from '../../ui/dom';

const svg = (cls: string, viewBox: string, inner: string): HTMLElement => {
  const el = h('div', { class: cls, attrs: { 'aria-hidden': 'true' } });
  el.innerHTML = `<svg viewBox="${viewBox}" fill="none" stroke-linejoin="round">${inner}</svg>`;
  return el;
};

/** Points of a scalloped wax seal. */
function wax(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rr = r * (i % 2 ? 0.9 : 1.04);
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return `<path d="M${pts.join('L')}Z" fill="#8d1f2d"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.72).toFixed(1)}" stroke="#c25564" stroke-width="1.5"/>`;
}

const star = (cx: number, cy: number, r: number, fill: string): string => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.42 : r;
    return `${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)}`;
  });
  return `<path d="M${pts.join('L')}Z" fill="${fill}"/>`;
};

/** Title art: stage curtains, a spotlight and the envelope with the name of the game on its card. */
export function renderHero(): HTMLElement {
  const folds = (x0: number, dir: 1 | -1) =>
    Array.from({ length: 5 }, (_, i) => {
      const x = x0 + dir * i * 17;
      const end = x0 + dir * i * 10 - dir * 4;
      return `<path d="M${x} 0Q${x + dir * 9} 120 ${end} 220" stroke="${i % 2 ? '#1f4d3c' : '#0b1e17'}" stroke-width="7"/>`;
    }).join('');
  const el = svg(
    'aw-hero',
    '0 0 400 220',
    `<rect width="400" height="220" fill="#0c2019"/>
     <path d="M200 -40L62 220H338Z" fill="#f1dca3" opacity=".16"/>
     <ellipse cx="200" cy="207" rx="140" ry="11" fill="#f1dca3" opacity=".2"/>
     <path d="M0 0H96Q92 130 52 220H0Z" fill="#173a2d"/>${folds(6, 1)}
     <path d="M400 0H304Q308 130 348 220H400Z" fill="#173a2d"/>${folds(394, -1)}
     <path d="M0 0H400V14Q375 34 350 14Q325 34 300 14Q275 34 250 14Q225 34 200 14Q175 34 150 14Q125 34 100 14Q75 34 50 14Q25 34 0 14Z" fill="#1f4d3c" stroke="#d9b45b" stroke-width="2"/>
     <path d="M96 112L200 58L304 112V204H96Z" fill="#8f6d25"/>
     <rect x="112" y="46" width="176" height="130" fill="#fbf5e4"/><rect x="118" y="52" width="164" height="118" stroke="#d9b45b" stroke-width="1.5"/>
     <text x="200" y="86" font-size="30" text-anchor="middle" fill="#10281f">Most</text>
     <text x="200" y="119" font-size="30" text-anchor="middle" fill="#10281f">Likely To</text>
     <path d="M96 112L176 164L96 204Z" fill="#c9a247"/><path d="M304 112L224 164L304 204Z" fill="#c9a247"/>
     <path d="M96 204L182 146Q200 136 218 146L304 204Z" fill="#e6c572"/>
     ${wax(200, 170, 17)}${star(200, 170, 8, '#fbf5e4')}`,
  );
  el.setAttribute('role', 'img');
  el.removeAttribute('aria-hidden');
  el.setAttribute('aria-label', 'Most Likely To');
  return el;
}

/** The ballot box. With `drop`, a sealed ballot falls through the slot once. */
export function ballotBox(drop: boolean): HTMLElement {
  return svg(
    `aw-box${drop ? ' drop' : ''}`,
    '0 0 160 130',
    `<clipPath id="aw-slot"><rect y="-80" width="160" height="142"/></clipPath>
     <path d="M22 62L36 48H124L138 62Z" fill="#c9a247"/><rect x="52" y="53" width="56" height="5" rx="2" fill="#241803"/>
     <g clip-path="url(#aw-slot)"><g class="aw-box-ballot"><rect x="58" y="14" width="44" height="42" fill="#fbf5e4"/><path d="M58 14L80 34L102 14" stroke="#d9b45b" stroke-width="2"/>${wax(80, 34, 7)}</g></g>
     <rect x="22" y="62" width="116" height="62" fill="#d9b45b"/><path d="M22 62H138V67H22Z" fill="#8f6d25"/>
     <rect x="29" y="74" width="102" height="43" stroke="#8f6d25" stroke-width="2"/>${star(80, 95, 14, '#8f6d25')}`,
  );
}

/** The winner's envelope. Toggle `open` on `el`: the flap lifts and the card slides out (transforms only). */
export class Envelope {
  readonly el: HTMLElement;
  readonly nameBox = h('div', { class: 'aw-names' });
  readonly name = h('span', { class: 'aw-name' });
  readonly line = h('p', { class: 'aw-env-line' });
  readonly seal = h('div', { class: 'aw-seal' });

  constructor() {
    this.nameBox.append(this.name);
    const front = svg('aw-env-front', '0 0 300 130', `<path d="M0 0L118 74L0 130Z" fill="#c9a247"/><path d="M300 0L182 74L300 130Z" fill="#c9a247"/><path d="M0 130L128 52Q150 42 172 52L300 130Z" fill="#e6c572"/>`);
    const flap = svg('aw-env-flap', '0 0 300 86', `<path d="M0 0H300L164 80Q150 88 136 80Z" fill="#edd08a" stroke="#8f6d25"/>`);
    const back = svg('aw-env-back', '0 0 300 214', `<path class="aw-env-lift" d="M0 86L138 6Q150 0 162 6L300 86Z" fill="#a98432"/><rect y="84" width="300" height="130" fill="#8f6d25"/>`);
    this.el = h('div', { class: 'aw-env' }, back, h('div', { class: 'aw-env-card' }, this.line, this.nameBox), front, flap, this.seal);
  }
}
