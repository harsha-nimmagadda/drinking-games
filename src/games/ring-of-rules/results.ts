/** The morning after: the emptied Cup, the night's house rules and a title for everybody. Drinks are a side note. */
import { avatar } from '../../party/kit';
import { h } from '../../ui/dom';
import type { ResultsCtx, Seat } from '../types';
import { emptiedTankard, Tankard } from './art';
import { carvedRules } from './board';
import type { RorPub } from './engine';
import { plural } from './text';

export interface Title {
  seat: Seat;
  title: string;
  why: string;
}

/** One title per player, the rarest first. A tie goes to whoever has no title yet. */
export function titles(p: Pick<RorPub, 'n' | 'cup' | 'stats' | 'custom' | 'thumb' | 'quiz' | 'mates' | 'gone' | 'drinks'>): Title[] {
  const out: Title[] = [];
  const free = (s: Seat) => !out.some((t) => t.seat === s);
  const give = (seat: Seat, title: string, why: string) => {
    if (free(seat)) out.push({ seat, title, why });
  };
  const seats = Array.from({ length: p.n }, (_, i) => i);
  const count = (f: (s: Seat) => number): number[] => seats.map(f);
  const most = (vals: readonly number[], min: number, title: string, why: (n: number) => string) => {
    const top = Math.max(...vals);
    const seat = seats.find((s) => vals[s] === top && free(s) && !p.gone[s]);
    if (top >= min && seat !== undefined) give(seat, title, why(top));
  };
  if (p.cup) {
    const { drawer, drank } = p.cup;
    give(drawer, drank.includes(drawer) ? 'Emptied the Cup' : 'Drew the last king', 'the fourth king');
    for (const s of drank) give(s, 'Mate to the end', 'drank the Cup too');
  }
  for (const s of seats) if (p.gone[s]) give(s, 'Left early', 'taxi was waiting');
  most(p.stats.kings, 2, 'Kingmaker', (n) => plural(n, 'king'));
  most(count((s) => p.custom.filter((c) => c.by === s).length), 1, 'Lawmaker', (n) => plural(n, 'house rule'));
  most(p.stats.lost, 2, 'Always the last one', (n) => `lost ${plural(n, 'time')}`);
  most(count((s) => p.mates.filter((m) => m.includes(s)).length), 2, 'Everybody’s mate', (n) => plural(n, 'mate'));
  if (p.thumb) give(p.thumb.seat, 'Thumb Boss', 'to the very end');
  if (p.quiz) give(p.quiz.seat, 'Quiz Master', 'to the very end');
  most(p.stats.waters, 1, 'Clear head', (n) => plural(n, 'water'));
  for (const s of seats) if ((p.drinks[s] ?? 0) === 0) give(s, 'Dry as the oak', 'not one sip');
  const plain = ['Regular', 'Good company', 'Safe seat', 'Quiet corner'];
  for (const s of seats) give(s, plain[s % plain.length]!, 'kept the bench warm');
  return out;
}

function drinkNote(pub: RorPub, s: Seat): string {
  const parts = pub.drinks[s] ? [plural(pub.drinks[s]!, 'sip')] : [];
  const { shots, finishes, waters } = pub.stats;
  if (shots[s]) parts.push(`${plural(shots[s]!, 'shot')} included`);
  if (finishes[s]) parts.push('the Cup included');
  if (waters[s]) parts.push(plural(waters[s]!, 'water'));
  return parts.join(', ');
}

export function renderResults({ pub, players, localSeats }: Pick<ResultsCtx<RorPub>, 'pub' | 'players' | 'localSeats'>): HTMLElement {
  const nameOf = (s: Seat): string => players[s]?.name ?? `Player ${s + 1}`;
  const me = localSeats.length === 1 ? localSeats[0] : null;
  const emptied = !!pub.cup?.drank.length;
  return h(
    'div',
    { class: 'rr-results' },
    h('div', { class: `rr-after${emptied ? '' : ' still'}`, attrs: { role: 'img', 'aria-label': emptied ? 'The Cup lies empty on its side' : 'The Cup is still standing' } }, emptied ? emptiedTankard() : new Tankard(Math.min(3, pub.kings)).el),
    h('h3', { text: 'The night’s house rules' }),
    carvedRules(pub.custom, nameOf, 'None. The board stayed clean.'),
    h('h3', { text: 'Round the table' }),
    h(
      'ul',
      { class: 'rr-folk' },
      ...titles(pub).map((t) => {
        const note = drinkNote(pub, t.seat);
        return h(
          'li',
          { class: pub.gone[t.seat] ? 'gone' : '' },
          avatar(nameOf(t.seat), t.seat, 'sm'),
          h('span', { class: 'rr-folk-text' }, h('b', { text: nameOf(t.seat) + (t.seat === me ? ' (you)' : '') }), h('span', { text: `${t.title}, ${t.why}` }), note ? h('small', { text: note }) : null),
        );
      }),
    ),
    h('p', { class: 'rr-count', text: `${plural(pub.turns, 'card')} pulled, ${pub.kings} of 4 kings` }),
  );
}
