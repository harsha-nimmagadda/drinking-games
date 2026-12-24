/** The programme of the night: every player with their title and every award they took home. */
import { avatar } from '../../party/avatar';
import { h } from '../../ui/dom';
import type { ResultsCtx } from '../types';
import { awardName, plural, programme, type Credit } from './awards';
import type { MLPub } from './engine';

type Ctx = Pick<ResultsCtx<MLPub>, 'pub' | 'players' | 'localSeats'>;

function drinkNote(pub: MLPub, c: Credit): string {
  const parts = [plural(pub.drinks[c.seat] ?? 0, 'sip')];
  const shots = pub.shots[c.seat] ?? 0;
  const waters = pub.waters[c.seat] ?? 0;
  if (shots) parts.push(`${plural(shots, 'shot')} included`);
  if (waters) parts.push(plural(waters, 'water'));
  return `Drinks: ${parts.join(', ')}`;
}

export function renderResults({ pub, players, localSeats }: Ctx): HTMLElement {
  const me = localSeats.length === 1 ? localSeats[0] : null;
  return h(
    'div',
    { class: 'aw-prog' },
    h('div', { class: 'aw-prog-head' }, h('span', { text: 'Programme' })),
    ...programme(pub).map((c) => {
      const name = players[c.seat]?.name ?? `Player ${c.seat + 1}`;
      const extra = c.won - c.awards.length;
      return h(
        'section',
        { class: `aw-credit${c.title.toLowerCase().includes('star of') ? ' star' : ''}` },
        h(
          'header',
          { class: 'aw-credit-head' },
          avatar(name, c.seat, 'sm'),
          h('div', { class: 'aw-credit-who' }, h('b', { text: c.seat === me ? `${name} (you)` : name }), h('span', { text: c.why ? `${c.title}, ${c.why}` : c.title })),
          h('span', { class: 'aw-credit-votes', text: plural(c.votes, 'vote') }),
        ),
        c.awards.length
          ? h(
              'ul',
              { class: 'aw-credit-list' },
              ...c.awards.map((a) => h('li', null, h('span', { text: awardName(a) }), h('small', { text: a.unanimous ? 'unanimous' : `${a.votes} of ${a.cast}` }))),
              extra > 0 ? h('li', null, h('span', { text: `and ${plural(extra, 'earlier award')}` })) : null,
            )
          : h('p', { class: 'aw-credit-none', text: 'No award tonight' }),
        h('p', { class: 'aw-credit-drinks', text: drinkNote(pub, c) }),
      );
    }),
  );
}
