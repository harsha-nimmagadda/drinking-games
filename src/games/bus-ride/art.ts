/** Own artwork: playing cards, the little route bus and the title scene. */
import { isRed, rankName, rankWord, suitSymbol, type Card, type Suit } from '../../drink/cards';
import { h, svgEl } from '../../ui/dom';

/** The player asked their device for less motion. */
export const calm = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const SUIT_PATH: Record<Suit, string> = {
  S: 'M20 3C23 10 36 17 36 26C36 32 31 35 27 34C24.500 33.500 22.500 32 21.500 30C22 34 23.500 36.500 26 38H14C16.500 36.500 18 34 18.500 30C17.500 32 15.500 33.500 13 34C9 35 4 32 4 26C4 17 17 10 20 3Z',
  H: 'M20 37C17 30 3 24 3 13C3 7 7 4 11.500 4C15.500 4 18.500 6.500 20 10C21.500 6.500 24.500 4 28.500 4C33 4 37 7 37 13C37 24 23 30 20 37Z',
  D: 'M20 2C23.500 9 29 15.500 35 20C29 24.500 23.500 31 20 38C16.500 31 11 24.500 5 20C11 15.500 16.500 9 20 2Z',
  C: 'M20 3A8 8 0 0 1 26.500 15.700A8.300 8.300 0 1 1 21.600 28.500C22 33 23.500 36.500 26 38H14C16.500 36.500 18 33 18.400 28.500A8.300 8.300 0 1 1 13.500 15.700A8 8 0 0 1 20 3Z',
};
const SUIT_WORD: Record<Suit, string> = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };

export function suitIcon(s: Suit, cls = ''): SVGSVGElement {
  return svgEl('svg', { class: `brc-suit ${isRed(s) ? 'red' : 'black'} ${cls}`.trim(), viewBox: '0 0 40 40', 'aria-hidden': 'true' }, svgEl('path', { d: SUIT_PATH[s], fill: 'currentColor' }));
}

/** "9♣", always as text, never as a colour emoji. */
export const cardText = (c: Card): string => `${rankName(c.r)}${suitSymbol(c.s)}\ufe0e`;
const cardWords = (c: Card): string => `${rankWord(c.r)} of ${SUIT_WORD[c.s]}`;

/** A card. Its size comes from `--cw` (width). `null` is the back: route yellow with a ticket's stripes. */
export function busCard(c: Card | null, cls = ''): HTMLElement {
  if (!c) return h('span', { class: `brc back ${cls}`.trim(), attrs: { role: 'img', 'aria-label': 'Face-down card' } }, h('i'));
  return h(
    'span',
    { class: `brc ${isRed(c) ? 'red' : 'black'}${c.r === 10 ? ' ten' : ''} ${cls}`.trim(), attrs: { role: 'img', 'aria-label': cardWords(c) } },
    h('b', { text: rankName(c.r) }),
    suitIcon(c.s),
  );
}

/** One small card in a passenger's row. */
export const miniCard = (c: Card, hot = false): HTMLElement =>
  h('span', { class: `br-mini ${isRed(c) ? 'red' : 'black'}${hot ? ' hot' : ''}`, attrs: { role: 'img', 'aria-label': cardWords(c) } }, rankName(c.r), suitIcon(c.s));

const BUS = `<path d="M3 8Q3 2 9 2H55Q61 2 61 9V24H3Z" fill="#d8332a"/><path d="M8 7H50V15H8Z" fill="#ffe7a3"/><path d="M52 7H58V17H52Z" fill="#cfe6f5"/>
  <path d="M18 7V15M29 7V15M40 7V15" stroke="#d8332a" stroke-width="2"/><path d="M3 19H61" stroke="#fdfdf8" stroke-width="2"/>
  <circle cx="16" cy="25" r="5" fill="#0d1829" stroke="#fdfdf8" stroke-width="2"/><circle cx="48" cy="25" r="5" fill="#0d1829" stroke="#fdfdf8" stroke-width="2"/><path d="M61 19H64" stroke="#ffe7a3" stroke-width="3"/>`;

/** The bus that drives along the route line. */
export function routeBus(): SVGSVGElement {
  const svg = svgEl('svg', { viewBox: '0 0 66 32', 'aria-hidden': 'true' });
  svg.innerHTML = BUS;
  return svg;
}

const heroCard = (x: number, rot: number, rank: string, suit: Suit): string =>
  `<g transform="translate(${x} 92) rotate(${rot} 15 21)"><rect width="30" height="42" rx="3" fill="#fdfdf8"/><text x="15" y="19" font-size="17" font-weight="800" text-anchor="middle" fill="${isRed(suit) ? '#c9271f' : '#14233b'}">${rank}</text><path transform="translate(7.500 22) scale(.38)" d="${SUIT_PATH[suit]}" fill="${isRed(suit) ? '#c9271f' : '#14233b'}"/></g>`;

/** Title art: the last bus at its stop, four cards on board. */
export function renderHero(): HTMLElement {
  const el = h('div', { class: 'br-hero' });
  const towers = [[0, 74, 34], [30, 48, 30], [66, 84, 38], [100, 58, 26], [132, 78, 40], [168, 40, 30], [204, 70, 36], [236, 52, 28], [270, 82, 34], [300, 60, 34], [330, 76, 34]] as const;
  const lights = [[8, 88], [20, 102], [38, 62], [48, 78], [108, 70], [114, 84], [176, 54], [186, 68], [178, 82], [212, 84], [244, 66], [252, 80], [308, 74], [320, 60 + 28], [340, 90]] as const;
  el.innerHTML = `<svg viewBox="0 0 360 200" role="img" aria-label="Bus Ride">
    <rect width="360" height="200" fill="#14233b"/>
    <circle cx="318" cy="30" r="13" fill="#fdf3cf"/><circle cx="312" cy="26" r="12" fill="#14233b"/>
    <g fill="#fdf3cf"><circle cx="24" cy="22" r="1.200"/><circle cx="92" cy="14" r="1"/><circle cx="150" cy="26" r="1.200"/><circle cx="222" cy="16" r="1"/><circle cx="268" cy="34" r="1.200"/><circle cx="346" cy="58" r="1"/></g>
    <g fill="#1d3354">${towers.map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="${170 - y}"/>`).join('')}</g>
    <g fill="#f4b81c" opacity=".75">${lights.map(([x, y]) => `<rect x="${x}" y="${y}" width="5" height="7"/>`).join('')}</g>
    <rect y="166" width="360" height="34" fill="#0d1829"/><path d="M0 186H360" stroke="#f4b81c" stroke-width="3" stroke-dasharray="22 16"/>
    <path d="M334 54V170" stroke="#8fa3bf" stroke-width="5"/><rect x="310" y="48" width="42" height="30" rx="4" fill="#f4b81c" stroke="#fdfdf8" stroke-width="2"/><text x="331" y="70" font-size="19" font-weight="800" text-anchor="middle" fill="#14233b">N4</text>
    <path d="M22 58Q22 40 40 40H270Q292 40 294 62L298 118V160H22Z" fill="#d8332a"/>
    <path d="M22 142H298V148H22Z" fill="#fdfdf8"/>
    <rect x="36" y="48" width="196" height="32" rx="3" fill="#05090f"/><text x="134" y="72" class="mono" font-size="25" font-weight="600" text-anchor="middle" fill="#ffb000">BUS RIDE</text>
    <rect x="34" y="88" width="200" height="50" rx="4" fill="#ffe7a3"/>
    ${heroCard(43, -4, '7', 'S')}${heroCard(92, 3, 'J', 'H')}${heroCard(142, -2, '9', 'D')}${heroCard(192, 5, 'K', 'C')}
    <path d="M84 88V138M134 88V138M184 88V138" stroke="#d8332a" stroke-width="5"/>
    <path d="M244 52H270Q282 52 283 64L288 118H244Z" fill="#cfe6f5"/><path d="M252 60L266 112" stroke="#fdfdf8" stroke-width="5" opacity=".7"/>
    <circle cx="76" cy="162" r="17" fill="#0d1829"/><circle cx="76" cy="162" r="7" fill="#8fa3bf"/><circle cx="246" cy="162" r="17" fill="#0d1829"/><circle cx="246" cy="162" r="7" fill="#8fa3bf"/>
    <circle cx="291" cy="134" r="5" fill="#ffe7a3"/><path d="M297 130L360 144V166L297 140Z" fill="#ffe7a3" opacity=".22"/>
  </svg>`;
  return el;
}
