/** Matchbox art: five three-ink labels, the match, the bomb and the tin. All original SVG. */
import { h, svgEl, svgFragment } from '../../ui/dom';
import type { MiniId } from './engine';

const RED = '#c9341f';
const BLUE = '#26407c';
const PAPER = '#f6e7c4';
const SPARK = '#f2b632';
const GREEN = '#1c5e4a';
const PLUM = '#5f2a5c';

export function svg(cls: string, viewBox: string, markup: string): SVGSVGElement {
  return svgEl('svg', { class: cls, viewBox, 'aria-hidden': 'true', focusable: 'false' }, ...svgFragment(markup));
}

const rays = (cx: number, cy: number, r: number, n: number, color: string): string =>
  Array.from({ length: n }, (_, i) => {
    const p = (a: number) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
    const a = (i / n) * Math.PI * 2;
    return `<path d="M${cx} ${cy}L${p(a)}L${p(a + Math.PI / n)}Z" fill="${color}"/>`;
  }).join('');

const title = (text: string, y: number, size: number, fill: string): string => `<text x="100" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle" class="qf-ink">${text}</text>`;

const BOMB = `<circle cx="100" cy="80" r="31" fill="${BLUE}"/><path d="M90 41H110V53H90Z" fill="${BLUE}"/><path d="M100 42Q102 27 122 31" stroke="${BLUE}" stroke-width="4" fill="none"/><path d="M81 74Q84 61 95 58" stroke="${PAPER}" stroke-width="4.500" fill="none" stroke-linecap="round"/>`;
const SPARKLE = `<path d="M124 17L128 27L138 30L128 34L124 44L120 34L110 30L120 27Z" fill="${RED}"/>`;

/** A bee, three inks: the wings are paper. */
const BEE = `<g transform="translate(100 74)"><ellipse cx="-14" cy="-22" rx="11" ry="20" transform="rotate(-32 -14 -22)" fill="${PAPER}" stroke="${BLUE}" stroke-width="3.500"/><ellipse cx="14" cy="-22" rx="11" ry="20" transform="rotate(32 14 -22)" fill="${PAPER}" stroke="${BLUE}" stroke-width="3.500"/>
<path d="M-20 0C-20 -16 20 -16 20 0C20 20 8 34 0 40C-8 34 -20 20 -20 0Z" fill="${SPARK}" stroke="${BLUE}" stroke-width="4"/><path d="M-19 3Q0 11 19 3L18 11Q0 19 -18 11ZM-15 18Q0 25 15 18L11 25Q0 31 -11 25Z" fill="${BLUE}"/>
<circle cy="-17" r="11" fill="${BLUE}"/><path d="M-5 -26Q-8 -37 -16 -38M5 -26Q8 -37 16 -38" stroke="${BLUE}" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="-4" cy="-18" r="2.200" fill="${PAPER}"/><circle cx="4" cy="-18" r="2.200" fill="${PAPER}"/></g>`;

/** Two speech bubbles run into each other. */
const CLASH = `<path d="M34 40H92L84 62L94 78L82 96H62L50 110V96H34Z" fill="${BLUE}"/><path d="M166 40H112L104 60L114 78L102 96H138L150 110V96H166Z" fill="${RED}"/><path d="M103 26L90 60L101 76L88 112" stroke="${SPARK}" stroke-width="6" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M46 58H74M46 70H78M46 82H70" stroke="${PAPER}" stroke-width="5" stroke-linecap="round"/><path d="M126 58H154M130 70H154M124 82H146" stroke="${PAPER}" stroke-width="5" stroke-linecap="round"/>`;

const WATCH = `<g transform="translate(100 78)"><path d="M-7 -44H7V-32H-7Z" fill="${GREEN}"/><path d="M-12 -51H12V-43H-12Z" fill="${RED}"/><path d="M24 -36L33 -27" stroke="${GREEN}" stroke-width="8" stroke-linecap="round"/><circle r="35" fill="${GREEN}"/><circle r="26" fill="${PAPER}"/>
<path d="M0 -23V-17M23 0H17M0 23V17M-23 0H-17" stroke="${GREEN}" stroke-width="4"/><path d="M0 0L13 -15" stroke="${RED}" stroke-width="5.500" stroke-linecap="round"/><path d="M0 0V-26A26 26 0 0 1 20 -17Z" fill="${RED}" opacity=".35"/><circle r="4.500" fill="${GREEN}"/></g>`;

const bell = (x: number, r: number): string =>
  `<g transform="translate(${x} 54) rotate(${r})"><path d="M-4 -8H4V0H-4Z" fill="${PLUM}"/><path d="M0 -3C18 -3 18 18 20 28C21 34 27 36 27 41H-27C-27 36 -21 34 -20 28C-18 18 -18 -3 0 -3Z" fill="${SPARK}" stroke="${PLUM}" stroke-width="4" stroke-linejoin="round"/><circle cy="47" r="6.500" fill="${PLUM}"/><path d="M-13 22Q-12 9 -4 6" stroke="${PAPER}" stroke-width="4" fill="none" stroke-linecap="round"/></g>`;

/** Each label: ground, its own shape, picture and name. 200 x 150. */
const LABELS: Record<MiniId, string> = {
  bomb: `<path d="M0 0H200V150H0Z" fill="${RED}"/><path d="M8 8H192V142H8Z" fill="${PAPER}"/><path d="M13 13H187V137H13Z" fill="none" stroke="${BLUE}" stroke-width="2"/>${rays(100, 76, 60, 15, SPARK)}${BOMB}${SPARKLE}${title('HOT POTATO', 133, 21, RED)}`,
  buzz: `<path d="M0 0H200V150H0Z" fill="${PAPER}"/><path d="M5 5H195V145H5Z" fill="${BLUE}"/><path d="M54 11H146L189 62L158 115H42L11 62Z" fill="${SPARK}"/><path d="M58 17H142L181 62L154 109H46L19 62Z" fill="none" stroke="${BLUE}" stroke-width="2"/>${BEE}${title('BUZZ COUNT', 141, 21, PAPER)}`,
  clash: `<path d="M0 0H200V150H0Z" fill="${SPARK}"/><path d="M10 14Q100 -8 190 14V116Q100 124 10 116Z" fill="${PAPER}" stroke="${RED}" stroke-width="4"/>${CLASH}${title('WORD CLASH', 142, 20, BLUE)}`,
  reflex: `<path d="M0 0H200V150H0Z" fill="${GREEN}"/><circle cx="100" cy="72" r="66" fill="${PAPER}"/><circle cx="100" cy="72" r="60" fill="none" stroke="${RED}" stroke-width="2"/><path d="M6 40H28M2 56H24M6 72H28M172 40H194M176 56H198M172 72H194" stroke="${SPARK}" stroke-width="5"/>${WATCH}<path d="M38 116H162V144H38Z" fill="${RED}"/>${title('REFLEX', 138, 22, PAPER)}`,
  rhyme: `<path d="M0 0H200V150H0Z" fill="${PLUM}"/><path d="M20 116V66C20 -14 180 -14 180 66V116Z" fill="${PAPER}"/><path d="M27 111V66C27 -5 173 -5 173 66V111Z" fill="none" stroke="${PLUM}" stroke-width="2"/><path d="M69 47Q100 14 131 47" stroke="${RED}" stroke-width="6" fill="none"/>${bell(66, 14)}${bell(134, -14)}${title('RHYME CHAIN', 141, 20, PAPER)}`,
};

/** Scorch marks that eat into a label from two corners. */
const SCORCH = `<path d="M200 150H96Q92 138 104 134Q100 122 116 122Q114 106 132 110Q136 90 152 98Q150 78 168 80Q170 60 184 66Q186 50 200 52Z" fill="#1a100c"/><path d="M200 150H96Q92 138 104 134Q100 122 116 122Q114 106 132 110Q136 90 152 98Q150 78 168 80Q170 60 184 66Q186 50 200 52" fill="none" stroke="#7a3b16" stroke-width="5" opacity=".75"/><path d="M0 0H42Q46 8 34 14Q36 24 22 24Q22 36 10 34Q8 44 0 42Z" fill="#1a100c"/>`;

export function label(mini: MiniId, burnt = false): SVGSVGElement {
  return svg(`qf-label${burnt ? ' burnt' : ''}`, '0 0 200 150', LABELS[mini] + (burnt ? SCORCH : ''));
}

export const FLAME = `<path d="M0 -30C16 -12 15 4 9 12C5 17 -5 17 -9 12C-16 3 -12 -8 -6 -14C-5 -9 -3 -8 -1 -8C-4 -16 -3 -23 0 -30Z" fill="${SPARK}"/><path d="M1 -10C8 -2 7 6 4 10C2 13 -3 13 -5 10C-8 5 -4 0 1 -10Z" fill="${PAPER}"/>`;

export const flame = (cls: string): SVGSVGElement => svg(cls, '-18 -32 36 50', FLAME);

/** A match lying flat, head on the left. */
export const matchStick = (cls: string): SVGSVGElement =>
  svg(cls, '0 0 150 26', `<path d="M20 9H148V18H20Z" fill="#e4c58c"/><path d="M20 15H148V18H20Z" fill="#b9935a"/><path d="M4 13Q6 2 20 3Q32 5 34 13Q32 22 20 23Q6 24 4 13Z" fill="${RED}"/><path d="M10 11Q13 6 20 7" stroke="${PAPER}" stroke-width="2.500" fill="none" stroke-linecap="round"/>`);

/** The bomb for the play screen, with its spark. */
export const bomb = (): SVGSVGElement => svg('qf-bomb', '34 10 132 132', `<circle cx="100" cy="76" r="65" fill="${PAPER}"/>${rays(100, 76, 60, 15, SPARK)}${BOMB}${SPARKLE}`);

const puff = (x: number, y: number, r: number): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="#cdbfa6"/>`;
export const smoke = (): SVGSVGElement => svg('qf-smoke', '0 0 120 80', puff(34, 48, 22) + puff(62, 36, 28) + puff(90, 50, 20) + puff(58, 60, 18));

/** The lid of the tin on the game page. */
export function renderHero(): HTMLElement {
  const mini = (id: MiniId, x: number, y: number, r: number) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(.5)"><path d="M6 8H206V158H6Z" fill="#101b38" opacity=".55"/>${LABELS[id]}</g>`;
  return h('div', null, svg(
    'qf-hero',
    '0 0 360 226',
    `<path d="M0 0H360V226H0Z" fill="${RED}"/><path d="M8 8H352V218H8Z" fill="none" stroke="${PAPER}" stroke-width="3"/>${mini('buzz', 16, 124, -7)}${mini('rhyme', 244, 116, 8)}${mini('clash', 66, 138, 4)}${mini('reflex', 186, 142, -4)}${mini('bomb', 126, 120, 0)}
    <text x="162" y="61" font-size="40" fill="${PAPER}" text-anchor="middle" class="qf-ink">QUICK FIRE</text>
    <path d="M34 78H326V104H34Z" fill="${BLUE}"/><text x="180" y="97" font-size="16" fill="${PAPER}" text-anchor="middle" class="qf-small">FIVE GAMES IN ONE TIN</text>
    <g transform="translate(322 50) rotate(20)"><path d="M-4 0H4V70H-4Z" fill="#e4c58c"/><g transform="translate(0 2)">${FLAME}</g></g>`,
  ));
}
