/** The tin at the end of the night: one matchbox per round, burnt or unburnt, then everybody's title. */
import { avatar } from '../../party/avatar';
import { h } from '../../ui/dom';
import type { ResultsCtx, Seat } from '../types';
import { label } from './art';
import { MINI_NAMES, type QFPub } from './engine';
import { joinNames, plural, titlesOf } from './text';

type Ctx = Pick<ResultsCtx<QFPub>, 'pub' | 'players' | 'localSeats'>;

function drinkNote(p: QFPub, s: Seat): string {
  const w = p.waters[s] ?? 0;
  return plural(p.drinks[s] ?? 0, 'sip') + (w ? `, ${plural(w, 'water')}` : '');
}

/** One match per round: whole, or burnt down and bent. */
const sticks = (p: QFPub, s: Seat): HTMLElement =>
  h('span', { class: 'qf-sticks', attrs: { 'aria-hidden': 'true' } }, ...p.log.map((b) => h('i', { class: b.lost.some((l) => l.seat === s) ? 'out' : '' })));

export function renderResults({ pub, players, localSeats }: Ctx): HTMLElement {
  const me = localSeats.length === 1 ? localSeats[0] : null;
  const nameOf = (s: Seat) => players[s]?.name ?? `Player ${s + 1}`;
  const burnt = pub.log.filter((b) => b.lost.length).length;
  return h(
    'div',
    { class: 'qf-results' },
    pub.log.length
      ? h(
          'div',
          { class: 'qf-tin' },
          h('h3', { text: burnt === 0 ? 'Not one box burnt' : burnt === pub.log.length ? 'Who burnt what' : `${plural(burnt, 'box', 'boxes')} burnt, ${pub.log.length - burnt} unburnt` }),
          h(
            'ol',
            { class: 'qf-boxes' },
            ...pub.log.map((b) => {
              const seats = b.lost.map((l) => l.seat);
              const who = seats.length > 3 ? `${seats.length} players` : seats.length ? joinNames(seats.map(nameOf)) : 'Unburnt';
              return h('li', { attrs: { 'aria-label': `${MINI_NAMES[b.mini]}: ${seats.length ? `burnt by ${joinNames(seats.map(nameOf))}` : 'unburnt'}` } }, label(b.mini, seats.length > 0), h('span', { class: who.split(' ').some((w) => w.length > 9) ? 'long' : '', text: who }));
            }),
          ),
        )
      : null,
    h(
      'ol',
      { class: 'qf-titles' },
      ...titlesOf(pub).map((r) =>
        h(
          'li',
          { class: pub.gone[r.seat] ? 'gone' : '' },
          avatar(nameOf(r.seat), r.seat, 'sm'),
          h('div', null, h('b', { text: r.seat === me ? `${nameOf(r.seat)} (you)` : nameOf(r.seat) }), h('span', null, h('em', { text: r.title }), r.why ? `, ${r.why}` : ''), sticks(pub, r.seat)),
          h('small', { text: drinkNote(pub, r.seat) }),
        ),
      ),
    ),
  );
}
