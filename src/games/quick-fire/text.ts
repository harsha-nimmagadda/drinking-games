/** Copy: rules on the labels, what went wrong, and the closing titles. Pure: no DOM. */
import type { Seat } from '../types';
import { keptOf, type MiniId, type QFPub, type Why } from './engine';

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export function joinNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** One or two short lines under the label before the match is struck. */
export function ruleOf(p: Pick<QFPub, 'mini' | 'buzzN' | 'pass'>): string {
  switch (p.mini) {
    case 'bomb':
      return p.pass ? 'Say something that fits, then pass the phone. The fuse is a secret: whoever holds the bomb when it blows drinks 3.' : 'On your turn, say something that fits and pass the bomb. The fuse is a secret: whoever holds it when it blows drinks 3.';
    case 'buzz':
      return `Count up, one number each. Say “Buzz” instead of every multiple of ${p.buzzN} and every number with a ${p.buzzN} in it.`;
    case 'clash':
      return 'Five seconds each to name something that fits. Freeze or repeat and you drink 2.';
    case 'reflex':
      return p.pass ? 'Wait for the flame, then do it. The last one drinks 2.' : 'Wait for the flame, then tap. The slowest drinks 2, and a tap too early costs 3.';
    case 'rhyme':
      return 'Go round the table with words that rhyme. The first to run dry drinks 2.';
  }
}

export const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

export const itemLabel = (mini: MiniId): string => (mini === 'rhyme' ? 'Rhyme with' : mini === 'reflex' ? 'Challenge' : 'Category');

const WHYS: Record<Why, string> = {
  boom: 'held the bomb when it blew',
  buzz: 'got the number wrong',
  fail: 'froze or repeated one',
  time: 'ran out of time',
  last: 'came last',
  slow: 'never tapped',
  false: 'tapped too early',
  picked: 'ran out of rhymes',
};
export const whyText = (why: Why): string => WHYS[why];

export interface Title {
  seat: Seat;
  title: string;
  why: string;
  kept: number;
}

/** A closing title for everybody, best kept first. Never about how much they drank. */
export function titlesOf(p: Pick<QFPub, 'n' | 'log' | 'gone'>): Title[] {
  const kept = keptOf(p);
  const total = p.log.length;
  const lost = (s: Seat, why: Why) => p.log.reduce((a, b) => a + b.lost.filter((l) => l.seat === s && l.why === why).length, 0);
  const best = p.log.reduce<{ seat: Seat; ms: number } | null>((a, b) => (b.best && (!a || b.best.ms < a.ms) ? b.best : a), null);
  const top = Math.max(0, ...kept.filter((_, i) => !p.gone[i]));
  const seats = Array.from({ length: p.n }, (_, i) => i);
  const row = (seat: Seat): Title => {
    const mk = (title: string, why: string): Title => ({ seat, title, why, kept: kept[seat]! });
    if (p.gone[seat]) return mk('Left early', '');
    if (total === 0) return mk('Unopened', '');
    if (kept[seat] === top && top > 0) return mk('Safety match', kept[seat] === total ? 'never got burnt' : `burnt only ${times(total - kept[seat]!)}`);
    if (best?.seat === seat) return mk('Quickest flame', `tapped in ${best.ms} ms`);
    const why = (['boom', 'false', 'buzz', 'picked', 'fail', 'time', 'slow', 'last'] as Why[]).map((w) => ({ w, n: lost(seat, w) })).reduce((a, b) => (b.n > a.n ? b : a));
    const T: Record<Why, [string, string]> = {
      boom: ['Short fuse', 'held the bomb'],
      false: ['Early spark', 'tapped too early'],
      buzz: ['Off by one', 'lost count'],
      picked: ['Off rhyme', 'ran dry'],
      fail: ['Lost for words', 'froze'],
      time: ['Lost for words', 'ran out of time'],
      slow: ['Damp match', 'forgot to tap'],
      last: ['Slow burner', 'came last'],
    };
    const [title, what] = T[why.w];
    return mk(title, `${what} ${times(why.n)}`);
  };
  return seats.map(row).sort((a, b) => Number(p.gone[a.seat]) - Number(p.gone[b.seat]) || b.kept - a.kept || a.seat - b.seat);
}
