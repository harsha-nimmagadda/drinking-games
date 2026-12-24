import { cleanText, isInt, isObj } from '../games/util';
import { readStore, writeStore } from '../ui/storage';
import { drinkUnits, type Drink } from './drinks';

export interface PersonTally {
  units: number;
  shots: number;
  finishes: number;
  waters: number;
}

export interface TallyData {
  since: number;
  people: Record<string, PersonTally>;
}

export interface TallyRow extends PersonTally {
  name: string;
  title: string;
}

export interface TallyStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const TALLY_KEY = 'bu.tally.v1';

const defaultStorage: TallyStorage = {
  getItem: readStore,
  setItem: writeStore,
};

function parsePerson(x: unknown): PersonTally | null {
  if (!isObj(x)) return null;
  const units = isInt(x.units, 0, 100_000) ? x.units : 0;
  const shots = isInt(x.shots, 0, 10_000) ? x.shots : 0;
  const finishes = isInt(x.finishes, 0, 10_000) ? x.finishes : 0;
  const waters = isInt(x.waters, 0, 10_000) ? x.waters : 0;
  return { units, shots, finishes, waters };
}

export function parseTally(x: unknown, now = Date.now()): TallyData {
  if (!isObj(x)) return { since: now, people: {} };
  const since = typeof x.since === 'number' && Number.isFinite(x.since) && x.since > 0 ? Math.floor(x.since) : now;
  const people: Record<string, PersonTally> = {};
  if (isObj(x.people)) {
    for (const [rawName, rawVal] of Object.entries(x.people)) {
      const name = cleanText(rawName, 20);
      const p = parsePerson(rawVal);
      if (name && p) people[name] = p;
    }
  }
  return { since, people };
}

export function loadTally(store: TallyStorage = defaultStorage): TallyData {
  try {
    const raw = store.getItem(TALLY_KEY);
    if (!raw) return { since: Date.now(), people: {} };
    return parseTally(JSON.parse(raw));
  } catch {
    return { since: Date.now(), people: {} };
  }
}

export function saveTally(data: TallyData, store: TallyStorage = defaultStorage): void {
  store.setItem(TALLY_KEY, JSON.stringify(data));
}

function ensurePerson(data: TallyData, rawName: string): PersonTally | null {
  const name = cleanText(rawName, 20);
  if (!name) return null;
  if (!data.people[name]) data.people[name] = { units: 0, shots: 0, finishes: 0, waters: 0 };
  return data.people[name]!;
}

/** Record a single Drink event for `name` into the night tally. */
export function record(name: string, drink: Drink, store: TallyStorage = defaultStorage): void {
  const data = loadTally(store);
  const p = ensurePerson(data, name);
  if (!p) return;
  p.units += drinkUnits(drink);
  if (drink.k === 'shot') p.shots += 1;
  else if (drink.k === 'finish') p.finishes += 1;
  else if (drink.k === 'water') p.waters += 1;
  saveTally(data, store);
}

/** Record positive drink `units` for `name` into the night tally. */
export function recordUnits(name: string, units: number, store: TallyStorage = defaultStorage): void {
  if (!Number.isFinite(units) || units <= 0) return;
  const data = loadTally(store);
  const p = ensurePerson(data, name);
  if (!p) return;
  p.units += Math.round(units);
  saveTally(data, store);
}

export function resetTally(now = Date.now(), store: TallyStorage = defaultStorage): TallyData {
  const fresh: TallyData = { since: now, people: {} };
  saveTally(fresh, store);
  return fresh;
}

export function wastedTitle(units: number): string {
  if (units < 3) return 'Sober-ish';
  if (units < 8) return 'Tipsy';
  if (units < 15) return 'Buzzing';
  if (units < 25) return 'Merry';
  if (units < 40) return 'Sloshed';
  return 'Legend';
}

export function leaderboard(store: TallyStorage = defaultStorage): TallyRow[] {
  const data = loadTally(store);
  return Object.entries(data.people)
    .map(([name, p]) => ({ name, ...p, title: wastedTitle(p.units) }))
    .sort((a, b) => b.units - a.units || b.shots - a.shots || b.finishes - a.finishes || a.name.localeCompare(b.name));
}

type CountKey = 'shots' | 'finishes' | 'waters';
const COUNT_KEYS: readonly CountKey[] = ['shots', 'finishes', 'waters'];

/**
 * Tracks `ViewSummary.drinks` and `counts`: cumulative per-seat values and records positive deltas
 * into the night tally under each player's name. Never records negatives or duplicates.
 */
export class TallyTracker {
  private last: number[];
  private lastCounts: Record<CountKey, number[]>;

  constructor(
    private readonly names: readonly string[],
    private readonly store: TallyStorage = defaultStorage,
  ) {
    const zero = () => Array<number>(names.length).fill(0);
    this.last = zero();
    this.lastCounts = { shots: zero(), finishes: zero(), waters: zero() };
  }

  /** Reset baseline to 0 (e.g. when a new match starts on the same screen). */
  reset(): void {
    this.last.fill(0);
    for (const k of COUNT_KEYS) this.lastCounts[k].fill(0);
  }

  update(drinks: readonly number[] | undefined, counts?: Partial<Record<CountKey, readonly number[]>>): void {
    if (counts) this.updateCounts(counts);
    if (!drinks) return;
    for (let i = 0; i < this.names.length; i++) {
      const val = drinks[i];
      if (typeof val !== 'number' || !Number.isFinite(val)) continue;
      const prev = this.last[i] ?? 0;
      if (val > prev) {
        const delta = val - prev;
        this.last[i] = val;
        recordUnits(this.names[i]!, delta, this.store);
      }
    }
  }

  private updateCounts(counts: Partial<Record<CountKey, readonly number[]>>): void {
    let data: TallyData | null = null;
    for (const k of COUNT_KEYS) {
      for (let i = 0; i < this.names.length; i++) {
        const val = counts[k]?.[i];
        const prev = this.lastCounts[k][i] ?? 0;
        if (typeof val !== 'number' || !Number.isFinite(val) || val <= prev) continue;
        this.lastCounts[k][i] = val;
        data ??= loadTally(this.store);
        const p = ensurePerson(data, this.names[i]!);
        if (p) p[k] += Math.round(val - prev);
      }
    }
    if (data) saveTally(data, this.store);
  }
}
