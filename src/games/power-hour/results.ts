/** The finished record: the cover, side A (the hour) and side B (who played on it). */
import { avatar } from '../../party/avatar';
import { h } from '../../ui/dom';
import type { ResultsCtx, Seat } from '../types';
import { sleeveArt, wave } from './art';
import { isWaterRound, played, type PHPub } from './engine';
import { creditsOf, plural } from './text';

type Ctx = Pick<ResultsCtx<PHPub>, 'pub' | 'players' | 'localSeats'>;

function drinkNote(p: PHPub, s: Seat): string {
  const parts = [plural(p.drinks[s] ?? 0, 'sip')];
  if (p.shots[s]) parts.push(`${plural(p.shots[s]!, 'shot')} included`);
  if (p.waters[s]) parts.push(plural(p.waters[s]!, 'water'));
  return parts.join(', ');
}

export function renderResults({ pub, players, localSeats }: Ctx): HTMLElement {
  const me = localSeats.length === 1 ? localSeats[0] : null;
  const nameOf = (s: Seat): string => players[s]?.name ?? `Player ${s + 1}`;
  const heard = Array.from({ length: pub.round }, (_, i) => i + 1).filter((r) => !pub.missed.includes(r));
  const water = heard.filter(isWaterRound).length;
  const track = (no: string, what: string, how: string): HTMLElement => h('li', null, h('i', { text: no }), h('span', { text: what }), h('b', { text: how }));
  const tracks: [string, string][] = [
    ['Rounds played', String(played(pub))],
    ['Sip rounds', String(heard.length - water)],
    ['Water rounds', String(water)],
    ['Twists', String(pub.twists)],
  ];
  if (pub.missed.length) tracks.push(['Missed', String(pub.missed.length)]);
  return h(
    'div',
    { class: 'ph-results' },
    h('div', { class: 'ph-cover' }, sleeveArt()),
    h('div', { class: 'ph-lp-wave' }, wave(pub.total, pub.round, pub.missed, true)),
    h('section', { class: 'ph-lp' }, h('h3', null, h('span', { text: 'Side A' }), 'The hour'), h('ol', null, ...tracks.map(([w, v], i) => track(`A${i + 1}`, w, v)))),
    h(
      'section',
      { class: 'ph-lp' },
      h('h3', null, h('span', { text: 'Side B' }), 'The band'),
      h(
        'ol',
        { class: 'ph-band' },
        ...creditsOf(pub).map((c) =>
          h(
            'li',
            { class: pub.gone[c.seat] ? 'gone' : '' },
            avatar(nameOf(c.seat), c.seat, 'sm'),
            h('div', null, h('b', { text: c.seat === me ? `${nameOf(c.seat)} (you)` : nameOf(c.seat) }), h('span', { text: c.why ? `${c.title}, ${c.why}` : c.title }), h('small', { text: drinkNote(pub, c.seat) })),
          ),
        ),
      ),
    ),
  );
}
