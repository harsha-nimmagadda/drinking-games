import { thirstiest } from '../outcome';
import { eligible, pickPrompt, type Prompt } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, parseRules, type Level, type NightRules } from '../../drink/night';
import { makeRng, shuffle } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
import { isInt, isIntArray, isObj, isStr, pick } from '../util';
import { CATEGORIES, CATEGORY_BY_ID } from './categories';
import { CHALLENGES, ITEM_BY_ID, RHYME_WORDS } from './rhymes';

const ANY_ITEM: ReadonlyMap<string, Prompt> = new Map([...CATEGORY_BY_ID, ...ITEM_BY_ID]);

// ---- settings ---------------------------------------------------------------------------------

export type MiniId = 'bomb' | 'buzz' | 'clash' | 'reflex' | 'rhyme';
export const MINI_IDS: readonly MiniId[] = ['bomb', 'buzz', 'clash', 'reflex', 'rhyme'];
export const MINI_NAMES: Record<MiniId, string> = {
  bomb: 'Hot Potato Bomb',
  buzz: 'Buzz Count',
  clash: 'Category Clash',
  reflex: 'Reflex',
  rhyme: 'Rhyme Chain',
};
export type RoundsOpt = 5 | 10 | 20;
export type Difficulty = 'normal' | 'hard';

export interface QFSettings {
  night: NightRules;
  /** Which mini-games are in the mix (never empty). */
  minis: MiniId[];
  rounds: RoundsOpt;
  difficulty: Difficulty;
}

export const DEFAULT_SETTINGS: QFSettings = {
  night: DEFAULT_RULES,
  minis: [...MINI_IDS],
  rounds: 10,
  difficulty: 'normal',
};

export function parseSettings(x: unknown): QFSettings {
  const o = isObj(x) ? x : {};
  let minis: MiniId[] = [];
  if (Array.isArray(o.minis)) {
    minis = MINI_IDS.filter((m) => (o.minis as unknown[]).includes(m));
  }
  if (minis.length === 0) minis = [...MINI_IDS];
  return {
    night: parseRules(o.night),
    minis,
    rounds: pick(o.rounds, [5, 10, 20] as const, DEFAULT_SETTINGS.rounds),
    difficulty: pick(o.difficulty, ['normal', 'hard'] as const, DEFAULT_SETTINGS.difficulty),
  };
}

// ---- tuning -----------------------------------------------------------------------------------

/** Hidden fuse length range per difficulty, ms. */
export const FUSE_MS: Record<Difficulty, [number, number]> = { normal: [20_000, 45_000], hard: [10_000, 25_000] };
/** Hidden "Wait..." length before a Reflex goes green, ms. */
export const REFLEX_WAIT_MS: Record<Difficulty, [number, number]> = { normal: [2000, 6000], hard: [1500, 7500] };
/** After green, players who have not tapped within this time are "slow". */
export const REFLEX_TIMEOUT_MS = 3000;
export const CLASH_LIMIT_MS = 5000;
/** Network slack added to the Category Clash turn timer before the host declares a timeout. */
export const CLASH_GRACE_MS = 400;
export const BOMB_SIPS = 3;
export const CLASH_SIPS = 2;
export const REFLEX_LAST_SIPS = 2;
export const REFLEX_FALSE_SIPS = 3;
export const RHYME_SIPS = 2;

/** Buzz rule: multiples of n, or numbers containing the digit n. */
export function isBuzz(count: number, n: number): boolean {
  return count % n === 0 || String(count).includes(String(n));
}
/** Sips for messing up Buzz Count at `count`: count / 5, min 1, max 5. */
export function buzzSips(count: number): number {
  return Math.max(1, Math.min(5, Math.floor(count / 5)));
}

// ---- state & actions --------------------------------------------------------------------------

export type Phase = 'intro' | 'bomb' | 'buzz' | 'clash' | 'reflex' | 'rhyme' | 'result' | 'over';
export type Why = 'boom' | 'buzz' | 'fail' | 'time' | 'last' | 'slow' | 'false' | 'picked';
export type Stage = 'wait' | 'go';
export type EndReason = 'rounds' | 'left';

export interface Penalty {
  seat: Seat;
  drink: Drink;
  why: Why;
}

export interface Tap {
  seat: Seat;
  /** Reaction time after green, ms. */
  ms: number;
}

export interface QFResult {
  mini: MiniId;
  penalties: Penalty[];
  /** Bomb only: the fuse that was hidden until now. */
  fuseMs: number | null;
  /** Buzz only: the number that was missed. */
  count: number | null;
  /** Online reflex only: the taps in order. */
  taps: Tap[];
}

export interface QFState {
  n: number;
  rng: number;
  settings: QFSettings;
  mode: PlayMode;
  round: number;
  phase: Phase;
  mini: MiniId;
  level: Level;
  itemId: string | null;
  usedIds: string[];
  bag: MiniId[];
  /** Whose turn: bomb holder / buzz speaker / clash speaker. */
  holder: Seat;
  /** Bumped whenever a timed turn (re)starts, so UIs restart their timer. */
  counter: number;
  // bomb (HIDDEN: never in the public view until it has exploded)
  explodesAt: number;
  fuseMs: number;
  passes: number;
  // buzz
  buzzN: number;
  count: number;
  // clash
  turnStart: number;
  // reflex
  stage: Stage;
  goAt: number;
  tapped: Tap[];
  falseStarts: Seat[];
  result: QFResult | null;
  drinks: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export type QFAction =
  | { t: 'go' }
  | { t: 'next'; water?: Seat[] }
  | { t: 'pass' }
  | { t: 'said' }
  | { t: 'oops' }
  | { t: 'ok' }
  | { t: 'fail' }
  | { t: 'tap' }
  | { t: 'loser'; seat: Seat };

export function parseAction(x: unknown): QFAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'go':
    case 'pass':
    case 'said':
    case 'oops':
    case 'ok':
    case 'fail':
    case 'tap':
      return { t: x.t };
    case 'next': {
      if (x.water === undefined) return { t: 'next', water: [] };
      if (!isIntArray(x.water, null, 0, 15) || x.water.length > 16) return null;
      return { t: 'next', water: [...new Set(x.water)] };
    }
    case 'loser':
      return isInt(x.seat, 0, 15) ? { t: 'loser', seat: x.seat } : null;
    default:
      return null;
  }
}

// ---- views ------------------------------------------------------------------------------------

export interface QFPub {
  n: number;
  round: number;
  rounds: RoundsOpt;
  phase: Phase;
  mini: MiniId;
  level: Level;
  maxLevel: Level;
  itemId: string | null;
  holder: Seat;
  counter: number;
  /** Clash only: the per-turn limit (null otherwise). */
  limitMs: number | null;
  buzzN: number;
  count: number;
  passes: number;
  /** One phone on the table (pass & play). */
  pass: boolean;
  stage: Stage | null;
  /** Online reflex after green: who has tapped, in order. */
  tapped: Seat[];
  falseStarts: Seat[];
  result: QFResult | null;
  drinks: number[];
  gone: boolean[];
  endReason: EndReason | null;
}
export type QFPriv = null;
export type QFView = PartyView<QFPub, QFPriv>;

/** NOTE: explodesAt / fuseMs / goAt are deliberately left out: they stay hidden until the round ends. */
export function publicView(s: QFState): QFPub {
  return {
    n: s.n,
    round: s.round,
    rounds: s.settings.rounds,
    phase: s.phase,
    mini: s.mini,
    level: s.level,
    maxLevel: s.settings.night.level,
    itemId: s.itemId,
    holder: s.holder,
    counter: s.counter,
    limitMs: s.phase === 'clash' ? CLASH_LIMIT_MS : null,
    buzzN: s.buzzN,
    count: s.count,
    passes: s.passes,
    pass: s.mode === 'pass',
    stage: s.phase === 'reflex' ? s.stage : null,
    tapped: s.phase === 'reflex' && s.stage === 'go' ? s.tapped.map((t) => t.seat) : [],
    falseStarts: s.phase === 'reflex' ? s.falseStarts.slice() : [],
    result: s.result,
    drinks: s.drinks.slice(),
    gone: s.gone.slice(),
    endReason: s.endReason,
  };
}

export function privateView(): QFPriv {
  return null;
}

const PHASES: readonly Phase[] = ['intro', 'bomb', 'buzz', 'clash', 'reflex', 'rhyme', 'result', 'over'];
const WHYS: readonly Why[] = ['boom', 'buzz', 'fail', 'time', 'last', 'slow', 'false', 'picked'];

function parseResult(x: unknown, n: number): QFResult | null | undefined {
  if (x === null) return null;
  if (!isObj(x)) return undefined;
  if (!MINI_IDS.includes(x.mini as MiniId)) return undefined;
  if (!Array.isArray(x.penalties) || x.penalties.length > 32) return undefined;
  const penalties: Penalty[] = [];
  for (const p of x.penalties) {
    if (!isObj(p) || !isInt(p.seat, 0, n - 1) || !WHYS.includes(p.why as Why)) return undefined;
    const drink = parseDrink(p.drink);
    if (!drink) return undefined;
    penalties.push({ seat: p.seat, drink, why: p.why as Why });
  }
  if (!(x.fuseMs === null || isInt(x.fuseMs, 0, 600_000))) return undefined;
  if (!(x.count === null || isInt(x.count, 0, 1_000_000))) return undefined;
  if (!Array.isArray(x.taps) || x.taps.length > 16) return undefined;
  const taps: Tap[] = [];
  for (const t of x.taps) {
    if (!isObj(t) || !isInt(t.seat, 0, n - 1) || !isInt(t.ms, 0, 600_000)) return undefined;
    taps.push({ seat: t.seat, ms: t.ms });
  }
  return { mini: x.mini as MiniId, penalties, fuseMs: x.fuseMs as number | null, count: x.count as number | null, taps };
}

export function parseView(x: unknown): QFView | null {
  if (!isObj(x) || !isObj(x.pub)) return null;
  if (x.priv !== null && x.priv !== undefined) return null;
  const p = x.pub;
  if (!isInt(p.n, 2, 16)) return null;
  const n = p.n;
  if (!isInt(p.round, 1, 100_000)) return null;
  if (p.rounds !== 5 && p.rounds !== 10 && p.rounds !== 20) return null;
  if (!PHASES.includes(p.phase as Phase)) return null;
  if (!MINI_IDS.includes(p.mini as MiniId)) return null;
  if (!isInt(p.maxLevel, 1, 4) || !isInt(p.level, 1, p.maxLevel)) return null;
  if (!(p.itemId === null || (isStr(p.itemId, 32) && ANY_ITEM.has(p.itemId)))) return null;
  if (!isInt(p.holder, 0, n - 1)) return null;
  if (!isInt(p.counter, 0, 1_000_000)) return null;
  if (!(p.limitMs === null || isInt(p.limitMs, 1, 600_000))) return null;
  if (!isInt(p.buzzN, 0, 9)) return null;
  if (!isInt(p.count, 0, 1_000_000)) return null;
  if (!isInt(p.passes, 0, 1_000_000)) return null;
  if (typeof p.pass !== 'boolean') return null;
  if (!(p.stage === null || p.stage === 'wait' || p.stage === 'go')) return null;
  if (!isIntArray(p.tapped, null, 0, n - 1) || p.tapped.length > n) return null;
  if (!isIntArray(p.falseStarts, null, 0, n - 1) || p.falseStarts.length > n) return null;
  const result = parseResult(p.result, n);
  if (result === undefined) return null;
  if (!isIntArray(p.drinks, n, 0, 100_000)) return null;
  if (!Array.isArray(p.gone) || p.gone.length !== n || !p.gone.every((v) => typeof v === 'boolean')) return null;
  if (!(p.endReason === null || p.endReason === 'rounds' || p.endReason === 'left')) return null;
  return {
    pub: {
      n,
      round: p.round,
      rounds: p.rounds,
      phase: p.phase as Phase,
      mini: p.mini as MiniId,
      level: p.level as Level,
      maxLevel: p.maxLevel as Level,
      itemId: p.itemId as string | null,
      holder: p.holder,
      counter: p.counter,
      limitMs: p.limitMs as number | null,
      buzzN: p.buzzN,
      count: p.count,
      passes: p.passes,
      pass: p.pass,
      stage: p.stage as Stage | null,
      tapped: p.tapped,
      falseStarts: p.falseStarts,
      result,
      drinks: p.drinks,
      gone: p.gone as boolean[],
      endReason: p.endReason as EndReason | null,
    },
    priv: null,
  };
}

/** Text of a category / rhyme word / challenge by id. */
export function itemText(id: string | null): string {
  return id ? (ANY_ITEM.get(id)?.text ?? '') : '';
}

// ---- helpers ----------------------------------------------------------------------------------

const liveSeats = (s: QFState): Seat[] => Array.from({ length: s.n }, (_, i) => i).filter((i) => !s.gone[i]);

function nextLive(s: QFState, from: Seat): Seat {
  for (let k = 1; k <= s.n; k++) {
    const i = (from + k) % s.n;
    if (!s.gone[i]) return i;
  }
  return from;
}

/** Ramp: round 1 starts at Chill, the last round reaches the night's max level. */
export function scheduledLevel(round: number, rounds: number, maxLevel: Level): Level {
  if (rounds <= 1) return maxLevel;
  const frac = Math.max(0, Math.min(1, (round - 1) / (rounds - 1)));
  return Math.max(1, Math.min(maxLevel, Math.round(1 + (maxLevel - 1) * frac))) as Level;
}

function drawItem(
  deck: readonly Prompt[],
  rules: NightRules,
  players: number,
  target: Level,
  used: readonly string[],
  rng: ReturnType<typeof makeRng>,
): Prompt | undefined {
  const order: Level[] = [target];
  for (let l = target - 1; l >= 1; l--) order.push(l as Level);
  for (let l = target + 1; l <= rules.level; l++) order.push(l as Level);
  for (const lvl of order) {
    const pool = eligible(deck, rules, { level: lvl, minLevel: lvl, players });
    const picked = pickPrompt(rng, pool, used);
    if (picked) return picked;
  }
  return undefined;
}

const sipDrink = (s: QFState, sips: number): Drink => scaleDrink({ k: 'sip', n: sips }, s.settings.night);
const penalty = (s: QFState, seat: Seat, sips: number, why: Why): Penalty => ({ seat, drink: sipDrink(s, sips), why });

function endRound(s: QFState, result: QFResult): QFState {
  return { ...s, phase: 'result', result };
}

const authorised = (s: QFState, seat: Seat): boolean => s.mode === 'pass' || seat === s.holder;

function startRound(s: QFState, round: number): QFState {
  const rng = makeRng(s.rng);
  let bag = s.bag.slice();
  if (bag.length === 0) {
    bag = shuffle(s.settings.minis, rng);
    // Avoid the same mini twice in a row when there is a choice.
    if (bag.length > 1 && bag[0] === s.mini && round > 1) bag.push(bag.shift()!);
  }
  const mini = bag.shift()!;
  const maxLevel = s.settings.night.level;
  const target = scheduledLevel(round, s.settings.rounds, maxLevel);
  const live = liveSeats(s).length;
  let deck: readonly Prompt[] | null = null;
  if (mini === 'bomb' || mini === 'clash') deck = CATEGORIES;
  else if (mini === 'rhyme') deck = RHYME_WORDS;
  else if (mini === 'reflex' && s.mode === 'pass') deck = CHALLENGES;

  let item: Prompt | undefined;
  let used = s.usedIds;
  if (deck) {
    item = drawItem(deck, s.settings.night, live, target, used, rng);
    if (!item) {
      // Deck exhausted for this filter set: forget what we used from it.
      const deckIds = new Set(deck.map((p) => p.id));
      used = used.filter((id) => !deckIds.has(id));
      item = drawItem(deck, s.settings.night, live, target, used, rng);
    }
  }
  const buzzN = mini === 'buzz' ? (s.settings.difficulty === 'hard' ? 3 + rng.int(7) : 7) : 0;
  return {
    ...s,
    rng: rng.state(),
    round,
    phase: 'intro',
    mini,
    bag,
    level: item ? item.level : target,
    itemId: item ? item.id : null,
    usedIds: item ? [...used, item.id] : used,
    buzzN,
    count: 0,
    passes: 0,
    stage: 'wait',
    tapped: [],
    falseStarts: [],
    result: null,
  };
}

function explode(s: QFState): QFState {
  return endRound(s, { mini: 'bomb', penalties: [penalty(s, s.holder, BOMB_SIPS, 'boom')], fuseMs: s.fuseMs, count: null, taps: [] });
}

// ---- reflex helpers ---------------------------------------------------------------------------

function reflexSync(s: QFState, now: number): QFState {
  if (s.phase === 'reflex' && s.stage === 'wait' && now >= s.goAt) return { ...s, stage: 'go', counter: s.counter + 1 };
  return s;
}

function reflexPending(s: QFState): Seat[] {
  const done = new Set<Seat>([...s.tapped.map((t) => t.seat), ...s.falseStarts]);
  return liveSeats(s).filter((i) => !done.has(i));
}

function reflexFinish(s: QFState): QFState {
  const pens: Penalty[] = s.falseStarts.filter((i) => !s.gone[i]).map((i) => penalty(s, i, REFLEX_FALSE_SIPS, 'false'));
  const tappers = s.tapped.filter((t) => !s.gone[t.seat]);
  const missing = reflexPending(s);
  if (missing.length > 0) {
    for (const i of missing) pens.push(penalty(s, i, REFLEX_LAST_SIPS, 'slow'));
  } else if (tappers.length >= 2) {
    pens.push(penalty(s, tappers[tappers.length - 1]!.seat, REFLEX_LAST_SIPS, 'last'));
  }
  return endRound(s, { mini: 'reflex', penalties: pens, fuseMs: null, count: null, taps: s.tapped.slice() });
}

/** Finish an online reflex if everyone is accounted for (or time ran out). */
function reflexMaybeFinish(s: QFState, now: number): QFState {
  if (s.phase !== 'reflex' || s.mode === 'pass') return s;
  if (reflexPending(s).length === 0) return reflexFinish(s);
  if (s.stage === 'go' && now >= s.goAt + REFLEX_TIMEOUT_MS) return reflexFinish(s);
  return s;
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: QFSettings, seed: number, now: number, mode: PlayMode = 'online'): QFState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const base: QFState = {
    n,
    rng: rng.state(),
    settings,
    mode,
    round: 1,
    phase: 'intro',
    mini: settings.minis[0]!,
    level: 1,
    itemId: null,
    usedIds: [],
    bag: [],
    holder: 0,
    counter: 0,
    explodesAt: 0,
    fuseMs: 0,
    passes: 0,
    buzzN: 0,
    count: 0,
    turnStart: now,
    stage: 'wait',
    goAt: 0,
    tapped: [],
    falseStarts: [],
    result: null,
    drinks: Array<number>(n).fill(0),
    gone: Array<boolean>(n).fill(false),
    endReason: null,
  };
  // `mini` is only used to avoid repeats; startRound() picks the real one (round 1 ignores it).
  return startRound(base, 1);
}

export function apply(s: QFState, seat: Seat, a: QFAction, now: number): QFState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;

  switch (a.t) {
    case 'go': {
      if (s.phase !== 'intro') return null;
      const rng = makeRng(s.rng);
      const live = liveSeats(s);
      const first = live[rng.int(live.length)]!;
      const diff = s.settings.difficulty;
      let next: QFState = { ...s, holder: first, counter: s.counter + 1, passes: 0 };
      switch (s.mini) {
        case 'bomb': {
          const [lo, hi] = FUSE_MS[diff];
          const fuseMs = lo + rng.int(hi - lo + 1);
          next = { ...next, phase: 'bomb', fuseMs, explodesAt: now + fuseMs };
          break;
        }
        case 'buzz':
          next = { ...next, phase: 'buzz', count: 1 };
          break;
        case 'clash':
          next = { ...next, phase: 'clash', turnStart: now };
          break;
        case 'reflex': {
          const [lo, hi] = REFLEX_WAIT_MS[diff];
          next = { ...next, phase: 'reflex', stage: 'wait', goAt: now + lo + rng.int(hi - lo + 1), tapped: [], falseStarts: [] };
          break;
        }
        case 'rhyme':
          next = { ...next, phase: 'rhyme' };
          break;
      }
      return { ...next, rng: rng.state() };
    }

    case 'pass': {
      if (s.phase !== 'bomb' || !authorised(s, seat)) return null;
      return { ...s, holder: nextLive(s, s.holder), passes: s.passes + 1 };
    }

    case 'said': {
      if (s.phase !== 'buzz' || !authorised(s, seat)) return null;
      return { ...s, holder: nextLive(s, s.holder), count: s.count + 1 };
    }

    case 'oops': {
      if (s.phase !== 'buzz') return null;
      return endRound(s, {
        mini: 'buzz',
        penalties: [penalty(s, s.holder, buzzSips(s.count), 'buzz')],
        fuseMs: null,
        count: s.count,
        taps: [],
      });
    }

    case 'ok': {
      if (s.phase !== 'clash' || !authorised(s, seat)) return null;
      return { ...s, holder: nextLive(s, s.holder), turnStart: now, counter: s.counter + 1, passes: s.passes + 1 };
    }

    case 'fail': {
      if (s.phase !== 'clash') return null;
      return endRound(s, { mini: 'clash', penalties: [penalty(s, s.holder, CLASH_SIPS, 'fail')], fuseMs: null, count: null, taps: [] });
    }

    case 'tap': {
      if (s.phase !== 'reflex' || s.mode === 'pass') return null;
      const cur = reflexSync(s, now);
      if (cur.tapped.some((t) => t.seat === seat) || cur.falseStarts.includes(seat)) return null;
      let next: QFState;
      if (cur.stage === 'wait') {
        next = { ...cur, falseStarts: [...cur.falseStarts, seat] };
      } else {
        next = { ...cur, tapped: [...cur.tapped, { seat, ms: Math.max(0, Math.round(now - cur.goAt)) }] };
      }
      return reflexMaybeFinish(next, now);
    }

    case 'loser': {
      if (a.seat < 0 || a.seat >= s.n || s.gone[a.seat]) return null;
      if (s.phase === 'rhyme') {
        return endRound(s, { mini: 'rhyme', penalties: [penalty(s, a.seat, RHYME_SIPS, 'picked')], fuseMs: null, count: null, taps: [] });
      }
      if (s.phase === 'reflex' && s.mode === 'pass') {
        const cur = reflexSync(s, now);
        if (cur.stage !== 'go') return null;
        return endRound(cur, { mini: 'reflex', penalties: [penalty(cur, a.seat, REFLEX_LAST_SIPS, 'last')], fuseMs: null, count: null, taps: [] });
      }
      return null;
    }

    case 'next': {
      if (s.phase !== 'result' || !s.result) return null;
      const water = new Set(a.water ?? []);
      const drinks = s.drinks.slice();
      for (const p of s.result.penalties) {
        if (s.gone[p.seat] || water.has(p.seat)) continue;
        drinks[p.seat] = (drinks[p.seat] ?? 0) + drinkUnits(p.drink);
      }
      const withDrinks = { ...s, drinks };
      if (s.round >= s.settings.rounds) {
        return { ...withDrinks, phase: 'over', endReason: 'rounds' };
      }
      return startRound(withDrinks, s.round + 1);
    }
  }
}

export function tick(s: QFState, now: number): QFState | null {
  switch (s.phase) {
    case 'bomb':
      return now >= s.explodesAt ? explode(s) : null;
    case 'clash':
      if (now >= s.turnStart + CLASH_LIMIT_MS + CLASH_GRACE_MS) {
        return endRound(s, { mini: 'clash', penalties: [penalty(s, s.holder, CLASH_SIPS, 'time')], fuseMs: null, count: null, taps: [] });
      }
      return null;
    case 'reflex': {
      const synced = reflexSync(s, now);
      const done = reflexMaybeFinish(synced, now);
      return done === s ? null : done;
    }
    default:
      return null;
  }
}

export function leave(s: QFState, seat: Seat, now: number): QFState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  const next: QFState = { ...s, gone };
  if (s.phase === 'over') return next;
  if (liveSeats(next).length < 2) return { ...next, phase: 'over', endReason: 'left' };

  if (seat === s.holder) {
    if (s.phase === 'bomb' || s.phase === 'buzz') return { ...next, holder: nextLive(next, seat) };
    if (s.phase === 'clash') return { ...next, holder: nextLive(next, seat), turnStart: now, counter: s.counter + 1 };
  }
  if (s.phase === 'reflex') return reflexMaybeFinish(next, now);
  return next;
}

/** The host skips an idle holder: the turn moves on, nobody drinks for it. */
export function skip(s: QFState, seat: Seat, now: number): QFState | null {
  if (seat !== s.holder) return null;
  if (s.phase === 'bomb' || s.phase === 'buzz') return { ...s, holder: nextLive(s, seat) };
  if (s.phase === 'clash') return { ...s, holder: nextLive(s, seat), turnStart: now, counter: s.counter + 1 };
  return null;
}

export function summary(p: QFPub): ViewSummary {
  const scores = p.drinks.slice();
  const drinks = p.drinks.slice();
  if (p.phase === 'over') return { toAct: [], passTo: null, status: 'Game over', scores, drinks, outcome: outcome(p) };
  const live = p.gone.map((g, i) => (g ? -1 : i)).filter((i) => i >= 0);
  const toAct = p.phase === 'bomb' || p.phase === 'buzz' || p.phase === 'clash' ? [p.holder] : live;
  const status = `Round ${p.round} of ${p.rounds} · ${MINI_NAMES[p.mini]}`;
  return { toAct, passTo: null, status, scores, drinks, outcome: null };
}

function outcome(p: QFPub): Outcome {
  return thirstiest(p.drinks);
}


export const engine: GameEngine<QFState, QFAction, QFPub, QFPriv, QFSettings> = {
  init,
  parseAction,
  apply,
  tick,
  publicView,
  privateView,
  parseView,
  summary,
  leave,
  skip,
};
