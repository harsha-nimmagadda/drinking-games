/** The front cover: the longest-serving Boss is the star, everybody else is in the credits. */
import { avatar } from '../../party/avatar';
import { h } from '../../ui/dom';
import type { ResultsCtx, Seat } from '../types';
import { bossFigure } from './art';
import { topBoss, type SipPub } from './engine';
import { castOf, joinNames, plural } from './text';

type Ctx = Pick<ResultsCtx<SipPub>, 'pub' | 'players' | 'localSeats'>;

function drinkNote(p: SipPub, s: Seat): string {
  const parts = [plural(p.drinks[s] ?? 0, 'sip')];
  if (p.stats.shots[s]) parts.push(`${plural(p.stats.shots[s]!, 'shot')} included`);
  if (p.stats.waters[s]) parts.push(plural(p.stats.waters[s]!, 'water'));
  return parts.join(', ');
}

export function renderResults({ pub, players, localSeats }: Ctx): HTMLElement {
  const me = localSeats.length === 1 ? localSeats[0] : null;
  const nameOf = (s: Seat) => players[s]?.name ?? `Player ${s + 1}`;
  const { seats, turns } = topBoss(pub);
  const star = turns === 0 ? 'Nobody' : seats.length > 3 ? `${seats.length} Bosses` : joinNames(seats.map(nameOf));
  return h(
    'div',
    { class: 'sd-results' },
    h(
      'div',
      { class: 'sd-front' },
      h('div', { class: 'sd-front-text' }, h('span', { text: seats.length > 1 ? 'The Bosses' : 'The Boss' }), h('b', { class: star.length > 12 ? 'long' : '', text: star }), h('span', { class: 'sd-front-sub', text: turns ? `${plural(turns, 'turn')} under the hat` : 'The hat never left the peg' })),
      bossFigure(),
      h('span', { class: 'sd-front-foot', text: `A story in ${plural(pub.rolls, 'roll')}` }),
    ),
    h('h3', { class: 'sd-cast-title', text: 'The cast' }),
    h(
      'ol',
      { class: 'sd-cast' },
      ...castOf(pub).map((r) =>
        h(
          'li',
          { class: pub.gone[r.seat] ? 'gone' : '' },
          avatar(nameOf(r.seat), r.seat, 'sm'),
          h('div', null, h('b', { text: r.seat === me ? `${nameOf(r.seat)} (you)` : nameOf(r.seat) }), h('span', null, h('em', { text: r.title }), r.why ? `, ${r.why}` : '')),
          h('small', { text: drinkNote(pub, r.seat) }),
        ),
      ),
    ),
  );
}
