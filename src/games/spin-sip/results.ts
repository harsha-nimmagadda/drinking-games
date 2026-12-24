/** The prize board: the longest lucky streak on the banner, then one prize for everybody. */
import { avatar } from '../../party/avatar';
import { h } from '../../ui/dom';
import type { ResultsCtx, Seat } from '../types';
import { prizeArt } from './art';
import type { SpinPub } from './engine';
import { joinNames, luckiest, plural, programmeOf, runText } from './prizes';

type Ctx = Pick<ResultsCtx<SpinPub>, 'pub' | 'players' | 'localSeats'>;

function drinkNote(pub: SpinPub, seat: Seat): string {
  const parts = [plural(pub.drinks[seat] ?? 0, 'sip')];
  const shots = pub.stats.shots[seat] ?? 0;
  const finishes = pub.stats.finishes[seat] ?? 0;
  const waters = pub.stats.waters[seat] ?? 0;
  if (shots) parts.push(`${plural(shots, 'shot')} included`);
  if (finishes) parts.push(`${plural(finishes, 'glass', 'glasses')} finished`);
  if (waters) parts.push(plural(waters, 'water'));
  return `Drinks: ${parts.join(', ')}`;
}

export function renderResults({ pub, players, localSeats }: Ctx): HTMLElement {
  const me = localSeats.length === 1 ? localSeats[0] : null;
  const nameOf = (s: Seat) => players[s]?.name ?? `Player ${s + 1}`;
  const { seats, run } = luckiest(pub);
  return h(
    'div',
    { class: 'ss-board' },
    run > 0
      ? h(
          'div',
          { class: 'ss-streak' },
          h('span', { text: 'Longest lucky streak' }),
          h('b', { text: seats.length > 3 ? `${seats.length} players` : joinNames(seats.map(nameOf)) }),
          h('span', { text: runText(run, pub.mode) }),
        )
      : null,
    h(
      'ol',
      { class: 'ss-prizes' },
      ...programmeOf(pub).map((p) =>
        h(
          'li',
          { class: `ss-prize${p.title === 'Lucky star' ? ' star' : ''}${pub.gone[p.seat] ? ' gone' : ''}` },
          prizeArt(p.art),
          h(
            'div',
            { class: 'ss-prize-text' },
            h('b', { class: 'ss-prize-title', text: p.title }),
            h('span', { class: 'ss-prize-who' }, avatar(nameOf(p.seat), p.seat, 'sm'), h('span', { text: p.seat === me ? `${nameOf(p.seat)} (you)` : nameOf(p.seat) })),
            p.why ? h('span', { class: 'ss-prize-why', text: p.why }) : null,
            h('small', { text: drinkNote(pub, p.seat) }),
          ),
        ),
      ),
    ),
  );
}
