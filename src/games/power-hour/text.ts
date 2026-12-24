/** Every line of copy that depends on the match. Pure: no DOM. */
import { drinkText } from '../../drink/drinks';
import type { Seat } from '../types';
import { isWaterRound, milestone, type ActiveTwist, type PHPub } from './engine';

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export function joinNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** What everybody (or the one player on this phone) takes this round. */
export function nowLine(p: PHPub, me: Seat | null): string {
  if (p.paused) return 'Paused';
  if (isWaterRound(p.round)) return 'Water, everyone';
  if (me !== null && p.wet[me]) return 'Water for you';
  return me === null ? 'One sip each' : 'One sip';
}

export function nextLine(p: PHPub): string {
  if (p.round === p.total) return 'Last round';
  const next = isWaterRound(p.round + 1) ? 'water, everyone' : 'one sip';
  const mark = milestone(p.round, p.total);
  return `${mark ? `${mark} · ` : ''}Next: ${next}`;
}

/** Under the twist: who drinks what. */
export function twistAsk(t: ActiveTwist, how: 'table' | 'host' | 'guest'): string {
  if (!t.drink) return '';
  const what = drinkText(t.drink);
  if (t.kind === 'all') return `Everyone: ${what}`;
  if (how === 'guest') return `If it hits you: ${what}`;
  return `Tap who it hits: ${what}`;
}

export interface Credit {
  seat: Seat;
  title: string;
  why: string;
}

/** Everybody else plays something. By seat, so no two are the same. */
const PARTS = ['Drums', 'Bass', 'Keys', 'Tambourine', 'Slap guitar', 'Cowbell', 'Handclaps', 'Triangle', 'Saxophone', 'Maracas', 'Backing vocals', 'Kazoo', 'Finger snaps', 'Synth pads', 'Air guitar', 'Whistling'];

/** Liner notes: a part for everyone. Never about drinking most. */
export function creditsOf(p: PHPub): Credit[] {
  const seats = Array.from({ length: p.n }, (_, i) => i);
  const got = new Map<Seat, [string, string]>();
  const sipRounds = Array.from({ length: p.round }, (_, i) => i + 1).filter((r) => !isWaterRound(r) && !p.missed.includes(r)).length;
  for (const i of seats) {
    if (p.gone[i]) got.set(i, ['Left the studio early', '']);
    else if (p.dry[i]! >= 2 && p.dry[i]! * 3 >= sipRounds) got.set(i, ['The Cool Head', `${p.dry[i]} rounds on water by choice`]);
  }
  const lead = (value: number[], title: string, why: (v: number) => string): void => {
    const pool = seats.filter((i) => !got.has(i));
    const top = Math.max(0, ...pool.map((i) => value[i]!));
    const who = pool.filter((i) => value[i] === top);
    if (top >= 2 && who.length <= 2) for (const i of who) got.set(i, [title, why(top)]);
  };
  lead(p.called, 'Lead vocals', (v) => `called up by ${plural(v, 'twist')}`);
  lead(p.caught, 'The Sample', (v) => `caught by ${plural(v, 'twist')}`);
  for (const i of seats) if (!got.has(i)) got.set(i, [PARTS[i % PARTS.length]!, '']);
  return seats.map((seat) => ({ seat, title: got.get(seat)![0], why: got.get(seat)![1] })).sort((a, b) => Number(p.gone[a.seat]) - Number(p.gone[b.seat]) || a.seat - b.seat);
}
