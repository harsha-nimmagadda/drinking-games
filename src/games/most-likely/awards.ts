/** Words and end-of-show titles. Pure: no DOM. */
import type { Seat } from '../types';
import { stars, type Award, type MLPub } from './engine';
import { PROMPT_BY_ID } from './prompts';

/** "fall asleep first?" -> "fall asleep first" */
export const stem = (promptId: string | null): string => (promptId ? (PROMPT_BY_ID.get(promptId)?.text ?? '') : '').replace(/\s*\?\s*$/, '');

export const awardName = (a: Pick<Award, 'promptId' | 'hot'>): string => `${a.hot ? 'Least' : 'Most'} likely to ${stem(a.promptId)}`;

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export function joinNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

export interface Credit {
  seat: Seat;
  title: string;
  why: string;
  votes: number;
  awards: Award[];
  /** Categories won (more than `awards` lists after a very long show). */
  won: number;
}

/**
 * One entry per player for the programme, most decorated first. Titles are about votes, never about drinking, and
 * each player gets the first one that fits. Players who left get no title.
 */
export function programme(p: MLPub): Credit[] {
  const f = p.final;
  if (!f) return [];
  const seats = Array.from({ length: p.n }, (_, i) => i);
  const live = seats.filter((i) => !p.gone[i]);
  const title = new Map<Seat, [string, string]>();
  const give = (who: Seat[], name: string, why: (i: Seat) => string) => {
    for (const i of who) if (!title.has(i)) title.set(i, [name, why(i)]);
  };
  /** The untitled player(s) with the highest value, if that singles anybody out. */
  const best = (value: number[], min: number): Seat[] => {
    const pool = live.filter((i) => !title.has(i));
    const top = Math.max(0, ...pool.map((i) => value[i] ?? 0));
    const who = top >= min ? pool.filter((i) => value[i] === top) : [];
    return who.length <= 2 ? who : [];
  };
  for (const i of seats) if (p.gone[i]) title.set(i, ['Left early', '']);
  const top = stars(p);
  give(top, top.length > 1 ? 'Shared star of the night' : 'Star of the night', () => 'most votes of all');
  give(best(f.selfs, 1), 'Own biggest fan', (i) => `${plural(f.selfs[i] ?? 0, 'vote')} for themselves`);
  give(best(f.jury, 2), 'Voice of the jury', (i) => `picked the winner ${plural(f.jury[i] ?? 0, 'time')}`);
  const least = Math.min(...live.map((i) => p.scores[i] ?? 0));
  if (top.length > 0) give(live.filter((i) => p.scores[i] === least), 'Under the radar', () => 'fewest votes');
  give(live.filter((i) => (p.scores[i] ?? 0) > 0), 'Nominee', () => 'always in the running');
  give(live, 'Guest of honour', () => '');
  return seats
    .map((seat): Credit => {
      const [name, why] = title.get(seat)!;
      return { seat, title: name, why, votes: p.scores[seat] ?? 0, awards: f.awards.filter((a) => a.seats.includes(seat)), won: f.won[seat] ?? 0 };
    })
    .sort((a, b) => Number(p.gone[a.seat]) - Number(p.gone[b.seat]) || b.votes - a.votes || b.won - a.won || a.seat - b.seat);
}
