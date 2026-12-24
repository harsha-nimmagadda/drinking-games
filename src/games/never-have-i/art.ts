/** Drawn suspects and the start screen scene. Everybody is a disguise in one flat colour: no real likeness intended. */
import { h } from '../../ui/dom';

const INK = '#23262b';
const PAPER = '#f3efe4';

/** Coat colours, muted for the light wall. */
const COATS = ['#4a6fa5', '#c08a2e', '#4f7d5c', '#8a5a83', '#a8553f', '#3f7f86', '#7a7a3a', '#5d5f8f', '#b0713a', '#5a8a4a', '#9a4f68', '#46708a', '#8b6b4a', '#6b5b95', '#3e7a63', '#a07a35'] as const;

export const coat = (seat: number): string => COATS[seat % COATS.length]!;

/** One disguise per seat. Head: centre 50,44, 21 wide and 24 high (radius). `c` = coat, `l` = its light tint. */
const DISGUISES: readonly ((c: string) => string)[] = [
  // beanie
  () => `<path d="M28 37Q27 15 50 15T72 37Z" fill="${INK}"/><rect x="26" y="31" width="48" height="9" rx="4.5" fill="${PAPER}"/><circle cx="50" cy="13" r="5" fill="${PAPER}"/>`,
  // curls
  () => `<g fill="${INK}"><circle cx="33" cy="33" r="9"/><circle cx="40" cy="22" r="10"/><circle cx="54" cy="19" r="10"/><circle cx="66" cy="27" r="9"/><circle cx="71" cy="38" r="7"/><circle cx="29" cy="44" r="6"/></g>`,
  // cap
  (c) => `<path d="M29 34Q29 16 50 16T71 34Z" fill="${c}"/><path d="M29 34H84Q84 28 71 29L29 30Z" fill="${INK}"/>`,
  // round glasses and a tuft
  () => `<path d="M40 24Q44 8 60 13Q53 16 58 23Z" fill="${INK}"/><g fill="none" stroke="${INK}" stroke-width="3"><circle cx="41" cy="45" r="8"/><circle cx="59" cy="45" r="8"/><path d="M49 45H51"/></g>`,
  // bowler hat
  () => `<path d="M33 30Q33 9 50 9T67 30Z" fill="${INK}"/><rect x="24" y="28" width="52" height="7" rx="3.5" fill="${INK}"/><path d="M33 25H67V29H33Z" fill="${PAPER}"/>`,
  // headphones
  (c) => `<path d="M31 32Q36 18 50 19T69 32Q58 25 31 32Z" fill="${INK}"/><path d="M28 44V38Q28 13 50 13T72 38V44" fill="none" stroke="${c}" stroke-width="5"/><rect x="23" y="38" width="10" height="17" rx="5" fill="${INK}"/><rect x="67" y="38" width="10" height="17" rx="5" fill="${INK}"/>`,
  // hood
  (c) => `<path fill-rule="evenodd" d="M22 74Q17 11 50 11T78 74Q64 82 50 82T22 74ZM50 23Q32 23 32 45T50 67T68 45T50 23Z" fill="${c}"/><path d="M42 70V84M58 70V84" stroke="${PAPER}" stroke-width="3"/>`,
  // bandit mask
  () => `<path d="M30 30Q34 17 50 18T70 30Q50 24 30 30Z" fill="${INK}"/><path fill-rule="evenodd" d="M27 38Q50 34 73 38Q74 52 62 52Q54 52 50 47Q46 52 38 52Q26 52 27 38ZM42 42.500a3.8 3.8 0 1 0 .1 0ZM58 42.500a3.8 3.8 0 1 0 .1 0Z" fill="${INK}"/>`,
  // party hat
  (c) => `<path d="M34 27L52 -2L67 26Q50 19 34 27Z" fill="${c}"/><path d="M39 19L56 7M45 23L62 16" stroke="${PAPER}" stroke-width="3.5"/><circle cx="52" cy="1" r="4.5" fill="${PAPER}"/>`,
  // mohawk
  () => `<path d="M42 24L38 9L46 14L49 3L54 13L62 7L60 24Q50 18 42 24Z" fill="${INK}"/>`,
  // sunglasses and slick hair
  () => `<path d="M29 40Q26 16 50 17T71 40Q68 27 50 27T29 40Z" fill="${INK}"/><path d="M30 40H70V44Q69 52 61 52T52 43H48Q47 52 39 52T30 44Z" fill="${INK}"/><path d="M36 43L40 48M57 43L61 48" stroke="${PAPER}" stroke-width="2"/>`,
  // bucket hat
  () => `<path d="M34 16H66L70 31H30Z" fill="${PAPER}" stroke="${INK}" stroke-width="2.5"/><path d="M29 30H71L79 39H21Z" fill="${INK}"/>`,
  // top bun
  () => `<circle cx="50" cy="10" r="9" fill="${INK}"/><path d="M28 42Q25 17 50 17T72 42Q68 26 50 26T28 42Z" fill="${INK}"/>`,
  // joke glasses with a moustache
  () => `<path d="M31 31Q35 18 50 20T69 31Q50 25 31 31Z" fill="${INK}"/><g fill="none" stroke="${INK}" stroke-width="3"><rect x="32" y="38" width="15" height="13" rx="3"/><rect x="53" y="38" width="15" height="13" rx="3"/><path d="M47 43H53"/></g><path d="M50 54Q43 49 34 57Q44 61 50 57Q56 61 66 57Q57 49 50 54Z" fill="${INK}"/>`,
  // headband
  (c) => `<path d="M29 32Q31 15 50 15T71 32Z" fill="${INK}"/><path d="M28 31Q50 24 72 31V38Q50 31 28 38Z" fill="${c}"/><path d="M71 33L84 28L81 36L86 42L71 38Z" fill="${c}"/>`,
  // cowboy hat
  () => `<path d="M35 28L38 9Q44 13 50 12T62 9L65 28Z" fill="${INK}"/><path d="M16 23Q24 33 50 32T84 23Q80 39 50 39T16 23Z" fill="${INK}"/><path d="M35.5 25H64.500L65 29H35Z" fill="${PAPER}"/>`,
];

/** The joke moustache covers the mouth, so that one keeps its poker face. */
const face = `<g fill="${INK}"><circle cx="41.5" cy="45" r="2.7"/><circle cx="58.5" cy="45" r="2.7"/></g>
<g fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round">
<path class="nh-f-calm" d="M43 58H57"/>
<path class="nh-f-caught" d="M41 59L45.5 56L50 59L54.5 56L59 59"/>
<path class="nh-f-free" d="M42 56Q50 64 58 56"/></g>`;

/** Head and shoulders, viewBox 0 0 100 120. The face follows data-face on an ancestor (theme.css). */
export function suspectMarkup(seat: number): string {
  const c = coat(seat);
  const light = `color-mix(in srgb, ${c} 38%, ${PAPER})`;
  return `<path d="M4 122Q4 82 34 76L50 84L66 76Q96 82 96 122Z" fill="${c}"/><path d="M34 76L50 92L66 76L60 71H40Z" fill="${PAPER}"/>
<path d="M42 62H58V76L50 84L42 76Z" style="fill:${light}"/><ellipse cx="50" cy="44" rx="21" ry="24" style="fill:${light}"/>${face}${DISGUISES[seat % DISGUISES.length]!(c)}`;
}

/** Everybody has their own height against the chart: 0 (tall) to 10. */
export const stoop = (seat: number): number => (seat * 7 + 3) % 11;

const svg = (viewBox: string, body: string, cls: string) => {
  const el = h('span', { class: cls, attrs: { 'aria-hidden': 'true' } });
  el.innerHTML = `<svg viewBox="${viewBox}" preserveAspectRatio="xMidYMax meet">${body}</svg>`;
  return el;
};

export const suspect = (seat: number, cls = 'nh-fig'): HTMLElement => svg('0 -4 100 124', suspectMarkup(seat), cls);

/** Start screen: the wall, the charge board and three regulars. */
export function renderHero(): HTMLElement {
  const lines = [76, 102, 128, 154, 180].map((y, i) => `<path d="M0 ${y}H400" stroke="#9aa093" stroke-width="${i % 2 ? 1 : 2}"/>${i % 2 ? '' : `<text x="6" y="${y - 4}" class="nh-h-ft">${7 - i / 2} ft</text>`}`).join('');
  const one = (seat: number, x: number, y: number, k: number, name: string, mood: string) =>
    `<g transform="translate(${x} ${y}) scale(${k})" data-face="${mood}">${suspectMarkup(seat)}<rect x="8" y="92" width="84" height="30" fill="${INK}"/><text x="50" y="113" class="nh-h-name">${name}</text></g>`;
  const el = svg(
    '0 0 400 214',
    `<rect width="400" height="214" fill="#d9dccf"/>${lines}<rect y="190" width="400" height="24" fill="#b9bcae"/>
    ${one(3, 38, 82, 0.9, 'NOT ME', 'free')}${one(4, 272, 80, 0.9, 'ASK SAM', 'calm')}${one(0, 142, 68, 1.15, 'SAM', 'caught')}
    <g transform="translate(200 158) rotate(-10)"><rect x="-54" y="-19" width="108" height="36" fill="${PAPER}" stroke="#b8261c" stroke-width="4"/><text y="9" class="nh-h-stamp">GUILTY</text></g>
    <rect width="400" height="52" fill="${INK}"/><text x="200" y="35" class="nh-h-title">Never Have I Ever</text>`,
    'nh-hero',
  );
  return el;
}
