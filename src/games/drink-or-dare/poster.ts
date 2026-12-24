/** Builds the gig posters: the one in play, and the small ones on the results wall. */
import { DEFAULT_RULES, fill, LEVELS, type Level, type NightRules } from '../../drink';
import type { PlayerInfo, Seat } from '../types';
import { h, type Child } from '../../ui/dom';
import type { CardKind } from './prompts';
import { PROMPT_BY_ID } from './prompts';

export type PosterKind = CardKind | 'cheers' | 'water';

export const HEADS: Record<PosterKind, string> = { truth: 'Truth', dare: 'Dare', group: 'Everyone', cheers: 'Cheers', water: 'Water' };

interface CardRef {
  id: string;
  seat: Seat;
  target: Seat | null;
}

/** The card's text with the other players' names picked out. Neighbours who left the table are stepped over. */
export function cardText(card: CardRef, players: readonly PlayerInfo[], gone: readonly boolean[] = [], rules: NightRules = DEFAULT_RULES): (string | HTMLElement)[] {
  const raw = PROMPT_BY_ID.get(card.id);
  if (!raw) return [];
  const n = players.length;
  const names = players.map((p) => p.name);
  const step = (dir: 1 | -1): string => {
    for (let k = 1; k < n; k++) {
      const s = (((card.seat + dir * k) % n) + n) % n;
      if (!gone[s]) return names[s]!;
    }
    return 'someone';
  };
  const who = (name: string) => h('span', { class: 'dod-who', text: name });
  return raw.text
    .split(/(\{(?:a|b|left|right)\})/)
    .filter(Boolean)
    .map((part) => {
      switch (part) {
        case '{a}':
          return who(names[card.seat] ?? 'Player');
        case '{b}':
          return who(card.target !== null ? (names[card.target] ?? 'someone') : step(1));
        case '{left}':
          return who(step(-1));
        case '{right}':
          return who(step(1));
        default:
          return fill(part, { names, actor: card.seat, drink: raw.drink ?? { k: 'sip', n: 2 }, rules });
      }
    });
}

export interface PosterOpts {
  kind: PosterKind;
  /** Whose card it is ('Everyone' cards have none). */
  name?: string;
  level?: Level;
  text: (string | HTMLElement)[];
  /** The price line at the bottom. */
  foot: string;
}

export interface Poster {
  el: HTMLElement;
  box: HTMLElement;
  text: HTMLElement;
}

/** The big poster in play. Fit `text` into `box` (FitText) once it is on the page. */
export function buildPoster(o: PosterOpts): Poster {
  const text = h('p', { class: 'dod-p-text' });
  text.append(...o.text);
  const box = h('div', { class: 'dod-p-box' }, text);
  const strip: Child = o.name || o.level ? h('div', { class: 'dod-p-strip' }, h('span', { class: 'dod-p-name', text: o.name ?? 'Whole table' }), o.level ? h('span', { class: 'dod-p-level', text: LEVELS[o.level].label }) : null) : null;
  const el = h(
    'article',
    { class: `dod-poster k-${o.kind}` },
    h('div', { class: 'dod-p-head' }, h('span', { text: HEADS[o.kind] })),
    strip,
    box,
    h('div', { class: 'dod-p-foot', text: o.foot }),
  );
  return { el, box, text };
}
