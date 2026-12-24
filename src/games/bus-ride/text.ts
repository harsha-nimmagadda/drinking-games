/** Wording shared by the play screen and the results: guesses, lists of names, passenger titles. */
import { rankName } from '../../drink/cards';
import type { Card } from '../../drink/cards';
import { fill } from '../../drink/content';
import type { NightRules } from '../../drink/night';
import type { Seat } from '../types';
import type { BusPub } from './engine';
import { DARE_BY_ID } from './prompts';

export const sips = (n: number): string => (n === 1 ? '1 sip' : `${n} sips`);
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const joinNames = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export const GUESS_TEXT: Record<string, string> = {
  red: 'red',
  black: 'black',
  higher: 'higher',
  lower: 'lower',
  inside: 'inside',
  outside: 'outside',
  S: 'spades',
  H: 'hearts',
  D: 'diamonds',
  C: 'clubs',
};

export const WARM_STOPS = ['Colour', 'High or low', 'In or out', 'Suit'];
export const WARM_QUESTION = ['', 'red or black?', 'higher or lower?', 'inside or outside?', 'which suit?'];
/** The guess at stop `i` of the bus. */
export const busStop = (i: number): string => (i % 2 === 0 ? 'Colour' : 'High or low');

/** What a guess button means for the cards on show, e.g. "than 7". */
export function guessHint(g: string, cards: readonly Card[]): string {
  const last = cards[cards.length - 1];
  if (g === 'higher' || g === 'lower') return !last ? '' : (g === 'higher' ? last.r === 13 : last.r === 1) ? 'no card fits' : `than ${rankName(last.r)}${last.r === 1 ? ' (low)' : ''}`;
  if (g !== 'inside' && g !== 'outside') return '';
  const r = cards.slice(0, 2).map((c) => c.r);
  const [min, max] = [Math.min(...r), Math.max(...r)];
  const [lo, hi] = [rankName(min), rankName(max)];
  if (g === 'inside') return max - min < 2 ? 'no card fits' : `between ${lo} and ${hi}`;
  if (min === 1 && max === 13) return 'no card fits';
  if (min === max) return `not ${lo}`;
  return min === 1 ? `over ${hi}` : max === 13 ? `under ${lo}` : `under ${lo} or over ${hi}`;
}

/** The dare's text, with neighbours who are still at the table. */
export function dareText(id: string, seat: Seat, names: readonly string[], gone: readonly boolean[], rules: NightRules): string | null {
  const dare = DARE_BY_ID.get(id);
  if (!dare) return null;
  const live = names.map((_, i) => i).filter((i) => !gone[i]);
  return fill(dare.text, { names: live.map((i) => names[i]!), actor: live.indexOf(seat), rules });
}

export interface PassengerTitle {
  seat: Seat;
  title: string;
  why: string;
}

/** A title for everyone who played. Drinking most earns nothing but the seat on the bus. */
export function passengerTitles(p: BusPub): PassengerTitle[] {
  const out = new Map<Seat, PassengerTitle>();
  const give = (seat: Seat, title: string, why: string) => out.set(seat, { seat, title, why });
  const right = p.marks.map((m) => m.filter((x) => x === true).length);
  const wrong = p.marks.map((m) => m.filter((x) => x === false).length);
  const guesses = (s: Seat) => `${right[s]} of ${plural(right[s]! + wrong[s]!, 'guess', 'guesses')} right`;
  /** The one player ahead of everybody else on `xs` who has no title yet. */
  const top = (xs: readonly number[], min: number): Seat | null => {
    const best = Math.max(...xs);
    const seats = xs.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
    return best >= min && seats.length === 1 && !out.has(seats[0]!) ? seats[0]! : null;
  };

  if (p.rider >= 0) {
    const title = p.endReason === 'bus' ? 'Made it home' : p.endReason === 'breakdown' ? 'Walked home' : p.endReason === 'asleep' ? 'Slept past the stop' : 'Rode the bus';
    give(p.rider, title, p.flips ? `${plural(p.runs.length, 'miss', 'misses')} in ${plural(p.flips, 'flip')}` : 'the ride never got going');
  }
  let s = top(p.bluffs, 1);
  if (s !== null) give(s, 'Smooth talker', `${plural(p.bluffs[s]!, 'bluff')} nobody doubted`);
  s = top(p.caught, 1);
  if (s !== null) give(s, 'Fare dodger', `caught bluffing ${p.caught[s] === 1 ? 'once' : `${p.caught[s]} times`}`);
  s = top(p.gave, 2);
  if (s !== null) give(s, 'Ticket inspector', `handed out ${sips(p.gave[s]!)}`);
  s = top(right, 2);
  if (s !== null) give(s, 'Knows the timetable', guesses(s));
  s = top(p.waters, 1);
  if (s !== null) give(s, 'Brought a water bottle', plural(p.waters[s]!, 'water'));
  s = top(wrong, 2);
  if (s !== null) give(s, 'Got off at the wrong stop', guesses(s));
  const rest = ['Window seat', 'Aisle seat', 'Back row', 'Standing room', 'Front row', 'By the doors', 'Next to the luggage', 'Over the wheel', 'Folding seat', 'Top deck'];
  p.marks.forEach((m, i) => {
    if (!out.has(i)) give(i, rest[i % rest.length]!, p.gone[i] ? 'got off early' : m.length ? guesses(i) : 'just boarded');
  });
  return [...out.values()];
}
