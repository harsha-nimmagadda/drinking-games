import { eligible } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, parseRules, type Level, type NightRules } from '../../drink/night';
import { makeRng } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
import { bool, isInt, isIntArray, isObj, pick } from '../util';
import { TWIST_BY_ID, TWISTS, type Twist, type TwistKind } from './twists';

/*
 * POWER HOUR: engine rules
 *  - Round r starts at (r - 1) * interval of RUNNING time (pauses do not count) and round 1 starts at once. At the
 *    start of a round everybody takes ONE sip, whatever the pace. Every tenth round is a water round for everyone.
 *  - A round is settled when it closes (next chime, the end, somebody leaving), so a wrong tap can still be undone
 *    and the night tally, which only counts upwards, never sees it.
 *  - `tick(now)` follows the clock. If the phone slept through some rounds, the clock catches up but nobody heard those
 *    chimes: they go down as missed, not as sips.
 *  - Views carry `{ limitMs, counter }`: limitMs = time left in the round when `counter` last changed. That happens on
 *    every chime, pause and resume, and every ten seconds so a guest phone that was asleep finds its place again.
 *  - Who may do what: PAUSE / RESUME: any live player (someone always needs a break).  WATER: only for yourself.
 *    PICK (who a twist hits): yourself, or the host for anybody.  SKIP TWIST and END: the host = the lowest live seat.
 */

// ---- settings ---------------------------------------------------------------------------------

export type IntervalOpt = 30 | 45 | 60 | 90;
export type RoundsOpt = 30 | 60 | 100;
export const INTERVALS: readonly IntervalOpt[] = [30, 45, 60, 90];
export const ROUND_OPTS: readonly RoundsOpt[] = [30, 60, 100];

export interface PHSettings {
  night: NightRules;
  /** Seconds between sips. */
  interval: IntervalOpt;
  rounds: RoundsOpt;
  /** Show twist cards (about every fifth round). */
  twists: boolean;
}

export const DEFAULT_SETTINGS: PHSettings = { night: DEFAULT_RULES, interval: 60, rounds: 60, twists: true };

export function parseSettings(x: unknown): PHSettings {
  const o = isObj(x) ? x : {};
  return {
    night: parseRules(o.night),
    interval: pick(o.interval, INTERVALS, DEFAULT_SETTINGS.interval),
    rounds: pick(o.rounds, ROUND_OPTS, DEFAULT_SETTINGS.rounds),
    twists: bool(o.twists, DEFAULT_SETTINGS.twists),
  };
}

/** Every tenth round is water for everyone. */
export const WATER_EVERY = 10;
export const isWaterRound = (round: number): boolean => round % WATER_EVERY === 0;
/** Changing your mind this soon after the chime still changes what you take this round. */
export const SWITCH_MS = 20_000;
/** How often the clock is sent again, and how close to the chime it is left alone. */
const SYNC_MS = 10_000;
const SYNC_QUIET_MS = 6_000;

/** A milestone label for a round, or null. */
export function milestone(round: number, total: number): string | null {
  if (round === total) return 'Last round';
  if (round * 2 === total) return 'Halfway';
  if (round === total - 5) return 'Five more after this';
  return null;
}

// ---- state & actions --------------------------------------------------------------------------

export type Phase = 'run' | 'over';
export type EndReason = 'done' | 'ended' | 'left';

export interface ActiveTwist {
  id: string;
  kind: TwistKind;
  level: Level;
  /** Two random live players for {a} / {b} (same seat if only one is left). */
  a: Seat;
  b: Seat;
  /** Scaled drink for 'all' and 'pick' twists. */
  drink: Drink | null;
  /** Seats marked on a 'pick' twist. They drink when the round closes; until then it can be undone. */
  picked: Seat[];
}

export interface PlannedTwist {
  round: number;
  id: string;
}

export interface PHState {
  n: number;
  rng: number;
  settings: PHSettings;
  total: number;
  intervalMs: number;
  startedAt: number;
  pausedAt: number | null;
  pausedTotal: number;
  /** The round in progress (1..total). */
  round: number;
  /** Changes whenever the countdown must be re-synced (round, pause, resume). */
  counter: number;
  /** Ms left in the round when `counter` last changed. */
  limitMs: number;
  /** Running time when the clock was last sent out. */
  syncedAt: number;
  phase: Phase;
  endReason: EndReason | null;
  plan: PlannedTwist[];
  twist: ActiveTwist | null;
  /** Units per seat for the night tally: closed rounds only. */
  drinks: number[];
  shots: number[];
  waters: number[];
  /** Sip rounds this player chose to take as water. */
  dry: number[];
  /** Times a twist hit this player. */
  caught: number[];
  /** Times a twist called this player by name. */
  called: number[];
  /** Who is on water from here on. */
  water: boolean[];
  /** Who takes water this round. */
  wet: boolean[];
  gone: boolean[];
  /** Rounds nobody heard (the phone was asleep). */
  missed: number[];
  /** Twists played to the end. */
  twists: number;
}

export type PHAction =
  | { t: 'pause' }
  | { t: 'resume' }
  | { t: 'skip' }
  | { t: 'end' }
  | { t: 'water'; on: boolean }
  | { t: 'pick'; seat: Seat; on: boolean };

export function parseAction(x: unknown): PHAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'pause':
    case 'resume':
    case 'skip':
    case 'end':
      return { t: x.t };
    case 'water':
      return typeof x.on === 'boolean' ? { t: 'water', on: x.on } : null;
    case 'pick':
      return isInt(x.seat, 0, 15) && typeof x.on === 'boolean' ? { t: 'pick', seat: x.seat, on: x.on } : null;
    default:
      return null;
  }
}

// ---- helpers ----------------------------------------------------------------------------------

const liveSeats = (s: PHState): Seat[] => Array.from({ length: s.n }, (_, i) => i).filter((i) => !s.gone[i]);

/** The host: the lowest live seat (seat 0 unless they left). */
export const hostSeat = (s: Pick<PHState, 'n' | 'gone'>): Seat => {
  for (let i = 0; i < s.n; i++) if (!s.gone[i]) return i;
  return 0;
};

const elapsedAt = (s: PHState, now: number): number => Math.max(0, (s.pausedAt ?? now) - s.startedAt - s.pausedTotal);

/** Twist rounds: about every fifth round, jittered by seed (never round 1, a water round or the last round). */
function planTwists(rng: ReturnType<typeof makeRng>, settings: PHSettings, total: number, n: number): PlannedTwist[] {
  if (!settings.twists) return [];
  const rules = settings.night;
  const rounds: number[] = [];
  for (let base = 5; base < total; base += 5) {
    const r = isWaterRound(base) ? base + (rng.int(2) ? 1 : -1) : base + rng.int(3) - 1;
    rounds.push(r);
  }
  const used = new Set<string>();
  const plan: PlannedTwist[] = [];
  rounds.forEach((round, i) => {
    const frac = rounds.length > 1 ? i / (rounds.length - 1) : 1;
    const target = Math.max(1, Math.min(rules.level, 1 + Math.round((rules.level - 1) * frac))) as Level;
    const lo = Math.max(1, target - 1) as Level;
    const id = drawTwist(rng, rules, n, used, target, lo);
    if (id === null) return;
    used.add(id);
    plan.push({ round, id });
  });
  return plan;
}

/** A card the crew allows: near the wanted level and new if possible. Null rather than one from their No-list. */
export function drawTwist(rng: ReturnType<typeof makeRng>, rules: NightRules, players: number, used: ReadonlySet<string>, level: Level, minLevel: Level, cards: readonly Twist[] = TWISTS): string | null {
  const allowed = eligible(cards, rules, { players });
  const fresh = allowed.filter((t) => !used.has(t.id));
  const near = fresh.filter((t) => t.level <= level && t.level >= minLevel);
  const pool = near.length > 0 ? near : fresh.length > 0 ? fresh : allowed;
  return pool.length > 0 ? pool[rng.int(pool.length)]!.id : null;
}

const plus = (xs: readonly number[], who: (i: Seat) => boolean, by = 1): number[] => xs.map((v, i) => (who(i) ? v + by : v));

/** Write down what `who` took this round: the sip or water, and the twist if it hit them. */
function settle(s: PHState, who: (i: Seat) => boolean): PHState {
  const here = (i: Seat): boolean => !s.gone[i] && who(i);
  const next: PHState = {
    ...s,
    drinks: plus(s.drinks, (i) => here(i) && !s.wet[i]),
    waters: plus(s.waters, (i) => here(i) && !!s.wet[i]),
    dry: isWaterRound(s.round) ? s.dry : plus(s.dry, (i) => here(i) && !!s.wet[i]),
  };
  const tw = s.twist;
  if (!tw?.drink) return next;
  const hit = (i: Seat): boolean => here(i) && (tw.kind === 'all' || tw.picked.includes(i));
  const drank = (i: Seat): boolean => hit(i) && !s.water[i];
  next.drinks = plus(next.drinks, drank, drinkUnits(tw.drink));
  if (tw.drink.k === 'shot') next.shots = plus(next.shots, drank);
  next.waters = plus(next.waters, (i) => hit(i) && !!s.water[i]);
  if (tw.kind === 'pick') next.caught = plus(next.caught, hit);
  return next;
}

function closeRound(s: PHState): PHState {
  return { ...settle(s, () => true), twist: null, twists: s.twists + (s.twist ? 1 : 0) };
}

function finish(s: PHState, endReason: EndReason): PHState {
  return { ...closeRound(s), phase: 'over', endReason, pausedAt: null, limitMs: 0, counter: s.counter + 1 };
}

function openRound(s: PHState, round: number): PHState {
  return revealTwist({ ...s, round, wet: s.water.map((w) => w || isWaterRound(round)) });
}

const names = (card: Twist, token: 'a' | 'b'): boolean => card.text.includes(`{${token}}`);

function revealTwist(s: PHState): PHState {
  const planned = s.plan.find((p) => p.round === s.round);
  let card = planned ? TWIST_BY_ID.get(planned.id) : undefined;
  if (!card) return { ...s, twist: null };
  const rng = makeRng(s.rng);
  const live = liveSeats(s);
  // Players may have left since the cards were dealt.
  if ((card.min ?? 1) > live.length) {
    const id = drawTwist(rng, s.settings.night, live.length, new Set(s.plan.map((p) => p.id)), card.level, 1);
    card = id === null ? undefined : TWIST_BY_ID.get(id);
    if (!card) return { ...s, rng: rng.state(), twist: null };
  }
  const a = live[rng.int(live.length)] ?? 0;
  const others = live.filter((i) => i !== a);
  const b = others.length > 0 ? others[rng.int(others.length)]! : a;
  const drink = card.drink ? scaleDrink(card.drink, s.settings.night) : null;
  const c = card;
  return {
    ...s,
    rng: rng.state(),
    called: plus(s.called, (i) => (i === a && names(c, 'a')) || (i === b && names(c, 'b'))),
    twist: { id: c.id, kind: c.kind, level: c.level, a, b, drink, picked: [] },
  };
}

// ---- views ------------------------------------------------------------------------------------

export interface PHPub {
  n: number;
  round: number;
  total: number;
  intervalMs: number;
  limitMs: number;
  counter: number;
  paused: boolean;
  phase: Phase;
  endReason: EndReason | null;
  twist: ActiveTwist | null;
  drinks: number[];
  shots: number[];
  waters: number[];
  dry: number[];
  caught: number[];
  called: number[];
  water: boolean[];
  wet: boolean[];
  gone: boolean[];
  missed: number[];
  twists: number;
}

export type PHPriv = null;
export type PHView = PartyView<PHPub, PHPriv>;

export function publicView(s: PHState): PHPub {
  return {
    n: s.n,
    round: s.round,
    total: s.total,
    intervalMs: s.intervalMs,
    limitMs: s.limitMs,
    counter: s.counter,
    paused: s.pausedAt !== null,
    phase: s.phase,
    endReason: s.endReason,
    twist: s.twist ? { ...s.twist, picked: s.twist.picked.slice() } : null,
    drinks: s.drinks.slice(),
    shots: s.shots.slice(),
    waters: s.waters.slice(),
    dry: s.dry.slice(),
    caught: s.caught.slice(),
    called: s.called.slice(),
    water: s.water.slice(),
    wet: s.wet.slice(),
    gone: s.gone.slice(),
    missed: s.missed.slice(),
    twists: s.twists,
  };
}

export function privateView(): PHPriv {
  return null;
}

const END_REASONS: readonly EndReason[] = ['done', 'ended', 'left'];
const isBoolArray = (x: unknown, len: number): x is boolean[] => Array.isArray(x) && x.length === len && x.every((v) => typeof v === 'boolean');

export function parseView(x: unknown): PHView | null {
  if (!isObj(x) || !isObj(x.pub)) return null;
  if (x.priv !== null && x.priv !== undefined) return null;
  const p = x.pub;
  if (!isInt(p.n, 2, 16)) return null;
  const n = p.n;
  if (!ROUND_OPTS.includes(p.total as RoundsOpt)) return null;
  const total = p.total as number;
  if (!isInt(p.round, 1, total)) return null;
  if (!isInt(p.intervalMs, 30_000, 90_000)) return null;
  if (!isInt(p.limitMs, 0, p.intervalMs)) return null;
  if (!isInt(p.counter, 0, 10_000_000)) return null;
  if (typeof p.paused !== 'boolean') return null;
  if (p.phase !== 'run' && p.phase !== 'over') return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;
  if (!isIntArray(p.drinks, n, 0, 1_000_000)) return null;
  if (!isIntArray(p.shots, n, 0, 1000) || !isIntArray(p.waters, n, 0, 1000) || !isIntArray(p.dry, n, 0, 1000)) return null;
  if (!isIntArray(p.caught, n, 0, 1000) || !isIntArray(p.called, n, 0, 1000)) return null;
  if (!isBoolArray(p.water, n) || !isBoolArray(p.wet, n) || !isBoolArray(p.gone, n)) return null;
  if (!isIntArray(p.missed, null, 1, total) || p.missed.length > total || !isInt(p.twists, 0, total)) return null;

  let twist: ActiveTwist | null = null;
  if (p.twist !== null) {
    const t = p.twist;
    if (!isObj(t) || typeof t.id !== 'string') return null;
    const card = TWIST_BY_ID.get(t.id);
    if (!card || t.kind !== card.kind || t.level !== card.level) return null;
    if (!isInt(t.a, 0, n - 1) || !isInt(t.b, 0, n - 1)) return null;
    let drink: Drink | null = null;
    if (t.drink !== null) {
      drink = parseDrink(t.drink);
      if (!drink) return null;
    }
    if (!isIntArray(t.picked, null, 0, n - 1) || t.picked.length > n) return null;
    twist = { id: card.id, kind: card.kind, level: card.level, a: t.a, b: t.b, drink, picked: t.picked };
  }

  return {
    pub: {
      n,
      round: p.round,
      total,
      intervalMs: p.intervalMs,
      limitMs: p.limitMs,
      counter: p.counter,
      paused: p.paused,
      phase: p.phase,
      endReason: p.endReason as EndReason | null,
      twist,
      drinks: p.drinks,
      shots: p.shots,
      waters: p.waters,
      dry: p.dry,
      caught: p.caught,
      called: p.called,
      water: p.water,
      wet: p.wet,
      gone: p.gone,
      missed: p.missed,
      twists: p.twists,
    },
    priv: null,
  };
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: PHSettings, seed: number, now: number, _mode: PlayMode = 'online'): PHState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const total = settings.rounds;
  const plan = planTwists(rng, settings, total, n);
  const intervalMs = settings.interval * 1000;
  const zero = () => Array<number>(n).fill(0);
  const no = () => Array<boolean>(n).fill(false);
  return {
    n,
    rng: rng.state(),
    settings,
    total,
    intervalMs,
    startedAt: now,
    pausedAt: null,
    pausedTotal: 0,
    round: 1,
    counter: 1,
    limitMs: intervalMs,
    syncedAt: 0,
    phase: 'run',
    endReason: null,
    plan,
    twist: null,
    drinks: zero(),
    shots: zero(),
    waters: zero(),
    dry: zero(),
    caught: zero(),
    called: zero(),
    water: no(),
    wet: no(),
    gone: no(),
    missed: [],
    twists: 0,
  };
}

const range = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** Follow the clock. Never moves backwards. */
export function tick(s: PHState, now: number): PHState | null {
  if (s.phase !== 'run' || s.pausedAt !== null) return null;
  const elapsed = elapsedAt(s, now);
  if (elapsed >= s.total * s.intervalMs) {
    return { ...finish(s, 'done'), round: s.total, missed: [...s.missed, ...range(s.round + 1, s.total)] };
  }
  const target = Math.min(s.total, Math.floor(elapsed / s.intervalMs) + 1);
  const left = Math.max(1, Math.ceil(target * s.intervalMs - elapsed));
  if (target > s.round) {
    const next = openRound({ ...closeRound(s), missed: [...s.missed, ...range(s.round + 1, target - 1)] }, target);
    return { ...next, counter: s.counter + 1, limitMs: left, syncedAt: elapsed };
  }
  if (target === s.round && elapsed - s.syncedAt >= SYNC_MS && left > SYNC_QUIET_MS) return { ...s, counter: s.counter + 1, limitMs: left, syncedAt: elapsed };
  return null;
}

export function apply(s: PHState, seat: Seat, a: PHAction, now: number): PHState | null {
  if (!Number.isInteger(seat) || seat < 0 || seat >= s.n || s.gone[seat] || s.phase !== 'run') return null;
  const leftIn = (t: PHState): number => Math.min(s.intervalMs, Math.max(1, Math.ceil(s.round * s.intervalMs - elapsedAt(t, now))));

  switch (a.t) {
    case 'pause': {
      if (s.pausedAt !== null) return null;
      return { ...s, pausedAt: now, limitMs: leftIn(s), counter: s.counter + 1 };
    }
    case 'resume': {
      if (s.pausedAt === null) return null;
      const t = { ...s, pausedAt: null, pausedTotal: s.pausedTotal + Math.max(0, now - s.pausedAt) };
      return { ...t, limitMs: leftIn(t), counter: s.counter + 1, syncedAt: elapsedAt(t, now) };
    }
    case 'skip':
      if (seat !== hostSeat(s) || !s.twist) return null;
      return { ...s, twist: null };
    case 'end':
      return seat === hostSeat(s) ? finish(s, 'ended') : null;
    case 'water': {
      if (s.water[seat] === a.on) return null;
      const water = s.water.map((w, i) => (i === seat ? a.on : w));
      const intoRound = elapsedAt(s, now) - (s.round - 1) * s.intervalMs;
      const early = intoRound < SWITCH_MS && !isWaterRound(s.round);
      return { ...s, water, wet: early ? s.wet.map((w, i) => (i === seat ? a.on : w)) : s.wet };
    }
    case 'pick': {
      const tw = s.twist;
      if (!tw || tw.kind !== 'pick' || a.seat >= s.n || s.gone[a.seat]) return null;
      if (seat !== a.seat && seat !== hostSeat(s)) return null;
      if (tw.picked.includes(a.seat) === a.on) return null;
      return { ...s, twist: { ...tw, picked: a.on ? [...tw.picked, a.seat] : tw.picked.filter((i) => i !== a.seat) } };
    }
  }
}

export function leave(s: PHState, seat: Seat, _now: number): PHState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  // Their last round counts before they go.
  const done = s.phase === 'run' ? settle(s, (i) => i === seat) : s;
  const next: PHState = { ...done, gone: s.gone.map((g, i) => g || i === seat) };
  if (s.phase === 'over') return next;
  const live = liveSeats(next);
  if (live.length < 2) return finish(next, 'left');
  const tw = next.twist;
  if (!tw) return next;
  // A twist never waits for somebody who is not here: the next player along steps in.
  const stand = (other: Seat): Seat => live.find((i) => i > seat && i !== other) ?? live.find((i) => i !== other)!;
  const a = tw.a === seat ? stand(tw.b) : tw.a;
  const b = tw.b === seat ? stand(a) : tw.b;
  return { ...next, twist: { ...tw, a, b, picked: tw.picked.filter((i) => i !== seat) } };
}

/** Rounds the table really played. */
export const played = (p: Pick<PHPub, 'round' | 'missed'>): number => p.round - p.missed.length;

export function summary(p: PHPub): ViewSummary {
  const drinks = p.drinks.slice();
  const counts = { shots: p.shots.slice(), finishes: Array<number>(p.n).fill(0), waters: p.waters.slice() };
  if (p.phase === 'over') return { toAct: [], passTo: null, status: 'The record is over', drinks, counts, outcome: outcome(p) };
  const mins = Math.ceil(((p.total - p.round + 1) * p.intervalMs) / 60_000);
  return {
    toAct: p.gone.map((g, i) => (g ? -1 : i)).filter((i) => i >= 0),
    passTo: null,
    quiet: true,
    status: p.paused ? 'Paused' : `${mins} min to go`,
    drinks,
    counts,
    outcome: null,
  };
}

function outcome(p: PHPub): Outcome {
  const n = played(p);
  const rounds = `${n} ${n === 1 ? 'round' : 'rounds'}`;
  const title = p.endReason === 'done' ? "That's the whole record" : p.endReason === 'left' ? 'The studio is empty' : 'Needle up';
  const text = p.endReason === 'done' ? (p.missed.length ? `${rounds} played. ${p.missed.length} went by while the phone was asleep.` : `All ${rounds} played.`) : `You played ${rounds} of ${p.total}.`;
  return { winners: [], title, text };
}

export const engine: GameEngine<PHState, PHAction, PHPub, PHPriv, PHSettings> = {
  init,
  parseAction,
  apply,
  tick,
  publicView,
  privateView,
  parseView,
  summary,
  leave,
};
