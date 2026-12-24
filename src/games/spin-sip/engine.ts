import { eligible } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, parseRules, type Level, type NightRules } from '../../drink/night';
import { makeRng, shuffle } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Rng, Seat, ViewSummary } from '../types';
import { bool, isInt, isIntArray, isObj, isStr, pick } from '../util';
import { BOTTLE_BY_ID, BOTTLE_PROMPTS, type BottlePrompt } from './bottle';
import { WEDGE_BY_ID, WEDGES, type WedgePrompt } from './wedges';

// ---- settings ---------------------------------------------------------------------------------

export type SpinMode = 'wheel' | 'bottle' | 'roulette';
export type RoundsOpt = 5 | 10 | 'endless';

export interface SpinSettings {
  night: NightRules;
  mode: SpinMode;
  rounds: RoundsOpt;
  ramp: boolean;
}

export const DEFAULT_SETTINGS: SpinSettings = {
  night: DEFAULT_RULES,
  mode: 'wheel',
  rounds: 10,
  ramp: true,
};

export function parseSettings(x: unknown): SpinSettings {
  const o = isObj(x) ? x : {};
  return {
    night: parseRules(o.night),
    mode: pick(o.mode, ['wheel', 'bottle', 'roulette'] as const, DEFAULT_SETTINGS.mode),
    rounds: pick(o.rounds, [5, 10, 'endless'] as const, DEFAULT_SETTINGS.rounds),
    ramp: bool(o.ramp, DEFAULT_SETTINGS.ramp),
  };
}

/** Target level for `round` given `rounds`, `maxLevel`, and `ramp`. */
export function scheduledLevel(round: number, rounds: RoundsOpt, maxLevel: Level, ramp: boolean): Level {
  if (!ramp) return maxLevel;
  const span = rounds === 'endless' ? 10 : rounds;
  if (span <= 1) return maxLevel;
  const frac = Math.max(0, Math.min(1, (round - 1) / (span - 1)));
  return Math.max(1, Math.min(maxLevel, Math.round(1 + (maxLevel - 1) * frac))) as Level;
}

// ---- state & actions --------------------------------------------------------------------------

export type Phase = 'ready' | 'spinning' | 'resolve' | 'over';
export type GlassState = 'closed' | 'safe' | 'loaded';
export type EndReason = 'rounds' | 'ended' | 'empty' | 'left';
/** How a turn ended. 'dodged': a safe or a "double" wedge. */
export type Did = 'drank' | 'done' | 'dodged' | 'skipped' | 'left';

export interface Hit {
  seat: Seat;
  /** What they took (water when they swapped). */
  drink: Drink;
}

/** The turn that just finished, so the next screen can still say what happened. */
export interface LastTurn {
  /** Whose turn it was; for 'left' whoever walked away. */
  seat: Seat;
  did: Did;
  cardId: string | null;
  glass: number | null;
  loaded: boolean;
  hits: Hit[];
}

/** Per-seat counters. `lucky` is the current run of spins dodged (or safe glasses), `best` the longest one. */
export const STAT_KEYS = ['shots', 'finishes', 'waters', 'hits', 'lucky', 'best', 'done', 'refused', 'given', 'bells'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Record<StatKey, number[]>;

export interface SpinState {
  n: number;
  rng: number;
  pass: boolean;
  settings: SpinSettings;
  round: number;
  turnCount: number;
  actor: Seat;
  actedInRound: boolean[];
  phase: Phase;
  level: Level;
  levelOffset: number;
  spinSeq: number;
  /** Degrees off the middle of the wedge, so the wheel never stops dead centre. */
  spinJitter: number;
  /** Swipe strength 0..1 with its direction as the sign: how the spin looks on every phone, never where it stops. */
  flick: number;
  spinUntil: number;
  doubleNext: boolean;
  /** This turn's drink was doubled. */
  doubled: boolean;
  wheel: string[] | null;
  landedIndex: number | null;
  target: Seat | null;
  pickedTarget: Seat | null;
  cardId: string | null;
  cardDrink: Drink | null;
  /** Drinkers of this turn who take water instead. */
  water: Seat[];
  /** Cards that came up, each once, the most recent last. */
  usedIds: string[];
  glasses: GlassState[] | null;
  takenBy: (Seat | null)[];
  /** The glass being lifted right now: its result is public only once it is empty. */
  picked: number | null;
  loadedIndex: number;
  loadedGlass: number | null;
  last: LastTurn | null;
  drinks: number[];
  stats: Stats;
  gone: boolean[];
  endReason: EndReason | null;
}

export type SpinAction =
  | { t: 'spin'; flick?: number }
  /** One phone only: the spin has come to rest on screen. */
  | { t: 'settled' }
  | { t: 'pickGlass'; index: number; water?: boolean }
  | { t: 'pickTarget'; target: Seat }
  /** Swap your own drink of this turn for water (or back). */
  | { t: 'water'; on: boolean }
  | { t: 'confirm' }
  | { t: 'done' }
  | { t: 'refuse' }
  | { t: 'level'; delta: 1 | -1 }
  | { t: 'end' };

/** How long a spin lasts for a swipe strength. The UI animates exactly this long. */
export const spinMs = (flick: number): number => Math.round(2600 + 2000 * Math.min(1, Math.abs(flick)));
/** The card may come up a moment after everything has stopped. */
const SETTLE_MS = 150;
/** Lifting a mystery glass, before anybody knows. */
export const LIFT_MS = 900;

export function parseAction(x: unknown): SpinAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'settled':
    case 'confirm':
    case 'done':
    case 'refuse':
    case 'end':
      return { t: x.t };
    case 'spin': {
      if (x.flick === undefined) return { t: 'spin' };
      if (!isFlick(x.flick)) return null;
      return { t: 'spin', flick: Math.round(x.flick * 100) / 100 };
    }
    case 'pickGlass': {
      if (!isInt(x.index, 0, 5)) return null;
      if (x.water !== undefined && typeof x.water !== 'boolean') return null;
      return x.water ? { t: 'pickGlass', index: x.index, water: true } : { t: 'pickGlass', index: x.index };
    }
    case 'pickTarget':
      return isInt(x.target, 0, 15) ? { t: 'pickTarget', target: x.target } : null;
    case 'water':
      return typeof x.on === 'boolean' ? { t: 'water', on: x.on } : null;
    case 'level':
      return x.delta === 1 || x.delta === -1 ? { t: 'level', delta: x.delta } : null;
    default:
      return null;
  }
}

const isFlick = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1;

// ---- views ------------------------------------------------------------------------------------

export interface SpinPub {
  n: number;
  mode: SpinMode;
  round: number;
  rounds: RoundsOpt;
  turnCount: number;
  actor: Seat;
  phase: Phase;
  level: Level;
  maxLevel: Level;
  spinSeq: number;
  spinJitter: number;
  flick: number;
  doubleNext: boolean;
  doubled: boolean;
  wheel: string[] | null;
  landedIndex: number | null;
  target: Seat | null;
  pickedTarget: Seat | null;
  cardId: string | null;
  cardDrink: Drink | null;
  water: Seat[];
  glasses: GlassState[] | null;
  takenBy: (Seat | null)[];
  picked: number | null;
  loadedGlass: number | null;
  last: LastTurn | null;
  drinks: number[];
  stats: Stats;
  gone: boolean[];
  endReason: EndReason | null;
}

export type SpinPriv = null;
export type SpinView = PartyView<SpinPub, SpinPriv>;

const copyStats = (st: Stats): Stats => Object.fromEntries(STAT_KEYS.map((k) => [k, st[k].slice()])) as Stats;

/** Never contains `loadedIndex`, the rng or `usedIds`: nobody, the host's own screen included, can tell the loaded glass. */
export function publicView(s: SpinState): SpinPub {
  return {
    n: s.n,
    mode: s.settings.mode,
    round: s.round,
    rounds: s.settings.rounds,
    turnCount: s.turnCount,
    actor: s.actor,
    phase: s.phase,
    level: s.level,
    maxLevel: s.settings.night.level,
    spinSeq: s.spinSeq,
    spinJitter: s.spinJitter,
    flick: s.flick,
    doubleNext: s.doubleNext,
    doubled: s.doubled,
    wheel: s.wheel ? s.wheel.slice() : null,
    landedIndex: s.landedIndex,
    target: s.target,
    pickedTarget: s.pickedTarget,
    cardId: s.cardId,
    cardDrink: s.cardDrink,
    water: s.water.slice(),
    glasses: s.glasses ? s.glasses.slice() : null,
    takenBy: s.takenBy.slice(),
    picked: s.picked,
    // Null unless the loaded glass was just picked.
    loadedGlass: s.settings.mode === 'roulette' && s.phase === 'resolve' ? s.loadedGlass : null,
    last: s.last,
    drinks: s.drinks.slice(),
    stats: copyStats(s.stats),
    gone: s.gone.slice(),
    endReason: s.endReason,
  };
}

export function privateView(): SpinPriv {
  return null;
}

const MODES: readonly SpinMode[] = ['wheel', 'bottle', 'roulette'];
const PHASES: readonly Phase[] = ['ready', 'spinning', 'resolve', 'over'];
const DIDS: readonly Did[] = ['drank', 'done', 'dodged', 'skipped', 'left'];
const GLASS_STATES: readonly GlassState[] = ['closed', 'safe', 'loaded'];
const END_REASONS: readonly EndReason[] = ['rounds', 'ended', 'empty', 'left'];

function parseLast(x: unknown, n: number): LastTurn | null {
  if (!isObj(x) || !isInt(x.seat, 0, n - 1) || !DIDS.includes(x.did as Did) || typeof x.loaded !== 'boolean') return null;
  if (!(x.cardId === null || knownCard(x.cardId)) || !(x.glass === null || isInt(x.glass, 0, 5))) return null;
  if (!Array.isArray(x.hits) || x.hits.length > n) return null;
  const hits: Hit[] = [];
  for (const it of x.hits as unknown[]) {
    const drink = isObj(it) ? parseDrink(it.drink) : null;
    if (!isObj(it) || !drink || !isInt(it.seat, 0, n - 1)) return null;
    hits.push({ seat: it.seat, drink });
  }
  return { seat: x.seat, did: x.did as Did, cardId: x.cardId, glass: x.glass, loaded: x.loaded, hits };
}

const knownCard = (x: unknown): x is string => isStr(x, 64) && (BOTTLE_BY_ID.has(x) || WEDGE_BY_ID.has(x));

export function parseView(x: unknown): SpinView | null {
  if (!isObj(x) || !isObj(x.pub)) return null;
  if (x.priv !== null && x.priv !== undefined) return null;
  const p = x.pub;
  if (!isInt(p.n, 2, 16)) return null;
  const n = p.n;
  if (!MODES.includes(p.mode as SpinMode)) return null;
  const mode = p.mode as SpinMode;
  if (!isInt(p.round, 1, 100_000)) return null;
  if (p.rounds !== 5 && p.rounds !== 10 && p.rounds !== 'endless') return null;
  if (!isInt(p.turnCount, 0, 1_000_000)) return null;
  if (!isInt(p.actor, 0, n - 1)) return null;
  if (!PHASES.includes(p.phase as Phase)) return null;
  const phase = p.phase as Phase;
  if (!isInt(p.maxLevel, 1, 4) || !isInt(p.level, 1, p.maxLevel)) return null;
  if (!isInt(p.spinSeq, 0, 1_000_000)) return null;
  if (!isInt(p.spinJitter, -12, 12)) return null;
  if (!isFlick(p.flick)) return null;
  if (typeof p.doubleNext !== 'boolean' || typeof p.doubled !== 'boolean') return null;

  let wheel: string[] | null = null;
  if (p.wheel !== null) {
    if (!Array.isArray(p.wheel) || p.wheel.length !== 12) return null;
    if (!p.wheel.every((id) => isStr(id, 64) && WEDGE_BY_ID.has(id))) return null;
    wheel = p.wheel.slice();
  }
  if (mode === 'wheel' && phase !== 'over' && wheel === null) return null;

  if (!(p.landedIndex === null || isInt(p.landedIndex, 0, 11))) return null;
  if (!(p.target === null || isInt(p.target, 0, n - 1))) return null;
  if (!(p.pickedTarget === null || isInt(p.pickedTarget, 0, n - 1))) return null;

  let cardId: string | null = null;
  if (p.cardId !== null) {
    if (!knownCard(p.cardId)) return null;
    cardId = p.cardId;
  }

  let cardDrink: Drink | null = null;
  if (p.cardDrink !== null) {
    const d = parseDrink(p.cardDrink);
    if (!d) return null;
    cardDrink = d;
  }

  let glasses: GlassState[] | null = null;
  if (p.glasses !== null) {
    if (!Array.isArray(p.glasses) || p.glasses.length !== 6) return null;
    if (!p.glasses.every((g) => GLASS_STATES.includes(g as GlassState))) return null;
    glasses = p.glasses.slice() as GlassState[];
  }
  if (mode === 'roulette' && phase !== 'over' && glasses === null) return null;

  if (p.loadedGlass !== null) {
    if (mode !== 'roulette' || phase !== 'resolve' || !isInt(p.loadedGlass, 0, 5)) return null;
  }

  if (!Array.isArray(p.takenBy) || p.takenBy.length !== 6 || !p.takenBy.every((v) => v === null || isInt(v, 0, n - 1))) return null;
  if (!(p.picked === null || isInt(p.picked, 0, 5))) return null;
  if (!isIntArray(p.water, null, 0, n - 1) || p.water.length > n) return null;

  let last: LastTurn | null = null;
  if (p.last !== null) {
    last = parseLast(p.last, n);
    if (!last) return null;
  }

  if (!isObj(p.stats)) return null;
  const stats = {} as Stats;
  for (const k of STAT_KEYS) {
    const v = p.stats[k];
    if (!isIntArray(v, n, 0, 100_000)) return null;
    stats[k] = v;
  }
  if (!isIntArray(p.drinks, n, 0, 100_000)) return null;
  if (!Array.isArray(p.gone) || p.gone.length !== n || !p.gone.every((v) => typeof v === 'boolean')) return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;

  return {
    pub: {
      n,
      mode,
      round: p.round,
      rounds: p.rounds,
      turnCount: p.turnCount,
      actor: p.actor,
      phase,
      level: p.level as Level,
      maxLevel: p.maxLevel as Level,
      spinSeq: p.spinSeq,
      spinJitter: p.spinJitter,
      flick: p.flick,
      doubleNext: p.doubleNext,
      doubled: p.doubled,
      wheel,
      landedIndex: p.landedIndex,
      target: p.target,
      pickedTarget: p.pickedTarget,
      cardId,
      cardDrink,
      water: p.water,
      glasses,
      takenBy: p.takenBy as (Seat | null)[],
      picked: p.picked,
      loadedGlass: p.loadedGlass,
      last,
      drinks: p.drinks,
      stats,
      gone: p.gone,
      endReason: p.endReason as EndReason | null,
    },
    priv: null,
  };
}

// ---- deck helpers -----------------------------------------------------------------------------

function filterWedges(rules: NightRules, players: number): WedgePrompt[] {
  const base = eligible(WEDGES, rules, { players });
  if (rules.shots) return base;
  return base.filter((w) => !w.shotsOnly && w.drink?.k !== 'shot' && w.drink?.k !== 'finish');
}

/** Cards that have not come up yet in random order, then the others, the one that came up longest ago first. */
function freshFirst<T extends { id: string }>(list: readonly T[], used: readonly string[], rng: Rng): T[] {
  const at = new Map(used.map((id, i) => [id, i]));
  return [...shuffle(list.filter((c) => !at.has(c.id)), rng), ...list.filter((c) => at.has(c.id)).sort((a, b) => at.get(a.id)! - at.get(b.id)!)];
}

/** `usedIds` with `id` as the most recent one. */
const markUsed = (used: readonly string[], id: string): string[] => [...used.filter((u) => u !== id), id];

function drawWheel(rules: NightRules, players: number, level: Level, used: readonly string[], rng: Rng): string[] {
  const pool = filterWedges(rules, players);
  if (pool.length === 0) return [];
  const at = freshFirst(pool.filter((w) => w.level === level), used, rng);
  const below = freshFirst(pool.filter((w) => w.level < level), used, rng);
  // Above tonight's dial only when there is nothing else at all.
  const above = freshFirst(pool.filter((w) => w.level > level), used, rng);
  // About two thirds from the current level, the rest milder.
  const first = below.length >= 4 ? 8 : 12;
  const chosen = [...at.slice(0, first), ...below, ...at.slice(first), ...above].slice(0, 12);
  while (chosen.length < 12) chosen.push(pool[rng.int(pool.length)]!);
  return shuffle(chosen, rng).map((w) => w.id);
}

function drawBottleCard(rules: NightRules, players: number, level: Level, used: readonly string[], rng: Rng): BottlePrompt | undefined {
  const pool = eligible(BOTTLE_PROMPTS, rules, { players }).filter((b) => rules.shots || (!b.shotsOnly && b.drink?.k !== 'shot' && b.drink?.k !== 'finish'));
  const seen = new Set(used);
  // The current level first, then milder cards that have not come up yet.
  for (let l = level; l >= 1; l--) {
    const fresh = pool.filter((b) => b.level === l && !seen.has(b.id));
    if (fresh.length > 0) return fresh[rng.int(fresh.length)];
  }
  // All seen: the older half of the current level goes round again.
  for (let l = level; l >= 1; l--) {
    const old = freshFirst(pool.filter((b) => b.level === l), used, rng);
    if (old.length > 0) return old[rng.int(Math.ceil(old.length / 2))];
  }
  return freshFirst(pool, used, rng)[0];
}

// ---- shared table helpers ---------------------------------------------------------------------

export function liveSeatsList(n: number, gone: readonly boolean[]): Seat[] {
  const out: Seat[] = [];
  for (let i = 0; i < n; i++) if (!gone[i]) out.push(i);
  return out;
}

const liveSeats = (s: SpinState): Seat[] => liveSeatsList(s.n, s.gone);

export function neighbourSeat(n: number, gone: readonly boolean[], actor: Seat, delta: -1 | 1): Seat {
  const live = liveSeatsList(n, gone);
  if (live.length === 0) return actor;
  const idx = live.indexOf(actor);
  if (idx < 0) return live[0]!;
  return live[(idx + delta + live.length) % live.length]!;
}

/** The card of the current turn, whichever attraction it comes from. */
export const wedgeOf = (p: Pick<SpinPub, 'mode' | 'cardId'>): WedgePrompt | undefined => (p.mode === 'wheel' && p.cardId ? WEDGE_BY_ID.get(p.cardId) : undefined);
export const bottleOf = (p: Pick<SpinPub, 'mode' | 'cardId'>): BottlePrompt | undefined => (p.mode === 'bottle' && p.cardId ? BOTTLE_BY_ID.get(p.cardId) : undefined);

/** A card you can do instead of drinking. */
export const isChallenge = (p: Pick<SpinPub, 'mode' | 'cardId'>): boolean => {
  const card = bottleOf(p);
  return wedgeOf(p)?.kind === 'challenge' || (!!card && card.kind !== 'drink');
};

/** The seat everybody waits for (nobody while something spins). */
export function decider(p: Pick<SpinPub, 'mode' | 'phase' | 'actor' | 'target'>): Seat | null {
  if (p.phase === 'over' || p.phase === 'spinning') return null;
  return p.mode === 'bottle' && p.phase === 'resolve' ? p.target : p.actor;
}

/** Who drinks this turn; for a challenge, who drinks if it is refused. */
export function drinkersOf(p: Pick<SpinPub, 'n' | 'gone' | 'mode' | 'phase' | 'actor' | 'target' | 'pickedTarget' | 'cardId'>): Seat[] {
  if (p.phase !== 'resolve') return [];
  const only = (...seats: (Seat | null)[]) => [...new Set(seats)].filter((x): x is Seat => x !== null && !p.gone[x]);
  if (p.mode === 'roulette') return only(p.actor);
  if (p.mode === 'bottle') return only(p.target, bottleOf(p)?.bothOnRefuse ? p.actor : null);
  switch (wedgeOf(p)?.kind) {
    case 'self':
    case 'challenge':
      return only(p.actor);
    case 'left':
      return [neighbourSeat(p.n, p.gone, p.actor, -1)];
    case 'right':
      return [neighbourSeat(p.n, p.gone, p.actor, 1)];
    case 'everyone':
      return liveSeatsList(p.n, p.gone);
    case 'target':
      return only(p.target);
    case 'both':
      return only(p.actor, p.target);
    case 'pick':
      return only(p.pickedTarget);
    default:
      return [];
  }
}

/** May the spinner send the drink of a "pick" wedge to `seat`? */
export function canPick(p: Pick<SpinPub, 'gone' | 'mode' | 'actor' | 'target' | 'cardId'>, seat: Seat): boolean {
  const wedge = wedgeOf(p);
  if (wedge?.kind !== 'pick' || p.gone[seat] !== false) return false;
  const rule = wedge.pickRule ?? 'other';
  if (rule === 'pair') return seat === p.actor || seat === p.target;
  return rule === 'any' || seat !== p.actor;
}

function clampLevel(l: number, maxLevel: Level): Level {
  return Math.max(1, Math.min(maxLevel, l)) as Level;
}

function nextSeatInRound(n: number, from: Seat, gone: readonly boolean[], acted: readonly boolean[]): Seat | null {
  for (let k = 1; k <= n; k++) {
    const idx = (from + k) % n;
    if (!gone[idx] && !acted[idx]) return idx;
  }
  return null;
}

/** "Finish your drink" cannot be doubled: the double waits for the next drink. */
function applyDouble(d: Drink, doubleNext: boolean): { drink: Drink; doubled: boolean } {
  if (!doubleNext || d.k === 'water' || d.k === 'finish') return { drink: d, doubled: false };
  return { drink: { k: 'sip', n: Math.min(20, drinkUnits(d) * 2) }, doubled: true };
}

export function rouletteSafeDrink(rules: NightRules): Drink {
  return scaleDrink({ k: 'sip', n: 1 }, rules);
}

export function rouletteLoadedDrink(rules: NightRules): Drink {
  return rules.shots ? scaleDrink({ k: 'shot' }, rules) : scaleDrink({ k: 'sip', n: 5 }, rules);
}

/** Six full glasses on the shelf, one of them loaded. */
function fillShelf(s: SpinState): SpinState {
  const rng = makeRng(s.rng);
  const loadedIndex = rng.int(6);
  return { ...s, rng: rng.state(), glasses: Array<GlassState>(6).fill('closed'), takenBy: Array<null>(6).fill(null), loadedIndex, loadedGlass: null };
}

const CLEARED = {
  landedIndex: null,
  target: null,
  pickedTarget: null,
  cardId: null,
  cardDrink: null,
  water: [] as Seat[],
  doubled: false,
  picked: null,
  loadedGlass: null,
} satisfies Partial<SpinState>;

const over = (s: SpinState, endReason: EndReason): SpinState => ({ ...s, ...CLEARED, phase: 'over', endReason });

/** Writes the turn into the books (drinks, counters, lucky runs) and moves on. */
function closeTurn(s: SpinState, did: Did, drinkers: readonly Seat[] = [], extra: { glass?: number; loaded?: boolean; drink?: Drink } = {}): SpinState {
  const amount = extra.drink ?? s.cardDrink ?? { k: 'sip', n: 2 };
  const hits = drinkers.map((seat): Hit => ({ seat, drink: s.water.includes(seat) ? { k: 'water' } : amount }));
  const drinks = s.drinks.slice();
  const stats = copyStats(s.stats);
  const shelf = s.settings.mode === 'roulette';
  for (const { seat, drink } of hits) {
    drinks[seat]! += drinkUnits(drink);
    if (drink.k === 'shot') stats.shots[seat]!++;
    else if (drink.k === 'finish') stats.finishes[seat]!++;
    else if (drink.k === 'water') stats.waters[seat]!++;
    if (!shelf) stats.hits[seat]!++;
  }
  if (did === 'drank' || did === 'done' || did === 'dodged') {
    // Luck: spins that did not make you drink, or your own safe glasses.
    for (const seat of shelf ? [s.actor] : liveSeats(s)) {
      const unlucky = shelf ? !!extra.loaded : hits.some((x) => x.seat === seat);
      stats.lucky[seat] = unlucky ? 0 : stats.lucky[seat]! + 1;
      stats.best[seat] = Math.max(stats.best[seat]!, stats.lucky[seat]!);
    }
    if (extra.loaded) stats.bells[s.actor]!++;
    const by = s.settings.mode === 'bottle' && s.target !== null ? s.target : s.actor;
    if (did === 'done') stats.done[by]!++;
    else if (did === 'drank' && isChallenge({ mode: s.settings.mode, cardId: s.cardId })) stats.refused[by]!++;
    const wedge = wedgeOf({ mode: s.settings.mode, cardId: s.cardId });
    if (wedge?.kind === 'pick' && (wedge.pickRule ?? 'other') === 'other') stats.given[s.actor]!++;
  }
  const last: LastTurn = { seat: s.actor, did, cardId: s.cardId, glass: extra.glass ?? null, loaded: !!extra.loaded, hits };
  return advanceTurn({ ...s, drinks, stats, last });
}

/** The turn is called off (skipped, or somebody left): nobody drinks, and a double that was in play is not lost. */
function voidTurn(s: SpinState, did: 'skipped' | 'left', seat: Seat): SpinState {
  let next: SpinState = { ...s, doubleNext: s.doubleNext || s.doubled };
  if (s.settings.mode === 'roulette' && s.phase === 'resolve') next = fillShelf(next);
  const closed = closeTurn({ ...next, cardId: s.phase === 'spinning' ? null : s.cardId }, did);
  return { ...closed, last: { ...closed.last!, seat } };
}

function advanceTurn(s: SpinState): SpinState {
  const acted = s.actedInRound.slice();
  acted[s.actor] = true;
  const base: SpinState = { ...s, ...CLEARED, turnCount: s.turnCount + 1, actedInRound: acted };

  let actor = nextSeatInRound(s.n, s.actor, s.gone, acted);
  if (actor === null) {
    if (s.settings.rounds !== 'endless' && s.round >= s.settings.rounds) return over(base, 'rounds');
    base.round = s.round + 1;
    base.actedInRound = Array<boolean>(s.n).fill(false);
    actor = nextSeatInRound(s.n, s.actor, s.gone, base.actedInRound);
    if (actor === null) return over(base, 'left');
  }

  const maxLevel = s.settings.night.level;
  const level = clampLevel(scheduledLevel(base.round, s.settings.rounds, maxLevel, s.settings.ramp) + s.levelOffset, maxLevel);
  const rng = makeRng(s.rng);
  const wheel = s.settings.mode === 'wheel' ? drawWheel(s.settings.night, liveSeats(s).length, level, s.usedIds, rng) : null;
  return { ...base, rng: rng.state(), actor, phase: 'ready', level, wheel };
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: SpinSettings, seed: number, _now: number, playMode: PlayMode = 'online'): SpinState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const actor = n > 0 ? rng.int(n) : 0;
  const level = scheduledLevel(1, settings.rounds, settings.night.level, settings.ramp);
  const wheel = settings.mode === 'wheel' ? drawWheel(settings.night, n, level, [], rng) : null;
  const zero = () => Array<number>(n).fill(0);

  const s: SpinState = {
    ...CLEARED,
    n,
    rng: rng.state(),
    pass: playMode === 'pass',
    settings,
    round: 1,
    turnCount: 0,
    actor,
    actedInRound: Array<boolean>(n).fill(false),
    phase: 'ready',
    level,
    levelOffset: 0,
    spinSeq: 0,
    spinJitter: 0,
    flick: 0,
    spinUntil: 0,
    doubleNext: false,
    wheel,
    usedIds: [],
    glasses: null,
    takenBy: Array<null>(6).fill(null),
    loadedIndex: 0,
    last: null,
    drinks: zero(),
    stats: Object.fromEntries(STAT_KEYS.map((k) => [k, zero()])) as Stats,
    gone: Array<boolean>(n).fill(false),
    endReason: null,
  };
  return settings.mode === 'roulette' ? fillShelf(s) : s;
}

/** Everything has come to rest: show the card, or what was in the glass. */
function settle(s: SpinState): SpinState {
  if (s.picked === null || !s.glasses) return { ...s, phase: 'resolve' };
  const loaded = s.picked === s.loadedIndex;
  const glasses = s.glasses.slice();
  const takenBy = s.takenBy.slice();
  glasses[s.picked] = loaded ? 'loaded' : 'safe';
  takenBy[s.picked] = s.actor;
  const next: SpinState = { ...s, glasses, takenBy };
  if (loaded) return { ...next, phase: 'resolve', picked: null, loadedGlass: s.picked, cardDrink: rouletteLoadedDrink(s.settings.night) };
  return closeTurn(next, 'drank', [s.actor], { glass: s.picked, drink: rouletteSafeDrink(s.settings.night) });
}

export function apply(s: SpinState, seat: Seat, a: SpinAction, now: number): SpinState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;
  const mode = s.settings.mode;

  switch (a.t) {
    case 'spin': {
      if (s.phase !== 'ready' || seat !== s.actor || mode === 'roulette') return null;
      const rng = makeRng(s.rng);
      const live = liveSeats(s);
      const others = live.filter((i) => i !== s.actor);
      if (others.length === 0) return over(s, 'left');
      const target = others[rng.int(others.length)]!;
      const flick = a.flick || 0.35 + rng.int(30) / 100;
      const spin = { phase: 'spinning' as const, spinSeq: s.spinSeq + 1, flick, spinUntil: now + spinMs(flick) + SETTLE_MS, target, pickedTarget: null, water: [], last: null };

      if (mode === 'bottle') {
        const card = drawBottleCard(s.settings.night, live.length, s.level, s.usedIds, rng);
        if (!card) return over(s, 'empty');
        return {
          ...s,
          ...spin,
          rng: rng.state(),
          spinJitter: 0,
          cardId: card.id,
          cardDrink: scaleDrink(card.drink ?? { k: 'sip', n: 2 }, s.settings.night),
          usedIds: markUsed(s.usedIds, card.id),
        };
      }

      if (!s.wheel || s.wheel.length < 12) return over(s, 'empty');
      const landedIndex = rng.int(12);
      const wedge = WEDGE_BY_ID.get(s.wheel[landedIndex]!)!;
      const dry = wedge.kind === 'safe' || wedge.kind === 'double';
      const shot = dry ? null : applyDouble(scaleDrink(wedge.drink ?? { k: 'sip', n: 2 }, s.settings.night), s.doubleNext);
      return {
        ...s,
        ...spin,
        rng: rng.state(),
        spinJitter: rng.int(19) - 9, // the wedge spans -15..+15 degrees
        doubled: !!shot?.doubled,
        doubleNext: wedge.kind === 'double' || (s.doubleNext && !shot?.doubled),
        landedIndex,
        cardId: wedge.id,
        cardDrink: shot?.drink ?? null,
        usedIds: markUsed(s.usedIds, wedge.id),
      };
    }

    case 'settled':
      return s.pass && s.phase === 'spinning' ? settle(s) : null;

    case 'pickGlass': {
      if (mode !== 'roulette' || s.phase !== 'ready' || seat !== s.actor || s.glasses?.[a.index] !== 'closed') return null;
      return { ...s, phase: 'spinning', spinSeq: s.spinSeq + 1, spinUntil: now + LIFT_MS, picked: a.index, water: a.water ? [seat] : [], last: null };
    }

    case 'pickTarget': {
      if (s.phase !== 'resolve' || seat !== s.actor || s.pickedTarget !== null) return null;
      if (!canPick(publicView(s), a.target)) return null;
      return { ...s, pickedTarget: a.target, water: [] };
    }

    case 'water': {
      if (!drinkersOf(publicView(s)).includes(seat) || s.water.includes(seat) === a.on) return null;
      return { ...s, water: a.on ? [...s.water, seat] : s.water.filter((x) => x !== seat) };
    }

    case 'confirm':
    case 'refuse': {
      const p = publicView(s);
      if (s.phase !== 'resolve' || seat !== decider(p) || isChallenge(p) !== (a.t === 'refuse')) return null;
      const wedge = wedgeOf(p);
      if (wedge?.kind === 'pick' && s.pickedTarget === null) return null;
      if (wedge?.kind === 'safe' || wedge?.kind === 'double') return closeTurn(s, 'dodged');
      if (mode === 'roulette') {
        const next = closeTurn(s, 'drank', [s.actor], { glass: s.loadedGlass ?? 0, loaded: true });
        return next.phase === 'over' ? next : fillShelf(next);
      }
      return closeTurn(s, 'drank', drinkersOf(p));
    }

    case 'done': {
      const p = publicView(s);
      if (s.phase !== 'resolve' || seat !== decider(p) || !isChallenge(p)) return null;
      return closeTurn(s, 'done');
    }

    case 'level': {
      const maxLevel = s.settings.night.level;
      const level = clampLevel(s.level + a.delta, maxLevel);
      if (level === s.level) return null;
      const next = { ...s, level, levelOffset: level - scheduledLevel(s.round, s.settings.rounds, maxLevel, s.settings.ramp) };
      if (mode !== 'wheel' || s.phase !== 'ready') return next;
      const rng = makeRng(s.rng);
      const wheel = drawWheel(s.settings.night, liveSeats(s).length, level, s.usedIds, rng);
      return { ...next, rng: rng.state(), wheel };
    }

    case 'end':
      return over(s, 'ended');
  }
}

export function tick(s: SpinState, now: number): SpinState | null {
  return s.phase === 'spinning' && now >= s.spinUntil ? settle(s) : null;
}

export function leave(s: SpinState, seat: Seat, _now: number): SpinState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  const next: SpinState = { ...s, gone, water: s.water.filter((x) => x !== seat) };
  if (s.phase === 'over') return next;
  const live = liveSeats(next);
  if (live.length < 2) return over(next, 'left');

  // The turn cannot go on without whoever has to decide.
  const bottleAway = s.settings.mode === 'bottle' && s.phase !== 'ready';
  if (seat === (bottleAway ? s.target : s.actor)) return voidTurn(next, 'left', seat);
  if (s.settings.mode !== 'wheel' || s.phase === 'ready') return next;
  if (next.pickedTarget === seat) Object.assign(next, { pickedTarget: null, water: [] });
  if (next.target === seat) {
    const others = live.filter((i) => i !== next.actor);
    const rng = makeRng(next.rng);
    Object.assign(next, { target: others[rng.int(others.length)]!, rng: rng.state() });
  }
  return next;
}

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: SpinState, seat: Seat, _now: number): SpinState | null {
  return seat === decider(publicView(s)) ? voidTurn(s, 'skipped', seat) : null;
}

export const MODE_LABELS: Record<SpinMode, string> = {
  wheel: 'Big wheel',
  bottle: 'Bottle',
  roulette: 'Glasses',
};

export function summary(p: SpinPub): ViewSummary {
  const drinks = p.drinks.slice();
  const counts = { shots: p.stats.shots, finishes: p.stats.finishes, waters: p.stats.waters };
  if (p.phase === 'over') return { toAct: [], passTo: null, status: 'The stall is closed', drinks, counts, outcome: outcome(p) };

  const seat = decider(p);
  const status = `Round ${p.round}${p.rounds === 'endless' ? '' : ` of ${p.rounds}`} · ${MODE_LABELS[p.mode]}`;
  return {
    toAct: seat === null ? [] : [seat],
    passTo: null,
    status,
    drinks,
    counts,
    // The spinner already knows it is their turn; only a player the bottle picked gets the banner.
    quiet: p.phase === 'resolve' && p.mode !== 'bottle',
    outcome: null,
  };
}

const END_TEXT: Record<EndReason, (p: SpinPub) => string> = {
  rounds: (p) => `All ${p.round} rounds are played.`,
  ended: (p) => `Closed early, in round ${p.round}.`,
  left: () => 'Too few players left to go on.',
  empty: () => 'No card fits tonight’s rules any more.',
};

function outcome(p: SpinPub): Outcome {
  return { winners: [], title: 'The stall is closed', text: p.endReason ? END_TEXT[p.endReason](p) : undefined };
}

export const engine: GameEngine<SpinState, SpinAction, SpinPub, SpinPriv, SpinSettings> = {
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
