import { shuffle } from '../games/rng';
import type { Rng } from '../games/types';
import { isInt, isObj } from '../games/util';
import { h, svgEl } from '../ui/dom';

export type Suit = 'S' | 'H' | 'D' | 'C';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export interface Card {
  r: Rank;
  s: Suit;
}

export const SUITS: readonly Suit[] = ['S', 'H', 'D', 'C'];

const RANK_WORDS = ['', 'Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King'];

export function newDeck(rng: Rng): Card[] {
  const deck: Card[] = [];
  for (const s of SUITS) {
    for (let r = 1; r <= 13; r++) {
      deck.push({ r: r as Rank, s });
    }
  }
  return shuffle(deck, rng);
}

export function rankName(r: number): string {
  if (r === 1) return 'A';
  if (r === 11) return 'J';
  if (r === 12) return 'Q';
  if (r === 13) return 'K';
  return String(r);
}

export function rankWord(r: number): string {
  return RANK_WORDS[r] ?? String(r);
}

export function isRed(cardOrSuit: Card | Suit): boolean {
  const s = typeof cardOrSuit === 'string' ? cardOrSuit : cardOrSuit.s;
  return s === 'H' || s === 'D';
}

export function suitSymbol(s: Suit): string {
  switch (s) {
    case 'S':
      return '♠';
    case 'H':
      return '♥';
    case 'D':
      return '♦';
    case 'C':
      return '♣';
  }
}

export function parseCard(x: unknown): Card | null {
  if (!isObj(x)) return null;
  if (!isInt(x.r, 1, 13)) return null;
  if (x.s !== 'S' && x.s !== 'H' && x.s !== 'D' && x.s !== 'C') return null;
  return { r: x.r as Rank, s: x.s };
}

function pipSvg(s: Suit, cls = 'dk-pcard-pip'): SVGSVGElement {
  let d = '';
  switch (s) {
    case 'S':
      d = 'M50 10 C32 30 14 48 14 64 C14 77 25 84 36 84 C42 84 47 80 50 75 C53 80 58 84 64 84 C75 84 86 77 86 64 C86 48 68 30 50 10 Z M44 74 L38 92 L62 92 L56 74 Z';
      break;
    case 'H':
      d = 'M50 86 C50 86 12 62 12 36 C12 20 24 12 36 12 C44 12 48 17 50 22 C52 17 56 12 64 12 C76 12 88 20 88 36 C88 62 50 86 50 86 Z';
      break;
    case 'D':
      d = 'M50 8 L86 50 L50 92 L14 50 Z';
      break;
    case 'C':
      d = 'M50 12 A17 17 0 1 1 35 39 A18 18 0 1 1 44 68 L38 90 L62 90 L56 68 A18 18 0 1 1 65 39 A17 17 0 1 1 50 12 Z';
      break;
  }
  return svgEl('svg', { class: cls, viewBox: '0 0 100 100', 'aria-hidden': 'true' }, svgEl('path', { d, fill: 'currentColor' }));
}

function corner(rank: string, s: Suit, flip = false): HTMLElement {
  return h(
    'div',
    { class: `dk-pcard-corner${flip ? ' br' : ' tl'}` },
    h('span', { class: 'dk-pcard-rank', text: rank }),
    pipSvg(s, 'dk-pcard-mini'),
  );
}

/** Crisp playing card DOM element (`null` = card back in the bar theme). */
export function cardFace(card: Card | null, size: 'sm' | 'md' | 'lg' = 'md'): HTMLElement {
  if (!card) {
    const pattern = svgEl(
      'svg',
      { class: 'dk-pcard-back-art', viewBox: '0 0 80 112', 'aria-hidden': 'true' },
      svgEl('rect', { x: 6, y: 6, width: 68, height: 100, rx: 8, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5, opacity: 0.7 }),
      svgEl('polygon', { points: '40,24 58,56 40,88 22,56', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5 }),
      svgEl('circle', { cx: 40, cy: 56, r: 7, fill: 'currentColor' }),
    );
    return h('div', { class: `dk-pcard back dk-pcard-${size}`, attrs: { 'aria-label': 'Face-down card' } }, pattern);
  }
  const rank = rankName(card.r);
  const red = isRed(card);
  const isFace = card.r === 1 || card.r >= 11;
  const center = isFace
    ? h(
        'div',
        { class: 'dk-pcard-center face' },
        h('span', { class: 'dk-pcard-big-rank', text: rank }),
        pipSvg(card.s, 'dk-pcard-face-pip'),
      )
    : h('div', { class: 'dk-pcard-center' }, pipSvg(card.s));

  return h(
    'div',
    {
      class: `dk-pcard front ${red ? 'red' : 'black'} dk-pcard-${size}`,
      attrs: { 'aria-label': `${rankWord(card.r)} of ${suitName(card.s)}` },
    },
    corner(rank, card.s, false),
    center,
    corner(rank, card.s, true),
  );
}

function suitName(s: Suit): string {
  switch (s) {
    case 'S':
      return 'Spades';
    case 'H':
      return 'Hearts';
    case 'D':
      return 'Diamonds';
    case 'C':
      return 'Clubs';
  }
}

/** Add a short CSS flip-in animation class to a card element. */
export function flipIn(el: HTMLElement): HTMLElement {
  el.classList.remove('dk-flip-in');
  void el.offsetWidth;
  el.classList.add('dk-flip-in');
  return el;
}
