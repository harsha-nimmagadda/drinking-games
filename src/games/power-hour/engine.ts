import { eligible } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, parseRules, type Level, type NightRules } from '../../drink/night';
import { makeRng } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
import { bool, isInt, isIntArray, isObj, pick } from '../util';
import { TWIST_BY_ID, TWISTS, type TwistKind } from './twists';

/*
 * POWER HOUR: engine rules
 *  - Round r starts at (r - 1) * interval of RUNNING time (pauses do not count). Everybody drinks at the start of
 *    every round (round 1 starts at once), so a 60 x 60 s hour has 60 sips; the match ends one interval after the
 *    last round started.
 *  - `tick(now)` advances the rounds (catching up if the host tab slept); views carry `{ limitMs, counter }` for the
 *    circular countdown: limitMs = time left in the round when `counter` last changed (round change, pause, resume).
 *  - Who may do what: PAUSE / RESUME / WATER: any live player (online: any phone; someone always needs a break).
 *    A player only toggles their OWN water mode (on the shared phone the UI acts as that seat).
 *    PICK (tap who a twist hits): any live player.  SKIP TWIST and END: the host = the lowest live seat.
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

/** A milestone label for a round, or null. */
export function milestone(round: number, total: number): string | null {
  if (round === total) return 'Last round!';
  if (round * 2 === total) return 'Halfway!';
  if (round === 100) return 'One hundred!';
  if (round === 60) return 'A full hour!';
  if (round === 50) return 'Fifty down!';
  if (round === 30) return 'Thirty rounds in!';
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
  /** Seats already tapped on a 'pick' twist. */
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
  /** Units everybody takes per round (1 sip scaled by pace). */
  unit: number;
  startedAt: number;
  pausedAt: number | null;
  pausedTotal: number;
  /** The round in progress (1..total). */
  round: number;
  /** Changes whenever the countdown must be re-synced (round, pause, resume). */
  counter: number;
  /** Ms left in the round when `counter` last changed. */
  limitMs: number;
  phase: Phase;
  endReason: EndReason | null;
  plan: PlannedTwist[];
  twist: ActiveTwist | null;
  drinks: number[];
  /** Rounds each player took part in (not on water). */
  sips: number[];
  water: boolean[];
  gone: boolean[];
}

export type PHAction =
  | { t: 'pause' }
  | { t: 'resume' }
  | { t: 'skip' }
  | { t: 'end' }
  | { t: 'water'; on: boolean }
  | { t: 'pick'; seat: Seat };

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
      return isInt(x.seat, 0, 15) ? { t: 'pick', seat: x.seat } : null;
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

/** Twist rounds: about every fifth round, jittered by seed (never round 1, never the last round). */
function planTwists(rng: ReturnType<typeof makeRng>, settings: PHSettings, total: number, n: number): PlannedTwist[] {
  if (!settings.twists) return [];
  const rules = settings.night;
  const rounds: number[] = [];
  for (let base = 5; base < total; base += 5) {
    const r = Math.max(2, Math.min(total - 1, base + rng.int(3) - 1));
    if (!rounds.includes(r)) rounds.push(r);
  }
  const used = new Set<string>();
  return rounds.map((round, i) => {
    const frac = rounds.length > 1 ? i / (rounds.length - 1) : 1;
    const target = Math.max(1, Math.min(rules.level, 1 + Math.round((rules.level - 1) * frac))) as Level;
    const lo = Math.max(1, target - 1) as Level;
    let pool = eligible(TWISTS, rules, { level: target, minLevel: lo, players: n }).filter((t) => !used.has(t.id));
    if (pool.length === 0) pool = eligible(TWISTS, rules, { players: n }).filter((t) => !used.has(t.id));
    if (pool.length === 0) pool = eligible(TWISTS, rules, { players: n });
    if (pool.length === 0) pool = eligible(TWISTS, { ...rules, nope: [] }, { players: n });
    const card = pool[rng.int(pool.length)]!;
    used.add(card.id);
    return { round, id: card.id };
  });
}

function revealTwist(s: PHState, round: number): PHState {
  const planned = s.plan.find((p) => p.round === round);
  if (!planned) return s.twist ? { ...s, twist: null } : s;
  const card = TWIST_BY_ID.get(planned.id);
  if (!card) return { ...s, twist: null };
  const rng = makeRng(s.rng);
  const live = liveSeats(s);
  const a = live.length > 0 ? live[rng.int(live.length)]! : 0;
  const others = live.filter((i) => i !== a);
  const b = others.length > 0 ? others[rng.int(others.length)]! : a;
  const drink = card.drink ? scaleDrink(card.drink, s.settings.night) : null;
  let drinks = s.drinks;
  if (card.kind === 'all' && drink) {
    const u = drinkUnits(drink);
    drinks = s.drinks.map((d, i) => (!s.gone[i] && !s.water[i] ? d + u : d));
  }
  return { ...s, rng: rng.state(), drinks, twist: { id: card.id, kind: card.kind, level: card.level, a, b, drink, picked: [] } };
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
  unit: number;
  phase: Phase;
  endReason: EndReason | null;
  twist: ActiveTwist | null;
  drinks: number[];
  sips: number[];
  water: boolean[];
  gone: boolean[];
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
    unit: s.unit,
    phase: s.phase,
    endReason: s.endReason,
    twist: s.twist ? { ...s.twist, picked: s.twist.picked.slice() } : null,
    drinks: s.drinks.slice(),
    sips: s.sips.slice(),
    water: s.water.slice(),
    gone: s.gone.slice(),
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
  if (!isInt(p.unit, 1, 20)) return null;
  if (p.phase !== 'run' && p.phase !== 'over') return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;
  if (!isIntArray(p.drinks, n, 0, 1_000_000) || !isIntArray(p.sips, n, 0, 1000)) return null;
  if (!isBoolArray(p.water, n) || !isBoolArray(p.gone, n)) return null;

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
      unit: p.unit,
      phase: p.phase,
      endReason: p.endReason as EndReason | null,
      twist,
      drinks: p.drinks,
      sips: p.sips,
      water: p.water,
      gone: p.gone,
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
  const unit = Math.max(1, drinkUnits(scaleDrink({ k: 'sip', n: 1 }, settings.night)));
  const intervalMs = settings.interval * 1000;
  return {
    n,
    rng: rng.state(),
    settings,
    total,
    intervalMs,
    unit,
    startedAt: now,
    pausedAt: null,
    pausedTotal: 0,
    round: 1,
    counter: 1,
    limitMs: intervalMs,
    phase: 'run',
    endReason: null,
    plan,
    twist: null,
    drinks: Array<number>(n).fill(unit),
    sips: Array<number>(n).fill(1),
    water: Array<boolean>(n).fill(false),
    gone: Array<boolean>(n).fill(false),
  };
}

/** Advance rounds from the clock. Never moves backwards. */
export function tick(s: PHState, now: number): PHState | null {
  if (s.phase !== 'run' || s.pausedAt !== null) return null;
  const elapsed = elapsedAt(s, now);
  if (elapsed >= s.total * s.intervalMs) {
    return { ...s, phase: 'over', endReason: 'done', twist: null, limitMs: 0, counter: s.counter + 1 };
  }
  const target = Math.min(s.total, Math.floor(elapsed / s.intervalMs) + 1);
  if (target <= s.round) return null;

  let next = s;
  for (let r = s.round + 1; r <= target; r++) {
    next = {
      ...next,
      round: r,
      drinks: next.drinks.map((d, i) => (!next.gone[i] && !next.water[i] ? d + next.unit : d)),
      sips: next.sips.map((c, i) => (!next.gone[i] && !next.water[i] ? c + 1 : c)),
    };
    next = revealTwist(next, r);
  }
  return { ...next, counter: s.counter + 1, limitMs: Math.max(1, target * s.intervalMs - elapsed) };
}

export function apply(s: PHState, seat: Seat, a: PHAction, now: number): PHState | null {
  if (!Number.isInteger(seat) || seat < 0 || seat >= s.n || s.gone[seat] || s.phase !== 'run') return null;

  switch (a.t) {
    case 'pause': {
      if (s.pausedAt !== null) return null;
      const left = Math.max(1, s.round * s.intervalMs - elapsedAt(s, now));
      return { ...s, pausedAt: now, limitMs: Math.min(left, s.intervalMs), counter: s.counter + 1 };
    }
    case 'resume': {
      if (s.pausedAt === null) return null;
      const pausedTotal = s.pausedTotal + Math.max(0, now - s.pausedAt);
      const t = { ...s, pausedAt: null, pausedTotal };
      const left = Math.max(1, s.round * s.intervalMs - elapsedAt(t, now));
      return { ...t, limitMs: Math.min(left, s.intervalMs), counter: s.counter + 1 };
    }
    case 'skip':
      if (seat !== hostSeat(s) || !s.twist) return null;
      return { ...s, twist: null };
    case 'end':
      if (seat !== hostSeat(s)) return null;
      return { ...s, phase: 'over', endReason: 'ended', twist: null, pausedAt: null };
    case 'water': {
      if (s.water[seat] === a.on) return null;
      const water = s.water.slice();
      water[seat] = a.on;
      return { ...s, water };
    }
    case 'pick': {
      const tw = s.twist;
      if (!tw || tw.kind !== 'pick' || !tw.drink) return null;
      if (a.seat >= s.n || s.gone[a.seat] || tw.picked.includes(a.seat)) return null;
      const drinks = s.drinks.slice();
      if (!s.water[a.seat]) drinks[a.seat] = (drinks[a.seat] ?? 0) + drinkUnits(tw.drink);
      return { ...s, drinks, twist: { ...tw, picked: [...tw.picked, a.seat] } };
    }
  }
}

export function leave(s: PHState, seat: Seat, now: number): PHState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  const next: PHState = { ...s, gone };
  if (s.phase === 'over') return next;
  if (liveSeats(next).length < 2) {
    return { ...next, phase: 'over', endReason: 'left', twist: null, pausedAt: s.pausedAt === null ? null : now };
  }
  return next;
}

export function survivors(p: PHPub): Seat[] {
  return p.sips.map((c, i) => (!p.gone[i] && c >= p.round ? i : -1)).filter((i) => i >= 0);
}

export function summary(p: PHPub): ViewSummary {
  const drinks = p.drinks.slice();
  const scores = p.sips.slice();
  if (p.phase === 'over') {
    return { toAct: [], passTo: null, status: 'Power hour over', scores, drinks, outcome: outcome(p) };
  }
  const live = p.gone.map((g, i) => (g ? -1 : i)).filter((i) => i >= 0);
  return {
    toAct: live,
    passTo: null,
    status: `Round ${p.round} / ${p.total}${p.paused ? ' · paused' : ''}`,
    scores,
    drinks,
    outcome: null,
  };
}

function outcome(p: PHPub): Outcome {
  const winners = survivors(p);
  const early = p.endReason === 'ended' ? `Called after round ${p.round}. ` : p.endReason === 'left' ? 'The table emptied out. ' : '';
  const text =
    winners.length === 0
      ? `${early}Nobody took every sip. Hydration heroes!`
      : `${early}${winners.length} ${winners.length === 1 ? 'player' : 'players'} took every sip (${p.round} rounds).`;
  return { winners: [], title: p.endReason === 'done' ? 'Power hour complete!' : "That's time!", text };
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
