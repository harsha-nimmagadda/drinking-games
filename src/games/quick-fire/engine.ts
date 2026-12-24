import { seatTokens } from '../outcome';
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
  bomb: 'Hot Potato',
  buzz: 'Buzz Count',
  clash: 'Word Clash',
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
export const CLASH_GRACE_MS = 700;
/** Nobody reacts to green faster than this: anything quicker is a guess, and counts as this. */
export const REFLEX_MIN_MS = 80;
/** Longest trip from a phone to the host that is believed: a claimed reaction can be at most this much older. */
export const REFLEX_LAG_MS = 1200;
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
export type EndReason = 'rounds' | 'left' | 'ended';

/** One finished round for the collection: who lost it, and the quickest reaction. */
export interface Box {
  mini: MiniId;
  lost: { seat: Seat; why: Why }[];
  best: Tap | null;
}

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
  /** Who had the turn just before (null: nobody to blame). */
  prev: Seat | null;
  /** Bumped with every new turn. Turn actions name it, so a late or double tap never hits the next player. */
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
  /** Losers of this round who take water instead. */
  water: Seat[];
  waters: number[];
  log: Box[];
  drinks: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export type QFAction =
  /** Strike the match. */
  | { t: 'go' }
  | { t: 'next' }
  /** A loser, for themselves. */
  | { t: 'water'; on: boolean }
  | { t: 'pass'; turn: number }
  | { t: 'said'; turn: number }
  /** Buzz: the speaker messed up, or (`prev`) the one before them did. */
  | { t: 'oops'; turn: number; prev: boolean }
  | { t: 'ok'; turn: number }
  | { t: 'fail'; turn: number; prev: boolean }
  /** Online reflex: the reaction this phone measured from its own green, or null if it was still showing "wait". */
  | { t: 'tap'; ms: number | null }
  | { t: 'loser'; seat: Seat }
  | { t: 'end' };

export function parseAction(x: unknown): QFAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'go':
    case 'next':
    case 'end':
      return { t: x.t };
    case 'water':
      return typeof x.on === 'boolean' ? { t: 'water', on: x.on } : null;
    case 'pass':
    case 'said':
    case 'ok':
      return isInt(x.turn, 0, 1_000_000) ? { t: x.t, turn: x.turn } : null;
    case 'oops':
    case 'fail':
      return isInt(x.turn, 0, 1_000_000) && typeof x.prev === 'boolean' ? { t: x.t, turn: x.turn, prev: x.prev } : null;
    case 'tap':
      return x.ms === null || isInt(x.ms, 0, 60_000) ? { t: 'tap', ms: x.ms } : null;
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
  /** Whose turn; in the intro who strikes the match; in Rhyme Chain who starts and calls the loser. */
  holder: Seat;
  prev: Seat | null;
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
  water: Seat[];
  waters: number[];
  log: Box[];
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
    prev: s.prev,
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
    water: s.water.slice(),
    waters: s.waters.slice(),
    log: s.log,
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

function parseLog(x: unknown, n: number): Box[] | null {
  if (!Array.isArray(x) || x.length > 20) return null;
  const out: Box[] = [];
  for (const b of x) {
    if (!isObj(b) || !MINI_IDS.includes(b.mini as MiniId) || !Array.isArray(b.lost) || b.lost.length > 16) return null;
    const lost: Box['lost'] = [];
    for (const l of b.lost) {
      if (!isObj(l) || !isInt(l.seat, 0, n - 1) || !WHYS.includes(l.why as Why)) return null;
      lost.push({ seat: l.seat, why: l.why as Why });
    }
    let best: Tap | null = null;
    if (b.best !== null) {
      if (!isObj(b.best) || !isInt(b.best.seat, 0, n - 1) || !isInt(b.best.ms, 0, 600_000)) return null;
      best = { seat: b.best.seat, ms: b.best.ms };
    }
    out.push({ mini: b.mini as MiniId, lost, best });
  }
  return out;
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
  if (!(p.prev === null || isInt(p.prev, 0, n - 1))) return null;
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
  const log = parseLog(p.log, n);
  if (!log) return null;
  if (!isIntArray(p.water, null, 0, n - 1) || p.water.length > n) return null;
  if (!isIntArray(p.waters, n, 0, 100_000)) return null;
  if (!isIntArray(p.drinks, n, 0, 100_000)) return null;
  if (!Array.isArray(p.gone) || p.gone.length !== n || !p.gone.every((v) => typeof v === 'boolean')) return null;
  if (!(p.endReason === null || p.endReason === 'rounds' || p.endReason === 'left' || p.endReason === 'ended')) return null;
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
      prev: p.prev,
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
      water: p.water,
      waters: p.waters,
      log,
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
  const quick = result.taps.reduce<Tap | null>((a, t) => (a && a.ms <= t.ms ? a : t), null);
  const box: Box = { mini: result.mini, lost: result.penalties.map((p) => ({ seat: p.seat, why: p.why })), best: quick };
  return { ...s, phase: 'result', result, water: [], log: [...s.log, box] };
}

const authorised = (s: QFState, seat: Seat): boolean => s.mode === 'pass' || seat === s.holder;

/** The turn goes to the next player round the table; `blame`: they may still say that this one was wrong. */
function nextTurn(s: QFState, now: number, blame = true): QFState {
  return { ...s, prev: blame ? s.holder : null, holder: nextLive(s, s.holder), counter: s.counter + 1, turnStart: now };
}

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
  const seats = liveSeats(s);
  const live = seats.length;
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
  const holder = seats[rng.int(live)] ?? 0;
  return {
    ...s,
    rng: rng.state(),
    round,
    phase: 'intro',
    mini,
    bag,
    holder,
    prev: null,
    counter: s.counter + 1,
    water: [],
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
  // By reaction, not by arrival: a slow connection costs nobody a drink.
  const taps = s.tapped.slice().sort((a, b) => a.ms - b.ms);
  const tappers = taps.filter((t) => !s.gone[t.seat]);
  const missing = reflexPending(s);
  if (missing.length > 0) {
    for (const i of missing) pens.push(penalty(s, i, REFLEX_LAST_SIPS, 'slow'));
  } else if (tappers.length >= 2) {
    // A dead heat for last is shared; a dead heat all round costs nobody anything.
    const worst = tappers[tappers.length - 1]!.ms;
    if (tappers[0]!.ms < worst) for (const t of tappers) if (t.ms === worst) pens.push(penalty(s, t.seat, REFLEX_LAST_SIPS, 'last'));
  }
  return endRound(s, { mini: 'reflex', penalties: pens, fuseMs: null, count: null, taps });
}

/** Finish an online reflex if everyone is accounted for (or time ran out). */
function reflexMaybeFinish(s: QFState, now: number): QFState {
  if (s.phase !== 'reflex' || s.mode === 'pass') return s;
  if (reflexPending(s).length === 0) return reflexFinish(s);
  if (s.stage === 'go' && now >= s.goAt + REFLEX_TIMEOUT_MS + REFLEX_LAG_MS) return reflexFinish(s);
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
    prev: null,
    water: [],
    waters: Array<number>(n).fill(0),
    log: [],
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
    case 'end':
      return { ...s, phase: 'over', endReason: 'ended' };

    case 'go': {
      if (s.phase !== 'intro' || !authorised(s, seat)) return null;
      const rng = makeRng(s.rng);
      const diff = s.settings.difficulty;
      let next: QFState = { ...s, prev: null, counter: s.counter + 1, passes: 0, turnStart: now };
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
          next = { ...next, phase: 'clash' };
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
      if (s.phase !== 'bomb' || a.turn !== s.counter || !authorised(s, seat)) return null;
      return { ...nextTurn(s, now), passes: s.passes + 1 };
    }

    case 'said': {
      if (s.phase !== 'buzz' || a.turn !== s.counter || !authorised(s, seat)) return null;
      return { ...nextTurn(s, now), count: s.count + 1 };
    }

    case 'oops': {
      if (s.phase !== 'buzz' || a.turn !== s.counter || !authorised(s, seat)) return null;
      const who = a.prev ? s.prev : s.holder;
      if (who === null || s.gone[who]) return null;
      const count = a.prev ? s.count - 1 : s.count;
      return endRound(s, { mini: 'buzz', penalties: [penalty(s, who, buzzSips(count), 'buzz')], fuseMs: null, count, taps: [] });
    }

    case 'ok': {
      if (s.phase !== 'clash' || a.turn !== s.counter || !authorised(s, seat)) return null;
      return { ...nextTurn(s, now), passes: s.passes + 1 };
    }

    case 'fail': {
      if (s.phase !== 'clash' || a.turn !== s.counter || !authorised(s, seat)) return null;
      const who = a.prev ? s.prev : s.holder;
      if (who === null || s.gone[who]) return null;
      return endRound(s, { mini: 'clash', penalties: [penalty(s, who, CLASH_SIPS, 'fail')], fuseMs: null, count: null, taps: [] });
    }

    case 'tap': {
      if (s.phase !== 'reflex' || s.mode === 'pass') return null;
      const cur = reflexSync(s, now);
      if (cur.tapped.some((t) => t.seat === seat) || cur.falseStarts.includes(seat)) return null;
      // Their phone was still showing "wait", or claims a green the host has not given yet.
      if (a.ms === null || cur.stage === 'wait') return reflexMaybeFinish({ ...cur, falseStarts: [...cur.falseStarts, seat] }, now);
      const since = Math.max(REFLEX_MIN_MS, Math.round(now - cur.goAt));
      const ms = Math.min(since, Math.max(a.ms, REFLEX_MIN_MS, since - REFLEX_LAG_MS));
      if (ms > REFLEX_TIMEOUT_MS) return null; // the clock will call them slow
      return reflexMaybeFinish({ ...cur, tapped: [...cur.tapped, { seat, ms }] }, now);
    }

    case 'loser': {
      if (a.seat < 0 || a.seat >= s.n || s.gone[a.seat]) return null;
      if (s.phase === 'rhyme') {
        // Online the starter calls it, and everybody may own up.
        if (!authorised(s, seat) && seat !== a.seat) return null;
        return endRound(s, { mini: 'rhyme', penalties: [penalty(s, a.seat, RHYME_SIPS, 'picked')], fuseMs: null, count: null, taps: [] });
      }
      if (s.phase === 'reflex' && s.mode === 'pass') {
        const cur = reflexSync(s, now);
        if (cur.stage !== 'go') return null;
        return endRound(cur, { mini: 'reflex', penalties: [penalty(cur, a.seat, REFLEX_LAST_SIPS, 'last')], fuseMs: null, count: null, taps: [] });
      }
      return null;
    }

    case 'water': {
      if (s.phase !== 'result' || !losersOf(s).includes(seat) || s.water.includes(seat) === a.on) return null;
      return { ...s, water: a.on ? [...s.water, seat] : s.water.filter((w) => w !== seat) };
    }

    case 'next': {
      if (s.phase !== 'result' || !s.result) return null;
      const losers = losersOf(s);
      if (s.mode === 'online' && losers.length > 0 && !losers.includes(seat)) return null;
      return nextRound(s, null);
    }
  }
}

/** Players who still have a drink to take in the result phase. */
export function losersOf(p: Pick<QFPub, 'phase' | 'result' | 'gone'>): Seat[] {
  return p.phase === 'result' && p.result ? p.result.penalties.map((x) => x.seat).filter((x) => !p.gone[x]) : [];
}

/** Count the drinks (not for `skipped`, not for water) and open the next box. */
function nextRound(s: QFState, skipped: Seat | null): QFState {
  const drinks = s.drinks.slice();
  const waters = s.waters.slice();
  for (const p of s.result?.penalties ?? []) {
    if (s.gone[p.seat] || p.seat === skipped) continue;
    if (s.water.includes(p.seat)) waters[p.seat]!++;
    else drinks[p.seat]! += drinkUnits(p.drink);
  }
  const done = { ...s, drinks, waters, water: [] };
  return s.round >= s.settings.rounds ? { ...done, phase: 'over', endReason: 'rounds' } : startRound(done, s.round + 1);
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
  const next: QFState = { ...s, gone, prev: s.prev === seat ? null : s.prev, water: s.water.filter((w) => w !== seat) };
  if (s.phase === 'over') return next;
  if (liveSeats(next).length < 2) return { ...next, phase: 'over', endReason: 'left' };

  if (s.phase === 'reflex') return reflexMaybeFinish(next, now);
  return seat === s.holder && s.phase !== 'result' ? nextTurn(next, now, false) : next;
}

/** The host skips an idle player: the turn moves on, nobody drinks for it. */
export function skip(s: QFState, seat: Seat, now: number): QFState | null {
  if (s.phase === 'result') return losersOf(s).includes(seat) ? nextRound(s, seat) : null;
  if (seat !== s.holder || s.phase === 'over' || s.phase === 'reflex') return null;
  return nextTurn(s, now, false);
}

export function summary(p: QFPub): ViewSummary {
  const drinks = p.drinks.slice();
  const counts = { waters: p.waters.slice() };
  if (p.phase === 'over') return { toAct: [], passTo: null, status: 'The tin is empty', drinks, counts, outcome: outcome(p) };
  const live = p.gone.map((g, i) => (g ? -1 : i)).filter((i) => i >= 0);
  const losers = losersOf(p);
  const toAct = p.phase === 'result' ? (losers.length ? losers : live) : p.phase === 'reflex' ? live : [p.holder];
  // The banner announces who strikes the match. After that turns go round too fast for it.
  const quiet = p.phase !== 'intro';
  return { toAct, passTo: null, status: `Box ${p.round} of ${p.rounds}`, drinks, counts, quiet, outcome: null };
}

/** Boxes each player got through without losing. */
export function keptOf(p: Pick<QFPub, 'n' | 'log'>): number[] {
  return Array.from({ length: p.n }, (_, i) => p.log.filter((b) => !b.lost.some((l) => l.seat === i)).length);
}

function outcome(p: QFPub): Outcome {
  const total = p.log.length;
  const kept = keptOf(p);
  const live = kept.map((_, i) => i).filter((i) => !p.gone[i]);
  const top = Math.max(0, ...live.map((i) => kept[i]!));
  const seats = live.filter((i) => kept[i] === top);
  const text =
    total === 0 ? 'Not a single match was struck.' : top === 0 ? 'Every box got burnt.' : seats.length > 3 ? `${seats.length} players kept ${top} of ${total} boxes unburnt.` : `${seatTokens(seats)} kept ${top} of ${total} ${total === 1 ? 'box' : 'boxes'} unburnt.`;
  return { winners: [], title: 'The tin is empty', text };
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
