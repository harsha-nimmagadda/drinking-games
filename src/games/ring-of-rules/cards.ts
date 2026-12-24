/** Woodcut playing cards, drawn for this game: printed in ink and one red on old card stock (viewBox 0 0 100 140). */
import { rankName, rankWord, type Card, type Suit } from '../../drink';
import { h, svgEl, svgFragment } from '../../ui/dom';

const INK = '#2a1a10';
const RED = '#8e2f1c';
const STOCK = '#efe0bd';

const SUIT_WORD: Record<Suit, string> = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };
export const cardName = (c: Card): string => `${rankWord(c.r)} of ${SUIT_WORD[c.s]}`;

/** Suit marks in a 20 x 20 box around 0,0, each with a few cuts of the knife left in. */
const SUIT: Record<Suit, string> = {
  S: 'M0-10C-3-5-9-2-9 3C-9 7-4 8-1.500 5L-4 10H4L1.500 5C4 8 9 7 9 3C9-2 3-5 0-10Z',
  H: 'M0 10C-3 5-10 1-10-4C-10-9-3-10 0-5C3-10 10-9 10-4C10 1 3 5 0 10Z',
  D: 'M0-10.500L8 0L0 10.500L-8 0Z',
  C: 'M-1.500 3C-4 7-10 5-9.500 0C-9-4-5-4-4-3C-6-7-3-10 0-10C3-10 6-7 4-3C5-4 9-4 9.500 0C10 5 4 7 1.500 3L4 10H-4Z',
};
const CUTS: Record<Suit, string> = {
  S: 'M-5.500 3.500L-1-3M-3 4L1.500-3',
  H: 'M-6.500-3L-1 4M-3.500-5L2.500 3',
  D: 'M-4 0L1-6M-2 3L4-4',
  C: 'M-6 1L-3-2M-1-3L2-7',
};
const mark = (s: Suit, x: number, y: number, k: number, flip = false): string =>
  `<g transform="translate(${x} ${y}) scale(${flip ? -k : k})"><path d="${SUIT[s]}" fill="${s === 'H' || s === 'D' ? RED : INK}"/><path d="${CUTS[s]}" stroke="${STOCK}" stroke-width="1" fill="none"/></g>`;

/** Where the pips of 2..10 sit: [x, y], the ones below the middle upside down. */
const L = 34;
const R = 66;
const PIPS: Record<number, [number, number][]> = {
  2: [[50, 40], [50, 100]],
  3: [[50, 38], [50, 70], [50, 102]],
  4: [[L, 42], [R, 42], [L, 98], [R, 98]],
  5: [[L, 40], [R, 40], [50, 70], [L, 100], [R, 100]],
  6: [[L, 38], [R, 38], [L, 70], [R, 70], [L, 102], [R, 102]],
  7: [[L, 38], [R, 38], [50, 54], [L, 70], [R, 70], [L, 102], [R, 102]],
  8: [[L, 38], [R, 38], [50, 54], [L, 70], [R, 70], [50, 86], [L, 102], [R, 102]],
  9: [[L, 34], [R, 34], [L, 58], [R, 58], [50, 70], [L, 82], [R, 82], [L, 106], [R, 106]],
  10: [[L, 34], [R, 34], [50, 46], [L, 58], [R, 58], [L, 82], [R, 82], [50, 94], [L, 106], [R, 106]],
};

const FACE = `<path d="M38 50H62V66Q61 80 50 84Q39 80 38 66Z" fill="${STOCK}" stroke="${INK}" stroke-width="2"/>
<path d="M42 58Q45 55.500 48 58M52 58Q55 55.500 58 58" stroke="${INK}" stroke-width="2" fill="none"/><circle cx="45" cy="60.500" r="1.500" fill="${INK}"/><circle cx="55" cy="60.500" r="1.500" fill="${INK}"/><path d="M50 60V68L47.500 69" stroke="${INK}" stroke-width="1.600" fill="none"/>`;

/** Half figures for Jack, Queen and King. */
const COURT: Record<number, string> = {
  // Jack: a scribe with a feathered cap and a quill, because the Jack writes the house rules.
  11: `<path d="M24 116V104Q27 90 42 86H58Q73 90 76 104V116Z" fill="${INK}"/><path d="M30 116V103M36 116V96M64 116V96M70 116V103" stroke="${STOCK}" stroke-width="1.500"/>
<path d="M34 54Q30 74 37 80L41 74V52ZM66 54Q70 74 63 80L59 74V52Z" fill="${INK}"/>${FACE}
<path d="M45 74Q50 77 55 74" stroke="${INK}" stroke-width="1.800" fill="none"/>
<path d="M38 88L44 82L50 90L56 82L62 88L50 104Z" fill="${STOCK}" stroke="${INK}" stroke-width="2"/>
<path d="M31 52Q28 34 48 33Q70 32 70 46Q71 52 66 53Q50 47 31 52Z" fill="${RED}" stroke="${INK}" stroke-width="2.200"/><path d="M36 46Q50 40 65 46M40 40Q50 36 62 40" stroke="${STOCK}" stroke-width="1.400" fill="none"/>
<path d="M62 40Q70 20 82 24Q80 38 66 44Z" fill="${STOCK}" stroke="${INK}" stroke-width="2"/><path d="M66 40Q72 30 79 26M69 37L70 31M73 33L74 28" stroke="${INK}" stroke-width="1.200" fill="none"/>
<path d="M20 74Q18 88 25 98L28 106L27 96Q32 84 25 72Q23 70 20 74Z" fill="${STOCK}" stroke="${INK}" stroke-width="2"/><path d="M23 76Q23 90 27 99" stroke="${INK}" stroke-width="1.200" fill="none"/><path d="M21 104Q28 98 35 104L33 113H23Z" fill="${STOCK}" stroke="${INK}" stroke-width="2"/>`,
  // Queen: braids, a coronet and a rose.
  12: `<path d="M22 116V104Q26 90 42 86H58Q74 90 78 104V116Z" fill="${RED}" stroke="${INK}" stroke-width="2.200"/><path d="M29 116L34 97M37 116L40 96M71 116L66 97M63 116L60 96" stroke="${STOCK}" stroke-width="1.500"/>
<path d="M50 38Q30 38 30 62L27 96L35 102L41 94L40 56H60L59 94L65 102L73 96L70 62Q70 38 50 38Z" fill="${INK}"/><path d="M30 70L38 75M29 79L38 84M29 88L38 93M70 70L62 75M71 79L62 84M71 88L62 93M36 50Q42 43 48 42M64 50Q58 43 52 42" stroke="${STOCK}" stroke-width="1.400" fill="none"/>${FACE}
<path d="M46 74Q50 78 54 74Q50 72 46 74Z" fill="${RED}"/>
<path d="M42 86Q50 94 58 86L55 100H45Z" fill="${STOCK}" stroke="${INK}" stroke-width="2"/><circle cx="50" cy="96" r="2.200" fill="${RED}"/>
<path d="M34 42L32 27L41 34L50 23L59 34L68 27L66 42Q50 36 34 42Z" fill="${STOCK}" stroke="${INK}" stroke-width="2.200" stroke-linejoin="round"/><circle cx="50" cy="33" r="2.400" fill="${RED}"/><circle cx="40" cy="37" r="1.700" fill="${INK}"/><circle cx="60" cy="37" r="1.700" fill="${INK}"/>
<path d="M76 98Q78 90 76 80" stroke="${INK}" stroke-width="2.200" fill="none"/><path d="M76 90Q83 90 84 84Q77 84 76 90Z" fill="${INK}"/><circle cx="75" cy="74" r="7.500" fill="${RED}" stroke="${INK}" stroke-width="2"/><path d="M71 74Q75 69 78 74Q76 78 73 76" stroke="${STOCK}" stroke-width="1.400" fill="none"/>
<path d="M68 106Q72 97 81 100L82 110L72 114Z" fill="${STOCK}" stroke="${INK}" stroke-width="2"/>`,
  // King: a full beard, a heavy crown and a tankard, because he pours.
  13: `<path d="M20 116V103Q25 88 42 84H58Q75 88 80 103V116Z" fill="${RED}" stroke="${INK}" stroke-width="2.200"/><path d="M27 116V100M33 116V95M67 116V95" stroke="${STOCK}" stroke-width="1.500"/>
<path d="M34 88Q50 108 66 88L70 98Q50 122 30 98Z" fill="${STOCK}" stroke="${INK}" stroke-width="2"/><path d="M36 97L38 101M43 103L44 108M50 106V111M57 103L56 108" stroke="${INK}" stroke-width="2"/>${FACE}
<path d="M37 60Q34 82 42 92L50 102L58 92Q66 82 63 60Q60 70 55 70Q50 67 45 70Q40 70 37 60Z" fill="${INK}"/><path d="M41 74L45 90M46 75L48 95M54 75L52 95M59 74L55 90M46 73Q50 76 54 73" stroke="${STOCK}" stroke-width="1.300" fill="none"/>
<path d="M33 50L29 26L40 37L50 20L60 37L71 26L67 50Q50 44 33 50Z" fill="${RED}" stroke="${INK}" stroke-width="2.200" stroke-linejoin="round"/><path d="M34.500 46Q50 40 65.500 46" stroke="${STOCK}" stroke-width="1.800" fill="none"/><path d="M50 27V38M41 39L42 41M59 39L58 41" stroke="${STOCK}" stroke-width="1.500"/><circle cx="50" cy="19" r="2.800" fill="${INK}"/><circle cx="29" cy="25" r="2.400" fill="${INK}"/><circle cx="71" cy="25" r="2.400" fill="${INK}"/>
<path d="M66 92H82L80 113Q74 116 68 113Z" fill="${STOCK}" stroke="${INK}" stroke-width="2.200"/><path d="M82 96Q90 97 88 104Q87 109 81 109" stroke="${INK}" stroke-width="2.400" fill="none"/><path d="M65 92Q66 85 71 87Q75 82 79 87Q84 86 83 92Z" fill="${STOCK}" stroke="${INK}" stroke-width="2"/><path d="M71 97V110M76 97V110" stroke="${INK}" stroke-width="1.300"/>`,
};

function ace(s: Suit): string {
  const rays = Array.from({ length: 24 }, (_, i) => `<path d="M0-${i % 2 ? 27 : 30}V-34" transform="rotate(${i * 15})"/>`).join('');
  return `<g transform="translate(50 70)" stroke="${INK}" stroke-width="1.600">${rays}</g>${mark(s, 50, 70, 2.2)}`;
}

function face(card: Card): string {
  const red = card.s === 'H' || card.s === 'D';
  const rank = rankName(card.r);
  const corner = `<text x="13" y="24" text-anchor="middle" class="rr-rank" fill="${red ? RED : INK}"${rank.length > 1 ? ' textLength="17" lengthAdjust="spacingAndGlyphs"' : ''}>${rank}</text>${mark(card.s, 13, 34, 0.55)}`;
  const pips = PIPS[card.r];
  const middle = card.r === 1 ? ace(card.s) : pips ? pips.map(([x, y]) => mark(card.s, x, y, card.r > 8 ? 0.85 : 1, y > 70)).join('') : `<g transform="translate(7 11) scale(.84)">${COURT[card.r] ?? ''}</g>`;
  return `${corner}<g transform="rotate(180 50 70)">${corner}</g>${middle}`;
}

/** Card stock with a hand-cut edge; the printed side goes on top. */
const blank = `<path d="M6 2.500L52 2L95 3Q98 3 97.500 7L98 70L97 134Q97 138 93 137.500L48 138L6 137Q2.500 137 3 133L2 68L3 7Q2.500 3 6 2.500Z" fill="${STOCK}" stroke="${INK}" stroke-width="2.500"/>`;

const lattice = Array.from({ length: 12 }, (_, i) => `M${26 + (i % 3) * 24} ${14 + Math.floor(i / 3) * 28}l12 14l-12 14l-12-14z`).join('');
const BACK = `<rect x="9" y="9" width="82" height="122" fill="none" stroke="${INK}" stroke-width="1.500"/><rect x="14" y="14" width="72" height="112" fill="${RED}"/><path d="${lattice}" fill="none" stroke="${STOCK}" stroke-width="2.200"/>
${Array.from({ length: 12 }, (_, i) => `<circle cx="${26 + (i % 3) * 24}" cy="${28 + Math.floor(i / 3) * 28}" r="3" fill="${STOCK}"/>`).join('')}`;

const svg = (inner: string): SVGSVGElement => svgEl('svg', { viewBox: '0 0 100 140', 'aria-hidden': 'true' }, ...svgFragment(inner));

export const faceSvg = (card: Card): SVGSVGElement => svg(blank + face(card));
export const backSvg = (): SVGSVGElement => svg(blank + BACK);

/** A card with two sides; the front shows unless it is being flipped. */
export function flipCard(card: Card): HTMLElement {
  return h(
    'div',
    { class: 'rr-card', attrs: { role: 'img', 'aria-label': cardName(card) } },
    h('div', { class: 'rr-card-in' }, h('div', { class: 'rr-face front' }, faceSvg(card)), h('div', { class: 'rr-face back' }, backSvg())),
  );
}
