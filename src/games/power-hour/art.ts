/** The studio: turntable, waveform, record sleeve. Original SVG. */
import { h } from '../../ui/dom';
import { isWaterRound } from './engine';

export function svg(cls: string, box: string, inner: string, attrs = ''): HTMLElement {
  const el = h('span', { class: cls, attrs: { 'aria-hidden': 'true' } });
  el.innerHTML = `<svg viewBox="${box}" ${attrs}>${inner}</svg>`;
  return el;
}

const circle = (r: number, attrs: string): string => `<circle r="${r}" ${attrs}/>`;

/** The record, centred on 0,0 with radius 92. The print on the label shows which way it turns. */
const RECORD = `
  ${circle(92, 'fill="#11181d"')}
  ${[62, 66, 70, 74, 78, 82].map((r) => circle(r, 'fill="none" stroke="#2b363d" stroke-width="1.1"')).join('')}
  <path d="M0 0L-52 -76A92 92 0 0 1 -29 -87.300Z M0 0L52 76A92 92 0 0 1 29 87.300Z" fill="#fff" opacity=".07"/>
  ${circle(58, 'fill="#ff5b2e"')}
  ${circle(54, 'fill="none" stroke="#11181d" stroke-width="1" stroke-dasharray="2 3.655"')}
  <path d="M-5 -46H5L0 -39Z" fill="#11181d"/>`;

/** The arm hangs straight down from its pivot at 0,0; the needle is 118 below. */
const ARM = `
  <rect x="-7" y="-27" width="14" height="15" rx="2" fill="#4c5a61"/>
  <path d="M0 -14V70Q0 84 -5 96L-7 104" fill="none" stroke="#6f7d83" stroke-width="7" stroke-linecap="round"/>
  <path d="M-1.500 -10V70Q-1.500 83 -6 95" fill="none" stroke="#c4ced1" stroke-width="2" stroke-linecap="round"/>
  <path d="M-13 98L0 101L-1 121L-9 122Z" fill="#11181d"/>
  <path d="M-9 109L-2 110" stroke="#ff5b2e" stroke-width="3"/>`;

const PIVOT = { x: 205, y: 32 };
/** Arm angles: beside the record, on the first groove, at the label. */
export const ARM_REST = 1;
const ARM_IN = 13;
const ARM_LABEL = 28;
export const armAngle = (done: number): number => ARM_IN + (ARM_LABEL - ARM_IN) * Math.max(0, Math.min(1, done));

const PLINTH = `
  <rect x="1" y="3" width="228" height="201" rx="9" fill="#a9b5b9"/>
  <rect x="1" y="1" width="228" height="198" rx="9" fill="#f3f6f6" stroke="#b7c3c6"/>
  <circle cx="100" cy="100" r="96.500" fill="#8d9a9f"/>
  <circle cx="100" cy="100" r="94.700" fill="none" stroke="#11181d" stroke-width="1.600" stroke-dasharray="1 8.917"/>
  <circle cx="${PIVOT.x}" cy="${PIVOT.y}" r="17" fill="#d3dbdd" stroke="#b7c3c6"/>
  <rect x="213" y="140" width="5" height="46" rx="2.500" fill="#c2ccce"/><rect x="208.500" y="158" width="14" height="8" rx="1.500" fill="#11181d"/>`;

export interface Deck {
  el: HTMLElement;
  /** Turns when the needle scratches. */
  record: SVGGElement;
  arm: SVGGElement;
  ring: SVGCircleElement;
  num: SVGTextElement;
  unit: SVGTextElement;
}

export function deck(): Deck {
  const el = svg(
    'ph-table',
    '0 0 230 205',
    `${PLINTH}
    <g transform="translate(100 100)"><g class="ph-record">${RECORD}</g>
      <circle class="ph-ring" r="88" fill="none" stroke="#ff5b2e" stroke-width="5" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="100" transform="rotate(-90)"/>
      <text class="ph-num" y="20" text-anchor="middle"></text><text class="ph-unit" y="39" text-anchor="middle"></text>
    </g>
    <g transform="translate(${PIVOT.x} ${PIVOT.y})"><g class="ph-arm">${ARM}</g><circle r="8" fill="#8d9a9f"/><circle r="3" fill="#11181d"/></g>`,
  );
  const get = <T extends Element>(s: string): T => el.querySelector(s) as T;
  return { el, record: get('.ph-record'), arm: get('.ph-arm'), ring: get('.ph-ring'), num: get('.ph-num'), unit: get('.ph-unit') };
}

/** Bar heights 0.3 to 1, the same every time. */
const level = (i: number): number => {
  const x = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
  return 0.34 + 0.4 * x + 0.26 * Math.abs(Math.sin(i * 0.35));
};

/**
 * The hour as a waveform. Played bars are tall and orange, the round being played has a frame, bars to come are half
 * height, water rounds are split in two, and rounds nobody heard are flat.
 */
export function wave(total: number, round: number, missed: readonly number[], over = false): HTMLElement {
  const gone = new Set(missed);
  let out = '';
  for (let r = 1; r <= total; r++) {
    const x = (r - 1) * 6 + 1;
    const now = r === round && !over;
    const heard = r <= round && !gone.has(r);
    const top = gone.has(r) ? 3 : level(r) * (heard ? 36 : 27);
    const fill = heard ? '#ff5b2e' : gone.has(r) ? '#8d9a9f' : '#3a4a55';
    if (now) out += `<rect x="${x - 1.6}" y="0" width="7.200" height="40" fill="#fff"/>`;
    if (isWaterRound(r) && !gone.has(r)) out += `<rect x="${x}" y="${38 - top}" width="4" height="${top - 9}" fill="${fill}"/><rect x="${x}" y="33" width="4" height="5" fill="${now ? '#11181d' : '#dfe5e6'}"/>`;
    else out += `<rect x="${x}" y="${38 - top}" width="4" height="${top}" fill="${fill}"/>`;
  }
  return svg('ph-bars', `0 0 ${total * 6} 40`, out, 'preserveAspectRatio="none"');
}

/** Level of a twist as a small meter: 1 to 4 bars. */
export const meter = (n: number): HTMLElement =>
  svg('ph-meter', '0 0 26 16', [1, 2, 3, 4].map((i) => `<rect x="${(i - 1) * 7}" y="${12 - i * 3}" width="5" height="${4 + i * 3}" fill="${i <= n ? '#ff5b2e' : 'none'}" stroke="#11181d"/>`).join(''));

export const drop = (): HTMLElement => svg('ph-drop', '0 0 20 24', '<path d="M10 1Q18 11 18 16A8 7.500 0 0 1 2 16Q2 11 10 1Z" fill="currentColor"/>');

/** The front of the sleeve, with the record half out. */
export const sleeveArt = (): HTMLElement =>
  svg(
    'ph-cover-art',
    '0 0 300 200',
    `<g transform="translate(200 100)">${RECORD}</g><rect width="200" height="200" fill="#11181d"/>
    ${Array.from({ length: 15 }, (_, i) => `<rect x="${14 + i * 11.7}" y="${186 - level(i + 1) * 88}" width="8" height="${level(i + 1) * 88}" fill="${i < 12 ? '#ff5b2e' : '#3a4a55'}"/>`).join('')}
    <text class="ph-w" x="14" y="42" font-size="29" fill="#dfe5e6">POWER</text><text class="ph-w" x="14" y="72" font-size="29" fill="#dfe5e6">HOUR</text>`,
  );

export function renderHero(): HTMLElement {
  return svg(
    'ph-hero',
    '0 0 360 232',
    `<rect y="186" width="360" height="46" fill="#11181d"/>
    ${Array.from({ length: 56 }, (_, i) => `<rect x="${13 + i * 6}" y="${224 - level(i + 1) * 29}" width="4" height="${level(i + 1) * 29}" fill="${i < 22 ? '#ff5b2e' : '#3a4a55'}"/>`).join('')}
    <g transform="translate(6 2) scale(.88)">${PLINTH}<g transform="translate(100 100)">${RECORD}
      <circle r="88" fill="none" stroke="#ff5b2e" stroke-width="5" pathLength="100" stroke-dasharray="38 100" transform="rotate(-90)"/>
      <text class="ph-w" y="20" text-anchor="middle" font-size="55" fill="#11181d">37</text></g>
      <g transform="translate(${PIVOT.x} ${PIVOT.y}) rotate(${armAngle(0.38)})">${ARM}<circle r="8" fill="#8d9a9f"/><circle r="3" fill="#11181d"/></g></g>
    <text class="ph-w" x="219" y="60" font-size="29" fill="#11181d">POWER</text><text class="ph-w" x="219" y="92" font-size="29" fill="#11181d">HOUR</text>
    <text class="ph-m" x="220" y="124" font-size="14" fill="#11181d">One sip a round.</text><text class="ph-m" x="220" y="143" font-size="14" fill="#11181d">Every tenth one</text><text class="ph-m" x="220" y="162" font-size="14" fill="#11181d">is water.</text>`,
  );
}
