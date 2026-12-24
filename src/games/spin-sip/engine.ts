import { thirstiest } from '../outcome';
import { eligible, pickPrompt } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, LEVELS, parseRules, type Level, type NightRules } from '../../drink/night';
import { makeRng, shuffle } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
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

export type Phase = 'ready' | 'resolve' | 'over';
export type GlassState = 'closed' | 'safe' | 'loaded';
export type EndReason = 'rounds' | 'ended' | 'empty' | 'left';

export interface RoulettePick {
  seat: Seat;
  index: number;
  loaded: boolean;
  drink: Drink;
}

export interface SpinState {
  n: number;
  rng: number;
  settings: SpinSettings;
  round: number;
  turnCount: number;
  actor: Seat;
  actedInRound: boolean[];
  phase: Phase;
  level: Level;
  levelOffset: number;
  spinSeq: number;
  spinJitter: number;
  doubleNext: boolean;
  wheel: string[] | null;
  landedIndex: number | null;
  target: Seat | null;
  pickedTarget: Seat | null;
  cardId: string | null;
  cardDrink: Drink | null;
  usedIds: string[];
  glasses: GlassState[] | null;
  loadedIndex: number;
  loadedGlass: number | null;
  lastRoulette: RoulettePick | null;
  drinks: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export type SpinAction =
  | { t: 'spin' }
  | { t: 'pickGlass'; index: number; water?: boolean }
  | { t: 'pickTarget'; target: Seat }
  | { t: 'confirm'; water?: Seat[] }
  | { t: 'done' }
  | { t: 'refuse'; water?: Seat[] }
  | { t: 'level'; delta: 1 | -1 }
  | { t: 'end' };

function parseSeatList(x: unknown): Seat[] | null {
  if (x === undefined) return [];
  if (!isIntArray(x, null, 0, 15) || x.length > 16) return null;
  return [...new Set(x)];
}

export function parseAction(x: unknown): SpinAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'spin':
    case 'done':
    case 'end':
      return { t: x.t };
    case 'pickGlass': {
      if (!isInt(x.index, 0, 5)) return null;
      if (x.water !== undefined && typeof x.water !== 'boolean') return null;
      return x.water ? { t: 'pickGlass', index: x.index, water: true } : { t: 'pickGlass', index: x.index };
    }
    case 'pickTarget':
      return isInt(x.target, 0, 15) ? { t: 'pickTarget', target: x.target } : null;
    case 'confirm': {
      const water = parseSeatList(x.water);
      if (water === null) return null;
      return { t: 'confirm', water };
    }
    case 'refuse': {
      if (typeof x.water === 'boolean') return x.water ? { t: 'refuse', water: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] } : { t: 'refuse' };
      const water = parseSeatList(x.water);
      if (water === null) return null;
      return { t: 'refuse', water };
    }
    case 'level':
      return x.delta === 1 || x.delta === -1 ? { t: 'level', delta: x.delta } : null;
    default:
      return null;
  }
}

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
  doubleNext: boolean;
  wheel: string[] | null;
  landedIndex: number | null;
  target: Seat | null;
  pickedTarget: Seat | null;
  cardId: string | null;
  cardDrink: Drink | null;
  glasses: GlassState[] | null;
  loadedGlass: number | null;
  lastRoulette: RoulettePick | null;
  drinks: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export type SpinPriv = null;
export type SpinView = PartyView<SpinPub, SpinPriv>;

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
    doubleNext: s.doubleNext,
    wheel: s.wheel ? s.wheel.slice() : null,
    landedIndex: s.landedIndex,
    target: s.target,
    pickedTarget: s.pickedTarget,
    cardId: s.cardId,
    cardDrink: s.cardDrink,
    glasses: s.glasses ? s.glasses.slice() : null,
    // Strictly null unless the loaded glass was just hit in roulette.
    loadedGlass: s.settings.mode === 'roulette' && s.phase === 'resolve' ? s.loadedGlass : null,
    lastRoulette: s.lastRoulette,
    drinks: s.drinks.slice(),
    gone: s.gone.slice(),
    endReason: s.endReason,
  };
}

export function privateView(): SpinPriv {
  return null;
}

const MODES: readonly SpinMode[] = ['wheel', 'bottle', 'roulette'];
const PHASES: readonly Phase[] = ['ready', 'resolve', 'over'];
const GLASS_STATES: readonly GlassState[] = ['closed', 'safe', 'loaded'];
const END_REASONS: readonly EndReason[] = ['rounds', 'ended', 'empty', 'left'];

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
  if (typeof p.doubleNext !== 'boolean') return null;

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
    if (!isStr(p.cardId, 64) || (!BOTTLE_BY_ID.has(p.cardId) && !WEDGE_BY_ID.has(p.cardId))) return null;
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

  let lastRoulette: RoulettePick | null = null;
  if (p.lastRoulette !== null) {
    const lr = p.lastRoulette;
    if (!isObj(lr) || !isInt(lr.seat, 0, n - 1) || !isInt(lr.index, 0, 5) || typeof lr.loaded !== 'boolean') return null;
    const d = parseDrink(lr.drink);
    if (!d) return null;
    lastRoulette = { seat: lr.seat, index: lr.index, loaded: lr.loaded, drink: d };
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
      doubleNext: p.doubleNext,
      wheel,
      landedIndex: p.landedIndex,
      target: p.target,
      pickedTarget: p.pickedTarget,
      cardId,
      cardDrink,
      glasses,
      loadedGlass: p.loadedGlass,
      lastRoulette,
      drinks: p.drinks,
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

function drawWheel(
  rules: NightRules,
  players: number,
  targetLevel: Level,
  usedIds: readonly string[],
  rng: ReturnType<typeof makeRng>,
): string[] {
  const pool = filterWedges(rules, players);
  if (pool.length === 0) return [];
  const recent = new Set(usedIds.slice(-24));

  const atTarget = pool.filter((w) => w.level === targetLevel);
  const below = pool.filter((w) => w.level < targetLevel);
  const above = pool.filter((w) => w.level > targetLevel);

  const pickFreshThenStale = (list: WedgePrompt[]): WedgePrompt[] => [
    ...shuffle(list.filter((w) => !recent.has(w.id)), rng),
    ...shuffle(list.filter((w) => recent.has(w.id)), rng),
  ];

  const orderedAt = pickFreshThenStale(atTarget);
  const orderedBelow = pickFreshThenStale(below);
  const orderedAbove = pickFreshThenStale(above);

  const chosen: WedgePrompt[] = [];
  const seen = new Set<string>();
  const take = (src: WedgePrompt[], limit: number) => {
    for (const w of src) {
      if (chosen.length >= limit || chosen.length >= 12) break;
      if (seen.has(w.id)) continue;
      seen.add(w.id);
      chosen.push(w);
    }
  };

  // Bias toward the current ramped level (~7 wedges at targetLevel, rest mixed below/above).
  take(orderedAt, targetLevel > 1 && orderedBelow.length >= 4 ? 8 : 12);
  take(orderedBelow, 12);
  take(orderedAt, 12);
  take(orderedAbove, 12);

  while (chosen.length < 12) {
    chosen.push(pool[rng.int(pool.length)]!);
  }
  return shuffle(chosen, rng).map((w) => w.id);
}

function drawBottleCard(
  rules: NightRules,
  players: number,
  targetLevel: Level,
  usedIds: readonly string[],
  rng: ReturnType<typeof makeRng>,
): { card: BottlePrompt | undefined; resetUsed: boolean } {
  const eligibleAll = eligible(BOTTLE_PROMPTS, rules, { players }).filter(
    (b) => rules.shots || (!b.shotsOnly && b.drink?.k !== 'shot' && b.drink?.k !== 'finish'),
  );
  if (eligibleAll.length === 0) return { card: undefined, resetUsed: false };

  const order: Level[] = [targetLevel];
  for (let l = targetLevel - 1; l >= 1; l--) order.push(l as Level);
  for (let l = targetLevel + 1; l <= rules.level; l++) order.push(l as Level);

  for (const lvl of order) {
    const pool = eligibleAll.filter((b) => b.level === lvl);
    const picked = pickPrompt(rng, pool, usedIds);
    if (picked) return { card: picked, resetUsed: false };
  }

  // Deck exhausted (e.g. long endless game): recycle keeping the last 4 out.
  const keepRecent = usedIds.slice(-4);
  for (const lvl of order) {
    const pool = eligibleAll.filter((b) => b.level === lvl);
    const picked = pickPrompt(rng, pool, keepRecent) ?? pickPrompt(rng, pool, []);
    if (picked) return { card: picked, resetUsed: true };
  }
  return { card: eligibleAll[rng.int(eligibleAll.length)], resetUsed: true };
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

/** Resolve which seats drink for an active Wheel spin. */
export function wheelDrinkers(p: SpinPub): Seat[] {
  if (p.mode !== 'wheel' || p.phase !== 'resolve' || !p.wheel || p.landedIndex === null) return [];
  const wedgeId = p.wheel[p.landedIndex];
  const wedge = wedgeId ? WEDGE_BY_ID.get(wedgeId) : undefined;
  if (!wedge) return [];
  const live = liveSeatsList(p.n, p.gone);
  switch (wedge.kind) {
    case 'self':
    case 'challenge':
      return p.gone[p.actor] ? [] : [p.actor];
    case 'left':
      return [neighbourSeat(p.n, p.gone, p.actor, -1)];
    case 'right':
      return [neighbourSeat(p.n, p.gone, p.actor, 1)];
    case 'everyone':
      return live;
    case 'target':
      return p.target !== null && !p.gone[p.target] ? [p.target] : [];
    case 'both': {
      const out: Seat[] = [];
      if (!p.gone[p.actor]) out.push(p.actor);
      if (p.target !== null && !p.gone[p.target] && p.target !== p.actor) out.push(p.target);
      return out;
    }
    case 'pick':
      return p.pickedTarget !== null && !p.gone[p.pickedTarget] ? [p.pickedTarget] : [];
    case 'safe':
    case 'double':
      return [];
  }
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

function applyDouble(d: Drink, doubleNext: boolean): { drink: Drink; consumed: boolean } {
  if (!doubleNext || d.k === 'water') return { drink: d, consumed: false };
  if (d.k === 'sip') return { drink: { k: 'sip', n: Math.min(20, d.n * 2) }, consumed: true };
  if (d.k === 'shot') return { drink: { k: 'sip', n: 8 }, consumed: true };
  return { drink: d, consumed: true };
}

function rouletteSafeDrink(rules: NightRules): Drink {
  return scaleDrink({ k: 'sip', n: 1 }, rules);
}

function rouletteLoadedDrink(rules: NightRules): Drink {
  return rules.shots ? scaleDrink({ k: 'shot' }, rules) : scaleDrink({ k: 'sip', n: 5 }, rules);
}

function resetRouletteRing(rng: ReturnType<typeof makeRng>): { glasses: GlassState[]; loadedIndex: number } {
  return {
    glasses: Array<GlassState>(6).fill('closed'),
    loadedIndex: rng.int(6),
  };
}

function advanceTurn(s: SpinState): SpinState {
  const acted = s.actedInRound.slice();
  acted[s.actor] = true;
  const nextTurnCount = s.turnCount + 1;

  let nextRound = s.round;
  let nextActed = acted;
  let nextActor = nextSeatInRound(s.n, s.actor, s.gone, acted);

  if (nextActor === null) {
    if (s.settings.rounds !== 'endless' && s.round >= s.settings.rounds) {
      return {
        ...s,
        turnCount: nextTurnCount,
        actedInRound: acted,
        phase: 'over',
        landedIndex: null,
        target: null,
        pickedTarget: null,
        cardId: null,
        cardDrink: null,
        loadedGlass: null,
        endReason: 'rounds',
      };
    }
    nextRound = s.round + 1;
    nextActed = Array<boolean>(s.n).fill(false);
    nextActor = nextSeatInRound(s.n, s.actor, s.gone, nextActed);
    if (nextActor === null) {
      return {
        ...s,
        turnCount: nextTurnCount,
        phase: 'over',
        landedIndex: null,
        target: null,
        pickedTarget: null,
        cardId: null,
        cardDrink: null,
        loadedGlass: null,
        endReason: 'left',
      };
    }
  }

  const maxLevel = s.settings.night.level;
  const base = scheduledLevel(nextRound, s.settings.rounds, maxLevel, s.settings.ramp);
  const level = clampLevel(base + s.levelOffset, maxLevel);
  const rng = makeRng(s.rng);
  const liveCount = liveSeats(s).length;
  const wheel = s.settings.mode === 'wheel' ? drawWheel(s.settings.night, liveCount, level, s.usedIds, rng) : null;

  return {
    ...s,
    rng: rng.state(),
    round: nextRound,
    turnCount: nextTurnCount,
    actor: nextActor,
    actedInRound: nextActed,
    phase: 'ready',
    level,
    wheel,
    landedIndex: null,
    target: null,
    pickedTarget: null,
    cardId: null,
    cardDrink: null,
    loadedGlass: null,
  };
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: SpinSettings, seed: number, _now: number, _mode: PlayMode = 'online'): SpinState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const actor = n > 0 ? rng.int(n) : 0;
  const level = scheduledLevel(1, settings.rounds, settings.night.level, settings.ramp);
  const wheel = settings.mode === 'wheel' ? drawWheel(settings.night, n, level, [], rng) : null;
  const ring = settings.mode === 'roulette' ? resetRouletteRing(rng) : { glasses: null, loadedIndex: 0 };

  return {
    n,
    rng: rng.state(),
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
    doubleNext: false,
    wheel,
    landedIndex: null,
    target: null,
    pickedTarget: null,
    cardId: null,
    cardDrink: null,
    usedIds: [],
    glasses: ring.glasses,
    loadedIndex: ring.loadedIndex,
    loadedGlass: null,
    lastRoulette: null,
    drinks: Array<number>(n).fill(0),
    gone: Array<boolean>(n).fill(false),
    endReason: null,
  };
}

export function apply(s: SpinState, seat: Seat, a: SpinAction, _now: number): SpinState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;
  const mode = s.settings.mode;

  switch (a.t) {
    case 'spin': {
      if (s.phase !== 'ready' || seat !== s.actor || mode === 'roulette') return null;
      const rng = makeRng(s.rng);
      const live = liveSeats(s);
      const others = live.filter((i) => i !== s.actor);
      if (others.length === 0) {
        return { ...s, phase: 'over', endReason: 'left' };
      }

      if (mode === 'wheel') {
        const wheel = s.wheel ?? drawWheel(s.settings.night, live.length, s.level, s.usedIds, rng);
        if (wheel.length < 12) {
          return { ...s, rng: rng.state(), phase: 'over', endReason: 'empty' };
        }
        const landedIndex = rng.int(12);
        const wedgeId = wheel[landedIndex]!;
        const wedge = WEDGE_BY_ID.get(wedgeId);
        if (!wedge) return null;

        const target = others[rng.int(others.length)]!;
        const rawBase = wedge.kind === 'safe' || wedge.kind === 'double' ? null : (wedge.drink ?? { k: 'sip', n: 2 });
        let cardDrink: Drink | null = rawBase ? scaleDrink(rawBase, s.settings.night) : null;
        let nextDouble = s.doubleNext;
        if (cardDrink) {
          const doubled = applyDouble(cardDrink, s.doubleNext);
          cardDrink = doubled.drink;
          if (doubled.consumed) nextDouble = false;
        }
        if (wedge.kind === 'double') nextDouble = true;

        const spinJitter = rng.int(19) - 9; // -9..+9 deg inside the 30-deg wedge
        const nextUsed = [...s.usedIds, wedge.id].slice(-48);

        return {
          ...s,
          rng: rng.state(),
          wheel,
          phase: 'resolve',
          spinSeq: s.spinSeq + 1,
          spinJitter,
          doubleNext: nextDouble,
          landedIndex,
          target,
          pickedTarget: null,
          cardId: wedge.id,
          cardDrink,
          usedIds: nextUsed,
        };
      }

      // mode === 'bottle'
      const target = others[rng.int(others.length)]!;
      const { card, resetUsed } = drawBottleCard(s.settings.night, live.length, s.level, s.usedIds, rng);
      if (!card) {
        return { ...s, rng: rng.state(), phase: 'over', endReason: 'empty' };
      }
      const scaled = scaleDrink(card.drink ?? { k: 'sip', n: 2 }, s.settings.night);
      const usedIds = resetUsed ? [card.id] : [...s.usedIds, card.id];

      return {
        ...s,
        rng: rng.state(),
        phase: 'resolve',
        spinSeq: s.spinSeq + 1,
        spinJitter: 0,
        target,
        pickedTarget: null,
        cardId: card.id,
        cardDrink: scaled,
        usedIds,
      };
    }

    case 'pickGlass': {
      if (mode !== 'roulette' || s.phase !== 'ready' || seat !== s.actor || !s.glasses) return null;
      if (s.glasses[a.index] !== 'closed') return null;

      const glasses = s.glasses.slice();
      if (a.index === s.loadedIndex) {
        glasses[a.index] = 'loaded';
        const drink = rouletteLoadedDrink(s.settings.night);
        return {
          ...s,
          phase: 'resolve',
          glasses,
          loadedGlass: a.index,
          cardDrink: drink,
          lastRoulette: { seat: s.actor, index: a.index, loaded: true, drink },
        };
      }

      glasses[a.index] = 'safe';
      const drink = a.water ? ({ k: 'water' } as Drink) : rouletteSafeDrink(s.settings.night);
      const drinks = s.drinks.slice();
      drinks[s.actor] = (drinks[s.actor] ?? 0) + drinkUnits(drink);

      return advanceTurn({
        ...s,
        glasses,
        drinks,
        lastRoulette: { seat: s.actor, index: a.index, loaded: false, drink },
      });
    }

    case 'pickTarget': {
      if (mode !== 'wheel' || s.phase !== 'resolve' || seat !== s.actor || s.landedIndex === null || !s.wheel) return null;
      const wedge = WEDGE_BY_ID.get(s.wheel[s.landedIndex]!);
      if (!wedge || wedge.kind !== 'pick' || s.pickedTarget !== null) return null;
      if (a.target < 0 || a.target >= s.n || s.gone[a.target]) return null;
      const live = liveSeats(s);
      if ((wedge.pickRule ?? 'other') === 'other' && live.length > 1 && a.target === s.actor) return null;
      return { ...s, pickedTarget: a.target };
    }

    case 'confirm': {
      if (s.phase !== 'resolve') return null;
      const waterSet = new Set((a.water ?? []).filter((i) => i >= 0 && i < s.n && !s.gone[i]));

      if (mode === 'wheel') {
        if (seat !== s.actor || s.landedIndex === null || !s.wheel) return null;
        const wedge = WEDGE_BY_ID.get(s.wheel[s.landedIndex]!);
        if (!wedge || wedge.kind === 'challenge') return null;
        if (wedge.kind === 'pick' && s.pickedTarget === null) return null;

        const drinks = s.drinks.slice();
        if (s.cardDrink && wedge.kind !== 'safe' && wedge.kind !== 'double') {
          const units = drinkUnits(s.cardDrink);
          for (const dSeat of wheelDrinkers(publicView(s))) {
            if (!waterSet.has(dSeat)) drinks[dSeat] = (drinks[dSeat] ?? 0) + units;
          }
        }
        return advanceTurn({ ...s, drinks });
      }

      if (mode === 'bottle') {
        if (seat !== s.target || !s.cardId) return null;
        const card = BOTTLE_BY_ID.get(s.cardId);
        if (!card || card.kind !== 'drink') return null;
        const drinks = s.drinks.slice();
        if (s.cardDrink && !waterSet.has(s.target)) {
          drinks[s.target] = (drinks[s.target] ?? 0) + drinkUnits(s.cardDrink);
        }
        return advanceTurn({ ...s, drinks });
      }

      // mode === 'roulette' (after hitting loaded glass)
      if (seat !== s.actor) return null;
      const drinks = s.drinks.slice();
      if (s.cardDrink && !waterSet.has(s.actor)) {
        drinks[s.actor] = (drinks[s.actor] ?? 0) + drinkUnits(s.cardDrink);
      }
      const rng = makeRng(s.rng);
      const ring = resetRouletteRing(rng);
      return advanceTurn({
        ...s,
        rng: rng.state(),
        drinks,
        glasses: ring.glasses,
        loadedIndex: ring.loadedIndex,
        loadedGlass: null,
      });
    }

    case 'done': {
      if (s.phase !== 'resolve') return null;
      if (mode === 'wheel') {
        if (seat !== s.actor || s.landedIndex === null || !s.wheel) return null;
        const wedge = WEDGE_BY_ID.get(s.wheel[s.landedIndex]!);
        if (!wedge || wedge.kind !== 'challenge') return null;
        return advanceTurn(s);
      }
      if (mode === 'bottle') {
        if (seat !== s.target || !s.cardId) return null;
        const card = BOTTLE_BY_ID.get(s.cardId);
        if (!card || card.kind === 'drink') return null;
        return advanceTurn(s);
      }
      return null;
    }

    case 'refuse': {
      if (s.phase !== 'resolve') return null;
      const waterSet = new Set((a.water ?? []).filter((i) => i >= 0 && i < s.n && !s.gone[i]));
      if (mode === 'wheel') {
        if (seat !== s.actor || s.landedIndex === null || !s.wheel) return null;
        const wedge = WEDGE_BY_ID.get(s.wheel[s.landedIndex]!);
        if (!wedge || wedge.kind !== 'challenge') return null;
        const drinks = s.drinks.slice();
        if (s.cardDrink && !waterSet.has(s.actor)) {
          drinks[s.actor] = (drinks[s.actor] ?? 0) + drinkUnits(s.cardDrink);
        }
        return advanceTurn({ ...s, drinks });
      }
      if (mode === 'bottle') {
        if (seat !== s.target || !s.cardId) return null;
        const card = BOTTLE_BY_ID.get(s.cardId);
        if (!card || card.kind === 'drink') return null;
        const drinks = s.drinks.slice();
        const units = s.cardDrink ? drinkUnits(s.cardDrink) : 0;
        if (!waterSet.has(s.target)) {
          drinks[s.target] = (drinks[s.target] ?? 0) + units;
        }
        if (card.bothOnRefuse && !s.gone[s.actor] && s.actor !== s.target && !waterSet.has(s.actor)) {
          drinks[s.actor] = (drinks[s.actor] ?? 0) + units;
        }
        return advanceTurn({ ...s, drinks });
      }
      return null;
    }

    case 'level': {
      const maxLevel = s.settings.night.level;
      const nextLevel = clampLevel(s.level + a.delta, maxLevel);
      if (nextLevel === s.level) return null;
      const base = scheduledLevel(s.round, s.settings.rounds, maxLevel, s.settings.ramp);
      let wheel = s.wheel;
      let rngState = s.rng;
      if (mode === 'wheel' && s.phase === 'ready') {
        const rng = makeRng(s.rng);
        wheel = drawWheel(s.settings.night, liveSeats(s).length, nextLevel, s.usedIds, rng);
        rngState = rng.state();
      }
      return {
        ...s,
        rng: rngState,
        level: nextLevel,
        levelOffset: nextLevel - base,
        wheel,
      };
    }

    case 'end': {
      return {
        ...s,
        phase: 'over',
        landedIndex: null,
        target: null,
        pickedTarget: null,
        cardId: null,
        cardDrink: null,
        loadedGlass: null,
        endReason: 'ended',
      };
    }
  }
}

export function leave(s: SpinState, seat: Seat, _now: number): SpinState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  let next: SpinState = { ...s, gone };
  if (s.phase === 'over') return next;

  const remaining = liveSeats(next);
  if (remaining.length < 2) {
    return {
      ...next,
      phase: 'over',
      landedIndex: null,
      target: null,
      pickedTarget: null,
      cardId: null,
      cardDrink: null,
      loadedGlass: null,
      endReason: 'left',
    };
  }

  const mode = s.settings.mode;

  if (mode === 'roulette') {
    if (seat === s.actor) {
      if (s.phase === 'resolve') {
        const rng = makeRng(next.rng);
        const ring = resetRouletteRing(rng);
        return advanceTurn({
          ...next,
          rng: rng.state(),
          glasses: ring.glasses,
          loadedIndex: ring.loadedIndex,
          loadedGlass: null,
        });
      }
      return advanceTurn(next);
    }
    return next;
  }

  if (mode === 'bottle') {
    if (s.phase === 'resolve' && seat === s.target) {
      return advanceTurn(next);
    }
    if (s.phase === 'ready' && seat === s.actor) {
      return advanceTurn(next);
    }
    return next;
  }

  // mode === 'wheel'
  if (seat === s.actor) {
    return advanceTurn(next);
  }
  if (next.phase === 'resolve') {
    if (next.pickedTarget === seat) {
      next = { ...next, pickedTarget: null };
    }
    if (next.target === seat) {
      const others = remaining.filter((i) => i !== next.actor);
      const rng = makeRng(next.rng);
      const target = others.length > 0 ? others[rng.int(others.length)]! : null;
      next = { ...next, rng: rng.state(), target };
    }
  }
  return next;
}

const MODE_LABELS: Record<SpinMode, string> = {
  wheel: 'Wheel',
  bottle: 'Bottle',
  roulette: 'Roulette',
};

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: SpinState, seat: Seat, _now: number): SpinState | null {
  if (s.phase === 'over') return null;
  if (seat !== (s.settings.mode === 'bottle' && s.phase === 'resolve' ? s.target : s.actor)) return null;
  if (s.settings.mode === 'roulette' && s.phase === 'resolve') {
    const rng = makeRng(s.rng);
    const ring = resetRouletteRing(rng);
    return advanceTurn({ ...s, rng: rng.state(), glasses: ring.glasses, loadedIndex: ring.loadedIndex, loadedGlass: null });
  }
  return advanceTurn(s);
}

export function summary(p: SpinPub): ViewSummary {
  const scores = p.drinks.slice();
  const drinks = p.drinks.slice();

  if (p.phase === 'over') {
    return { toAct: [], passTo: null, status: 'Game over', scores, drinks, outcome: outcome(p) };
  }

  const toAct =
    p.mode === 'bottle' && p.phase === 'resolve' && p.target !== null
      ? [p.target]
      : [p.actor];

  const roundText = p.rounds === 'endless' ? `Round ${p.round}` : `Round ${p.round} / ${p.rounds}`;
  const status = `${roundText} · ${MODE_LABELS[p.mode]} · ${LEVELS[p.level].label}`;
  return { toAct, passTo: null, status, scores, drinks, outcome: null };
}

function outcome(p: SpinPub): Outcome {
  return thirstiest(p.drinks);
}

export const engine: GameEngine<SpinState, SpinAction, SpinPub, SpinPriv, SpinSettings> = {
  init,
  parseAction,
  apply,
  publicView,
  privateView,
  parseView,
  summary,
  leave,
  skip,
};
