/** The painted stall: wheel, barrel, bottle, glasses, prizes, title art. Original SVG, no outside artwork. */
import { h } from '../../ui/dom';
import type { GlassState } from './engine';
import type { PrizeArt } from './prizes';

export const C = { red: '#d63a2f', cream: '#fff3d6', teal: '#1c8f8a', amber: '#f0a422', ink: '#4a1d14', dark: '#2c0f0a' } as const;

const FONT = `font-family="Nunito, sans-serif" font-weight="900"`;

export function svg(cls: string, viewBox: string, inner: string, label?: string): HTMLElement {
  const el = h('div', { class: cls, attrs: label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' } });
  el.innerHTML = `<svg viewBox="${viewBox}" fill="none" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`;
  return el;
}

const f = (n: number): string => n.toFixed(1);
/** Point at `deg` clockwise from the top. */
export const at = (deg: number, r: number): [number, number] => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)];
const pt = (deg: number, r: number): string => at(deg, r).map(f).join(' ');

/** Slice (or, with `r0`, a piece of a ring) from `a` to `b` degrees. */
function slice(a: number, b: number, r: number, r0 = 0): string {
  if (b - a >= 359.9) return slice(a, a + 180, r, r0) + slice(a + 180, a + 359.8, r, r0);
  const big = b - a > 180 ? 1 : 0;
  const inner = r0 ? `L${pt(b, r0)}A${r0} ${r0} 0 ${big} 0 ${pt(a, r0)}` : 'L0 0';
  return `M${pt(a, r)}A${r} ${r} 0 ${big} 1 ${pt(b, r)}${inner}Z`;
}

function star(cx: number, cy: number, r: number, attrs: string, points = 5, inner = 0.45): string {
  const p = Array.from({ length: points * 2 }, (_, i) => {
    const [x, y] = at((i * 180) / points, i % 2 ? r * inner : r);
    return `${f(cx + x)} ${f(cy + y)}`;
  });
  return `<path d="M${p.join('L')}Z" ${attrs}/>`;
}

// ---- bulbs --------------------------------------------------------------------------------------

/** A string of bulbs: dead glass underneath, and two layers of light (every other bulb) that only change opacity. */
export class Bulbs {
  readonly el: HTMLElement;
  private layers: HTMLElement[];
  private running: Animation[] = [];

  constructor(cls: string, viewBox: string, points: readonly (readonly [number, number])[], r: number) {
    const dots = (list: readonly (readonly [number, number])[], attrs: string, rr: number) => list.map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="${rr}" ${attrs}/>`).join('');
    const lit = (odd: number) => {
      const list = points.filter((_, i) => i % 2 === odd);
      return svg('ss-lit', viewBox, dots(list, `fill="${C.amber}" opacity=".32"`, r * 1.9) + dots(list, `fill="${odd ? C.amber : '#ffe9a8'}"`, r) + dots(list.map(([x, y]) => [x - r * 0.25, y - r * 0.25] as const), 'fill="#fffbe8"', r * 0.4));
    };
    this.layers = [lit(0), lit(1)];
    this.el = h('div', { class: `ss-bulbs ${cls}`, attrs: { 'aria-hidden': 'true' } }, svg('ss-unlit', viewBox, dots(points, `fill="#6d4a2c" stroke="${C.dark}" stroke-width="1.5"`, r)), ...this.layers);
  }

  /** The two halves take turns for `ms`, then all of them stay lit. */
  chase(ms: number, step = 260): void {
    this.stop();
    this.running = this.layers.map((l, i) =>
      l.animate([{ opacity: i, easing: 'steps(1, end)' }, { opacity: 1 - i, offset: 0.5, easing: 'steps(1, end)' }, { opacity: i }], { duration: step * 2, iterations: Math.max(1, Math.round(ms / (step * 2))) }),
    );
  }

  off(dark: boolean): void {
    if (dark) this.stop();
    this.el.classList.toggle('dark', dark);
  }

  stop(): void {
    for (const a of this.running) a.cancel();
    this.running = [];
  }
}

// ---- the big wheel --------------------------------------------------------------------------------

export const WHEEL_BOX = '-180 -180 360 360';
export const RIM_BULBS = Array.from({ length: 24 }, (_, i) => at(i * 15 + 7.5, 161));

export const wheelFrame = (): HTMLElement =>
  svg(
    'ss-wheel-frame',
    WHEEL_BOX,
    `<circle r="177" fill="${C.dark}"/><circle r="173" fill="${C.ink}"/><circle r="173" stroke="${C.red}" stroke-width="3"/><circle r="148" fill="${C.dark}"/>`,
  );

export const wheelPointer = (): HTMLElement =>
  svg('ss-pointer', '-18 -8 36 51', `<path d="M-17 2Q-17 -6 -9 -6H9Q17 -6 17 2Q17 12 0 40Q-17 12 -17 2Z" fill="${C.red}" stroke="${C.dark}" stroke-width="4"/><path d="M-9 4Q-8 13 -3 24" stroke="#f3978d" stroke-width="3.5"/><circle cy="4" r="5" fill="${C.amber}" stroke="${C.dark}" stroke-width="2.5"/>`);

const labelSize = (s: string): number => (s.length <= 6 ? 21 : s.length <= 8 ? 18 : s.length === 9 ? 16.5 : 14.5);

/** The turning part. Labels run from the rim inwards. */
export function wheelFace(labels: readonly string[]): string {
  const fills = [C.red, C.cream, C.teal, C.cream, C.amber, C.cream];
  let out = '';
  labels.forEach((_, i) => {
    const fill = fills[i % 6]!;
    out += `<path class="ss-wedge" d="${slice(i * 30 - 15, i * 30 + 15, 145)}" fill="${fill}" stroke="${C.ink}" stroke-width="2.5"/>`;
    // Brush marks: a lighter stroke along one edge.
    out += `<path d="M${pt(i * 30 - 12.4, 138)}L${pt(i * 30 - 9.5, 62)}" stroke="#fff" stroke-width="3" opacity="${fill === C.cream ? 0.75 : 0.22}"/>`;
  });
  labels.forEach((_, i) => {
    const [x, y] = at(i * 30 + 15, 140);
    out += `<circle cx="${f(x)}" cy="${f(y)}" r="4.6" fill="${C.cream}" stroke="${C.dark}" stroke-width="2.4"/>`;
  });
  labels.forEach((text, i) => {
    const light = i % 6 === 0 || i % 6 === 2;
    const size = labelSize(text);
    out += `<g transform="rotate(${i * 30})"><text transform="translate(0 -129) rotate(90)" y="${f(size * 0.35)}" ${FONT} font-size="${size}" fill="${light ? '#fff' : C.dark}">${escape(text)}</text></g>`;
  });
  out += `<circle r="27" fill="${C.amber}" stroke="${C.ink}" stroke-width="5"/>${star(0, 0, 15, `fill="${C.cream}" stroke="${C.ink}" stroke-width="2.5"`)}`;
  return out;
}

export const wheelMark = (i: number): string => `<path d="${slice(i * 30 - 15, i * 30 + 15, 145, 29)}" stroke="${C.dark}" stroke-width="10"/><path d="${slice(i * 30 - 15, i * 30 + 15, 145, 29)}" stroke="#ffd66b" stroke-width="5.5"/>`;

const escape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ---- the bottle on the barrel --------------------------------------------------------------------

export const barrelTop = (): HTMLElement => {
  const staves = Array.from({ length: 9 }, (_, i) => {
    const x = -158 + i * 35;
    return `<rect x="${x}" y="-160" width="35" height="320" fill="${i % 2 ? '#b87a45' : '#c68850'}"/><path d="M${x + 9} -150Q${x + 14} -20 ${x + 8} 150M${x + 24} -140Q${x + 19} 30 ${x + 26} 140" stroke="#a0662f" stroke-width="1.6" opacity=".7"/><path d="M${x} -160V160" stroke="#7d4a24" stroke-width="2"/>`;
  }).join('');
  return svg('ss-barrel-top', WHEEL_BOX, `<circle r="177" fill="${C.dark}"/><circle r="173" fill="#5d5049"/><circle r="173" stroke="#8d7c70" stroke-width="3"/><clipPath id="ss-lid"><circle r="148"/></clipPath><g clip-path="url(#ss-lid)">${staves}</g><circle r="148" stroke="${C.dark}" stroke-width="4"/>`);
};

export const bottle = (): HTMLElement =>
  svg(
    'ss-bottle',
    '-64 -64 128 128',
    `<path d="M-8 -58H8V-34Q8 -24 15 -16Q20 -10 20 0V50Q20 60 10 60H-10Q-20 60 -20 50V0Q-20 -10 -15 -16Q-8 -24 -8 -34Z" fill="${C.teal}" stroke="${C.dark}" stroke-width="4.5"/>
     <path d="M-8 -48H8V-58Q8 -62 4 -62H-4Q-8 -62 -8 -58Z" fill="${C.red}" stroke="${C.dark}" stroke-width="3.5"/>
     <rect x="-20" y="4" width="40" height="34" fill="${C.cream}" stroke="${C.dark}" stroke-width="3.5"/>${star(0, 21, 12, `fill="${C.red}"`)}
     <path d="M-13 46V50M-13 -4Q-12 -10 -8 -15" stroke="#a6dcd6" stroke-width="4"/>`,
  );

export interface RingSeat {
  name: string;
  color: string;
  state: 'idle' | 'spinner' | 'target' | 'gone';
}

let ruler: CanvasRenderingContext2D | null = null;
function textWidth(s: string, size: number): number {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return s.length * size * 0.6;
  ruler.font = `900 ${size * 4}px Nunito, sans-serif`;
  return ruler.measureText(s).width / 4;
}

/** Break a name in one or two lines and size it to fit `w` x `hgt`. Nothing is ever cut. */
export function fitName(name: string, w: number, hgt: number, max: number): { lines: string[]; size: number } {
  const options: string[][] = [[name]];
  const chars = Array.from(name);
  name.split('').forEach((c, i) => {
    if (c === ' ' && i > 0) options.push([name.slice(0, i), name.slice(i + 1)]);
  });
  if (options.length === 1 && chars.length > 8) options.push([`${chars.slice(0, Math.ceil(chars.length / 2)).join('')}-`, chars.slice(Math.ceil(chars.length / 2)).join('')]);
  let best = { lines: [name], size: 0 };
  for (const lines of options) {
    const size = Math.min(max, hgt / (lines.length * 1.02), ...lines.map((l) => w / Math.max(0.1, textWidth(l, 1))));
    if (size > best.size + 0.4) best = { lines, size };
  }
  return best;
}

/** Everybody's place on the barrel lid. Few players: upright names. Many: along the radius, never upside down. */
export function ring(seats: readonly RingSeat[]): string {
  const m = seats.length;
  const step = 360 / Math.max(1, m);
  let out = '';
  seats.forEach((s, i) => {
    const a = i * step;
    const fill = s.state === 'target' ? C.amber : s.state === 'spinner' ? C.teal : C.cream;
    const ink = s.state === 'spinner' ? '#fff' : C.dark;
    const pad = m > 1 ? 1.1 : 0;
    out += `<g${s.state === 'gone' ? ' opacity=".5"' : ''}><path d="${slice(a - step / 2 + pad, a + step / 2 - pad, 145, 66)}" fill="${fill}" stroke="${C.dark}" stroke-width="${s.state === 'target' ? 4.5 : 2.5}"/>`;
    out += `<path d="${slice(a - step / 2 + pad * 1.6, a + step / 2 - pad * 1.6, 143, 135)}" fill="${s.color}"/>`;
    const upright = m <= 6;
    const [x, y] = at(a, upright ? 100 : 101);
    const room = 2 * Math.PI * 76 * (step / 360) - 5;
    const fit = upright ? fitName(s.name, 60 + 38 * Math.abs(Math.cos((a * Math.PI) / 180)), 40, 22) : fitName(s.name, 60, Math.min(34, room), 17);
    const turn = upright ? 0 : a < 180 ? a - 90 : a + 90;
    const lh = fit.size * 1.02;
    const text = fit.lines
      .map((l, k) => `<text text-anchor="middle" y="${f((k - (fit.lines.length - 1) / 2) * lh + fit.size * 0.35)}" ${FONT} font-size="${f(fit.size)}" fill="${ink}"${s.state === 'gone' ? ' text-decoration="line-through"' : ''}>${escape(l)}</text>`)
      .join('');
    out += `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)})">${text}</g></g>`;
  });
  return out;
}

// ---- mystery glasses -----------------------------------------------------------------------------

export function glass(i: number, state: GlassState): HTMLElement {
  const color = [C.red, C.teal, C.amber, C.teal, C.amber, C.red][i % 6]!;
  const ink = color === C.amber ? C.dark : '#fff';
  const cup = 'M14 14H86L77 104Q76 110 69 110H31Q24 110 23 104Z';
  if (state === 'safe') {
    // Empty, put back upside down.
    return svg('ss-cup', '0 0 100 116', `<g transform="rotate(180 50 62)"><path d="${cup}" fill="#e9dcc0" stroke="${C.dark}" stroke-width="5"/><path d="M27 24L33 96" stroke="#fff" stroke-width="5" opacity=".8"/></g><circle cx="50" cy="62" r="19" fill="${C.teal}" stroke="${C.dark}" stroke-width="4"/><path d="M41 62L48 69L60 55" stroke="#fff" stroke-width="6"/>`);
  }
  if (state === 'loaded') {
    return svg('ss-cup', '0 0 100 116', `${star(50, 58, 56, `fill="${C.amber}" stroke="${C.dark}" stroke-width="4"`, 12, 0.72)}<path d="M26 28H74L68 90Q67 94 62 94H38Q33 94 32 90Z" fill="#fff" fill-opacity=".85" stroke="${C.dark}" stroke-width="5"/><path d="M30 44H70L66 88Q66 90 62 90H38Q34 90 34 88Z" fill="${C.red}"/><path d="M50 52V70M50 79V80" stroke="#fff" stroke-width="7"/>`);
  }
  return svg(
    'ss-cup',
    '0 0 100 116',
    `<path d="${cup}" fill="${color}" stroke="${C.dark}" stroke-width="5"/><ellipse cx="50" cy="14" rx="36" ry="7" fill="${C.dark}" stroke="${C.dark}" stroke-width="5"/>
     <path d="M24 28L30 98" stroke="#fff" stroke-width="5" opacity=".35"/><path d="M21 84H79M20 92H78" stroke="${C.cream}" stroke-width="3" opacity=".75"/>
     <text x="50" y="72" text-anchor="middle" font-family="Chango, Nunito, sans-serif" font-size="42" fill="${ink}">${i + 1}</text>`,
  );
}

export const SHELF_BULBS = Array.from({ length: 11 }, (_, i) => [12 + i * 33.6, 12 + Math.sin((i / 10) * Math.PI) * 9] as const);

// ---- prizes --------------------------------------------------------------------------------------

const S = `stroke="${C.dark}" stroke-width="4"`;
const PRIZES: Record<PrizeArt, string> = {
  star: `${star(40, 42, 34, `fill="${C.amber}" ${S}`)}<path d="M31 40V44M49 40V44M34 51Q40 56 46 51" stroke="${C.dark}" stroke-width="4"/>`,
  bear: `<circle cx="20" cy="22" r="11" fill="#b87a45" ${S}/><circle cx="60" cy="22" r="11" fill="#b87a45" ${S}/><circle cx="40" cy="42" r="28" fill="#c68850" ${S}/><ellipse cx="40" cy="51" rx="13" ry="10" fill="${C.cream}"/><path d="M29 37V39M51 37V39" stroke="${C.dark}" stroke-width="6"/><path d="M36 47H44L40 51Z" fill="${C.dark}"/><path d="M34 56Q40 60 46 56" stroke="${C.dark}" stroke-width="3"/>`,
  gift: `<rect x="12" y="34" width="56" height="38" fill="${C.teal}" ${S}/><rect x="8" y="24" width="64" height="14" fill="${C.teal}" ${S}/><path d="M34 24H46V72H34Z" fill="${C.cream}" ${S}/><path d="M40 24Q22 22 24 12Q32 4 40 24Q48 4 56 12Q58 22 40 24Z" fill="${C.red}" ${S}/>`,
  duck: `<path d="M8 50Q10 74 40 74Q70 74 72 46Q60 54 50 44Q56 36 54 26Q50 10 35 12Q20 15 22 32Q23 40 28 44Q14 52 8 50Z" fill="${C.amber}" ${S}/><path d="M22 28L6 32Q10 40 23 37Z" fill="${C.red}" ${S}/><path d="M34 25V27" stroke="${C.dark}" stroke-width="6"/><path d="M38 58Q50 62 58 54" stroke="${C.dark}" stroke-width="4"/>`,
  bell: `<path d="M40 10Q60 12 60 38Q60 52 70 60H10Q20 52 20 38Q20 12 40 10Z" fill="${C.amber}" ${S}/><circle cx="40" cy="67" r="7" fill="${C.red}" ${S}/><path d="M31 24Q28 30 28 40" stroke="#fff3d6" stroke-width="5"/>`,
  balloon: `<path d="M40 58Q30 66 42 78" stroke="${C.dark}" stroke-width="3"/><path d="M40 6Q64 8 63 32Q61 50 40 58Q19 50 17 32Q16 8 40 6Z" fill="${C.red}" ${S}/><path d="M35 57H45L48 64H32Z" fill="${C.red}" ${S}/><path d="M28 20Q25 25 26 33" stroke="#f7b3ab" stroke-width="5"/>`,
  trumpet: `<path d="M10 34H40L66 14V66L40 46H10Z" fill="${C.amber}" ${S}/><path d="M22 46Q22 60 34 60H44V46" ${S}/><path d="M22 34V26M31 34V26" stroke="${C.dark}" stroke-width="5"/><path d="M6 32V48" stroke="${C.dark}" stroke-width="6"/>`,
  ticket: `<path d="M8 26H72V36Q64 40 72 46V56H8V46Q16 40 8 36Z" fill="${C.cream}" ${S}/><path d="M52 30V52" stroke="${C.red}" stroke-width="3" stroke-dasharray="4 6"/><path d="M20 36H42M20 45H36" stroke="${C.red}" stroke-width="4"/>`,
};
export const prizeArt = (a: PrizeArt): HTMLElement => svg('ss-prize-art', '0 0 80 82', PRIZES[a]);

// ---- title art -----------------------------------------------------------------------------------

/** Scalloped awning, `w` wide in `n` stripes. */
const awning = (w: number, n: number, top: number, hgt: number): string => {
  const s = w / n;
  return Array.from({ length: n }, (_, i) => `<path d="M${f(i * s)} ${top}H${f((i + 1) * s)}V${hgt}A${f(s / 2)} ${f(s / 2.4)} 0 0 1 ${f(i * s)} ${hgt}Z" fill="${i % 2 ? C.cream : C.red}" stroke="${C.dark}" stroke-width="3"/>`).join('');
};

export function renderHero(): HTMLElement {
  const rays = Array.from({ length: 12 }, (_, i) => `<path d="M200 128L${pt(i * 30 + 7, 330).split(' ').map((v, k) => f(Number(v) + (k ? 128 : 200))).join(' ')}L${pt(i * 30 + 22, 330).split(' ').map((v, k) => f(Number(v) + (k ? 128 : 200))).join(' ')}Z" fill="#b9e2dc"/>`).join('');
  const wedges = Array.from({ length: 12 }, (_, i) => `<path d="${slice(i * 30 - 15, i * 30 + 15, 66)}" fill="${[C.red, C.cream, C.teal, C.cream, C.amber, C.cream][i % 6]}" stroke="${C.ink}" stroke-width="2"/>`).join('');
  const rim = Array.from({ length: 16 }, (_, i) => `<circle cx="${f(at(i * 22.5 + 11, 74)[0])}" cy="${f(at(i * 22.5 + 11, 74)[1])}" r="3.4" fill="${i % 2 ? C.amber : '#ffe9a8'}"/>`).join('');
  const cup = (x: number, y: number, n: number, color: string) => `<g transform="translate(${x} ${y})"><path d="M0 0H30L26 36H4Z" fill="${color}" stroke="${C.dark}" stroke-width="3"/><text x="15" y="25" font-size="17" text-anchor="middle" fill="${color === C.amber ? C.dark : '#fff'}">${n}</text></g>`;
  return svg(
    'ss-hero',
    '0 0 400 262',
    `<rect width="400" height="262" fill="#9ed3cf"/>${rays}
     <rect y="222" width="400" height="40" fill="${C.ink}"/><path d="M0 222H400" stroke="${C.dark}" stroke-width="4"/>
     <g transform="translate(200 170)"><path d="M-30 40L-46 92M30 40L46 92" stroke="${C.dark}" stroke-width="11"/><circle r="82" fill="${C.ink}" stroke="${C.dark}" stroke-width="3"/>${rim}<g transform="rotate(9)">${wedges}<circle r="13" fill="${C.amber}" stroke="${C.ink}" stroke-width="4"/></g><path d="M-11 -88H11L0 -58Z" fill="${C.red}" stroke="${C.dark}" stroke-width="4"/></g>
     <g><path d="M32 184H94Q101 214 94 250H32Q25 214 32 184Z" fill="#b87a45" stroke="${C.dark}" stroke-width="4"/><path d="M29 202H97M29 232H97" stroke="#5d5049" stroke-width="7"/><ellipse cx="63" cy="184" rx="31" ry="8" fill="#d79c63" stroke="${C.dark}" stroke-width="4"/><g transform="translate(66 172) rotate(68) scale(.62)"><path d="M-8 -58H8V-34Q8 -24 15 -16Q20 -10 20 0V50Q20 60 10 60H-10Q-20 60 -20 50V0Q-20 -10 -15 -16Q-8 -24 -8 -34Z" fill="${C.teal}" stroke="${C.dark}" stroke-width="6"/><rect x="-20" y="4" width="40" height="32" fill="${C.cream}" stroke="${C.dark}" stroke-width="5"/><path d="M-8 -48H8V-60H-8Z" fill="${C.red}" stroke="${C.dark}" stroke-width="5"/></g></g>
     <g>${cup(301, 144, 1, C.red)}${cup(335, 144, 2, C.teal)}<path d="M294 182H372" stroke="${C.dark}" stroke-width="7"/>${cup(301, 196, 3, C.teal)}${cup(335, 196, 4, C.amber)}<path d="M294 234H372" stroke="${C.dark}" stroke-width="7"/></g>
     ${awning(400, 10, -4, 26)}
     <g><rect x="62" y="34" width="276" height="50" rx="8" fill="${C.cream}" stroke="${C.dark}" stroke-width="4"/><rect x="68" y="40" width="264" height="38" rx="5" stroke="${C.red}" stroke-width="2"/><text x="200" y="71" font-size="33" text-anchor="middle" fill="${C.red}">Spin &amp; Sip</text></g>`,
    'Spin & Sip',
  );
}
