/** Words: what happened last, and who takes which prize home. Pure: no DOM. */
import { drinkText, type Drink } from '../../drink/drinks';
import type { Seat } from '../types';
import { BOTTLE_BY_ID } from './bottle';
import type { LastTurn, SpinMode, SpinPub } from './engine';
import { WEDGE_BY_ID } from './wedges';

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export function joinNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "drank 2 sips", "finished their drink", "took water". */
export function drankText(d: Drink): string {
  if (d.k === 'finish') return 'finished their drink';
  return d.k === 'water' ? 'took water' : `drank ${drinkText(d)}`;
}

/** One line about the turn before this one, for the sign above the attraction. */
export function lastLine(last: LastTurn, live: number, nameOf: (seat: Seat) => string): string {
  const who = nameOf(last.seat);
  if (last.did === 'left') return `${who} left the stall`;
  if (last.did === 'skipped') return `${who} was skipped`;
  if (last.glass !== null) {
    const drink = last.hits[0]?.drink ?? { k: 'water' };
    return `Glass ${last.glass + 1} was ${last.loaded ? 'loaded' : 'safe'}: ${who} ${drankText(drink)}`;
  }
  const wedge = last.cardId ? WEDGE_BY_ID.get(last.cardId) : undefined;
  if (last.did === 'dodged') return wedge?.kind === 'double' ? 'The next drink counts double' : `${wedge?.label ?? 'Safe'}: nobody drank`;
  if (last.did === 'done') {
    const card = last.cardId ? BOTTLE_BY_ID.get(last.cardId) : undefined;
    return card ? 'Done! Nobody drank' : `${who} did it, nobody drank`;
  }
  const dry = last.hits.filter((x) => x.drink.k === 'water');
  const wet = last.hits.filter((x) => x.drink.k !== 'water');
  const parts: string[] = [];
  if (wet.length) parts.push(`${wet.length > 3 ? (wet.length === live ? 'Everyone' : `${wet.length} players`) : joinNames(wet.map((x) => nameOf(x.seat)))} ${drankText(wet[0]!.drink)}`);
  if (dry.length) parts.push(`${dry.length > 2 ? `${dry.length} players` : joinNames(dry.map((x) => nameOf(x.seat)))} took water`);
  return parts.join(', ') || 'Nobody drank';
}

export type PrizeArt = 'star' | 'bear' | 'gift' | 'duck' | 'bell' | 'balloon' | 'trumpet' | 'ticket';

export interface Prize {
  seat: Seat;
  title: string;
  why: string;
  art: PrizeArt;
  /** Longest lucky run. */
  best: number;
}

/** "9 spins dodged in a row" / "4 safe glasses in a row". */
export const runText = (n: number, mode: SpinMode): string => (mode === 'roulette' ? `${plural(n, 'safe glass', 'safe glasses')} in a row` : `${plural(n, 'spin')} dodged in a row`);

/** Everybody with the longest lucky run of the match. */
export function luckiest(p: SpinPub): { seats: Seat[]; run: number } {
  const run = Math.max(0, ...p.stats.best);
  return { run, seats: run > 0 ? p.stats.best.map((v, i) => (v === run ? i : -1)).filter((i) => i >= 0) : [] };
}

/** One prize each, luckiest first. Prizes are for luck and nerve, never for drinking. */
export function programmeOf(p: SpinPub): Prize[] {
  const st = p.stats;
  const seats = Array.from({ length: p.n }, (_, i) => i);
  const live = seats.filter((i) => !p.gone[i]);
  const got = new Map<Seat, Omit<Prize, 'seat' | 'best'>>();
  const give = (who: Seat[], title: string, art: PrizeArt, why: (i: Seat) => string) => {
    for (const i of who) if (!got.has(i)) got.set(i, { title, art, why: why(i) });
  };
  /** The one or two players without a prize yet who lead in `value`. */
  const lead = (value: number[], min: number): Seat[] => {
    const pool = live.filter((i) => !got.has(i));
    const top = Math.max(0, ...pool.map((i) => value[i]!));
    const who = top >= min ? pool.filter((i) => value[i] === top) : [];
    return who.length <= 2 ? who : [];
  };
  for (const i of seats) if (p.gone[i]) got.set(i, { title: 'Left early', art: 'ticket', why: '' });
  const lucky = luckiest(p);
  if (lucky.seats.length <= 3) give(lucky.seats, 'Lucky star', 'star', (i) => runText(st.best[i]!, p.mode));
  if (p.mode === 'roulette') {
    give(lead(st.bells, 1), 'Bell ringer', 'bell', (i) => `found the loaded glass ${plural(st.bells[i]!, 'time')}`);
    give(live.filter((i) => st.bells[i] === 0), 'Steady hand', 'bear', () => 'never found the loaded glass');
  } else {
    give(lead(st.done, 1), 'Showstopper', 'trumpet', (i) => `took on ${plural(st.done[i]!, 'challenge')}`);
    give(lead(st.given, 1), 'Generous host', 'gift', (i) => `handed out ${plural(st.given[i]!, 'round')}`);
    give(lead(st.hits, 2), p.mode === 'wheel' ? 'Wheel magnet' : 'Bottle magnet', 'balloon', (i) => `picked ${plural(st.hits[i]!, 'time')}`);
    give(lead(st.refused, 1), 'No, thank you', 'duck', (i) => `passed on ${plural(st.refused[i]!, 'challenge')}`);
  }
  give(live, 'Good sport', 'bear', (i) => (st.best[i] ? `best run: ${runText(st.best[i]!, p.mode)}` : 'kept coming back'));
  return seats
    .map((seat) => ({ seat, best: st.best[seat]!, ...got.get(seat)! }))
    .sort((a, b) => Number(p.gone[a.seat]) - Number(p.gone[b.seat]) || Number(b.title === 'Lucky star') - Number(a.title === 'Lucky star') || b.best - a.best || a.seat - b.seat);
}
