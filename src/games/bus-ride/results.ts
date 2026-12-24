/** The travel ticket: stops, misses and flips of the ride, then everybody's title with their drinks as a side note. */
import { avatar } from '../../party/avatar';
import { h } from '../../ui/dom';
import type { ResultsCtx } from '../types';
import { BUS_CAP, type BusPub } from './engine';
import { passengerTitles, plural, sips } from './text';

type Ctx = Pick<ResultsCtx<BusPub>, 'pub' | 'players' | 'localSeats'>;

/** One hole per flip, in order: a tick for a right guess, a cross for a miss. */
export function punchCard(pub: BusPub): HTMLElement {
  const flips: boolean[] = pub.runs.flatMap((r) => [...Array<boolean>(r).fill(true), false]);
  flips.push(...pub.streak.map(() => true));
  return h(
    'div',
    { class: 'br-punches', attrs: { role: 'img', 'aria-label': `${plural(pub.flips, 'flip')}, ${plural(pub.runs.length, 'miss', 'misses')}` } },
    ...Array.from({ length: BUS_CAP }, (_, i) => h('i', { class: flips[i] === undefined ? '' : flips[i] ? 'ok' : 'miss', text: flips[i] === undefined ? '' : flips[i] ? '✓' : '✕' })),
  );
}

const stat = (value: string, label: string): HTMLElement => h('div', { class: 'br-stat' }, h('b', { text: value }), h('span', { text: label }));

export function renderResults({ pub, players, localSeats }: Ctx): HTMLElement {
  const nameOf = (s: number) => players[s]?.name ?? `Player ${s + 1}`;
  const me = localSeats.length === 1 ? localSeats[0] : null;
  const rode = pub.rider >= 0 && pub.flips > 0;
  const best = Math.max(pub.streak.length, 0, ...pub.runs);
  const right = pub.marks.flat().filter((m) => m === true).length;
  return h(
    'div',
    { class: 'br-result' },
    h(
      'section',
      { class: 'br-travel' },
      h('header', null, h('span', { class: 'br-badge', text: 'N4' }), h('div', null, h('span', { text: rode ? 'Travel ticket' : 'Unused ticket' }), h('b', { text: rode ? nameOf(pub.rider) : 'Nobody rode the bus' }))),
      h(
        'div',
        { class: 'br-stats' },
        rode ? stat(`${best} of ${pub.need}`, 'stops in a row') : stat(String(right), right === 1 ? 'right guess' : 'right guesses'),
        rode ? stat(String(pub.runs.length), pub.runs.length === 1 ? 'miss' : 'misses') : stat(`${pub.flipped} of ${pub.rows.reduce((a, b) => a + b, 0)}`, 'pyramid cards'),
        rode ? stat(String(pub.flips), pub.flips === 1 ? 'flip' : 'flips') : null,
      ),
      rode ? punchCard(pub) : null,
    ),
    h(
      'ul',
      { class: 'br-people' },
      ...passengerTitles(pub).map((t) => {
        const waters = pub.waters[t.seat] ?? 0;
        return h(
          'li',
          { class: t.seat === pub.rider ? 'rider' : '' },
          avatar(nameOf(t.seat), t.seat, 'sm'),
          h('span', { class: 'br-person' }, h('b', { text: t.seat === me ? `${nameOf(t.seat)} (you)` : nameOf(t.seat) }), h('span', { text: `${t.title}: ${t.why}` })),
          h('small', null, h('span', { text: sips(pub.drinks[t.seat] ?? 0) }), waters ? h('span', { text: plural(waters, 'water') }) : null),
        );
      }),
    ),
  );
}
