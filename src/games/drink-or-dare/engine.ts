import { seatTokens } from '../outcome';
import { eligible, pickPrompt } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, LEVELS, parseRules, type Level, type NightRules } from '../../drink/night';
import { makeRng } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
import { bool, isInt, isIntArray, isObj, isStr, pick } from '../util';
import { DARES, GROUPS, PROMPT_BY_ID, TRUTHS, type CardKind, type DoDPrompt } from './prompts';

// ---- settings ---------------------------------------------------------------------------------

export type RoundsOpt = 3 | 5 | 10 | 'endless';
export type CheersOpt = 0 | 8 | 12 | 20;

export interface DoDSettings {
  night: NightRules;
  rounds: RoundsOpt;
  ramp: boolean;
  cheersEvery: CheersOpt;
}

export const DEFAULT_SETTINGS: DoDSettings = {
  night: DEFAULT_RULES,
  rounds: 5,
  ramp: true,
  cheersEvery: 12,
};

export function parseSettings(x: unknown): DoDSettings {
  const o = isObj(x) ? x : {};
  return {
    night: parseRules(o.night),
    rounds: pick(o.rounds, [3, 5, 10, 'endless'] as const, DEFAULT_SETTINGS.rounds),
    ramp: bool(o.ramp, DEFAULT_SETTINGS.ramp),
    cheersEvery: pick(o.cheersEvery, [0, 8, 12, 20] as const, DEFAULT_SETTINGS.cheersEvery),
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

export type Phase = 'pick' | 'card' | 'event' | 'over';
export type EventKind = 'cheers' | 'water';
export type EndReason = 'rounds' | 'ended' | 'empty' | 'left';

export interface ActiveCard {
  id: string;
  kind: CardKind;
  level: Level;
  /** Random other live player chosen for `{b}` (null if none). */
  target: Seat | null;
  /** Scaled penalty/card drink. */
  drink: Drink;
}

/** What became of a finished card. */
export type How = 'done' | 'refused' | 'water' | 'group';

/** A finished card, kept so the wall can show it. */
export interface PastCard {
  id: string;
  kind: CardKind;
  seat: Seat;
  target: Seat | null;
  how: How;
}

/** How many finished cards everybody can still see on the wall. */
export const WALL_SIZE = 6;

export interface DoDState {
  n: number;
  rng: number;
  settings: DoDSettings;
  round: number;
  turnCount: number;
  actor: Seat;
  actedInRound: boolean[];
  phase: Phase;
  event: EventKind | null;
  level: Level;
  levelOffset: number;
  card: ActiveCard | null;
  usedIds: string[];
  drinks: number[];
  completed: number[];
  refused: number[];
  /** Drinks taken by type (units are in `drinks`), and drinks swapped for water. */
  shots: number[];
  finishes: number[];
  waters: number[];
  /** The latest finished cards, oldest first. */
  wall: PastCard[];
  /** Each player's boldest finished card: dares before truths, then the higher level, then the later one. */
  best: (PastCard | null)[];
  gone: boolean[];
  endReason: EndReason | null;
}

export type DoDAction =
  | { t: 'choose'; kind: 'truth' | 'dare' | 'random' }
  | { t: 'done' }
  | { t: 'refuse'; water?: boolean }
  | { t: 'group'; drank: Seat[]; water?: Seat[] }
  | { t: 'cheers'; water?: Seat[] }
  | { t: 'level'; delta: 1 | -1 }
  | { t: 'end' };

function parseSeatList(x: unknown): Seat[] | null {
  if (x === undefined) return [];
  if (!isIntArray(x, null, 0, 15) || x.length > 16) return null;
  return [...new Set(x)];
}

export function parseAction(x: unknown): DoDAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'choose':
      return x.kind === 'truth' || x.kind === 'dare' || x.kind === 'random' ? { t: 'choose', kind: x.kind } : null;
    case 'done':
    case 'end':
      return { t: x.t };
    case 'refuse':
      if (x.water !== undefined && typeof x.water !== 'boolean') return null;
      return x.water ? { t: 'refuse', water: true } : { t: 'refuse' };
    case 'group': {
      const drank = parseSeatList(x.drank);
      const water = parseSeatList(x.water);
      if (!Array.isArray(x.drank) || drank === null || water === null) return null;
      return { t: 'group', drank, water };
    }
    case 'cheers': {
      const water = parseSeatList(x.water);
      if (water === null) return null;
      return { t: 'cheers', water };
    }
    case 'level':
      return x.delta === 1 || x.delta === -1 ? { t: 'level', delta: x.delta } : null;
    default:
      return null;
  }
}

// ---- views ------------------------------------------------------------------------------------

export interface DoDPub {
  n: number;
  round: number;
  rounds: RoundsOpt;
  turnCount: number;
  actor: Seat;
  phase: Phase;
  event: EventKind | null;
  level: Level;
  maxLevel: Level;
  card: ActiveCard | null;
  drinks: number[];
  completed: number[];
  refused: number[];
  /** Drinks taken by type (units are in `drinks`), and drinks swapped for water. */
  shots: number[];
  finishes: number[];
  waters: number[];
  /** The latest finished cards, oldest first. */
  wall: PastCard[];
  /** Each player's boldest finished card: dares before truths, then the higher level, then the later one. */
  best: (PastCard | null)[];
  gone: boolean[];
  endReason: EndReason | null;
}

export type DoDPriv = null;
export type DoDView = PartyView<DoDPub, DoDPriv>;

export function publicView(s: DoDState): DoDPub {
  return {
    n: s.n,
    round: s.round,
    rounds: s.settings.rounds,
    turnCount: s.turnCount,
    actor: s.actor,
    phase: s.phase,
    event: s.event,
    level: s.level,
    maxLevel: s.settings.night.level,
    card: s.card,
    drinks: s.drinks.slice(),
    completed: s.completed.slice(),
    refused: s.refused.slice(),
    shots: s.shots.slice(),
    finishes: s.finishes.slice(),
    waters: s.waters.slice(),
    wall: s.wall.slice(),
    best: s.best.slice(),
    gone: s.gone.slice(),
    endReason: s.endReason,
  };
}

export function privateView(): DoDPriv {
  return null;
}

const PHASES: readonly Phase[] = ['pick', 'card', 'event', 'over'];
const CARD_KINDS: readonly CardKind[] = ['truth', 'dare', 'group'];
const END_REASONS: readonly EndReason[] = ['rounds', 'ended', 'empty', 'left'];
const HOWS: readonly How[] = ['done', 'refused', 'water', 'group'];

function parsePast(x: unknown, n: number): PastCard | null {
  if (!isObj(x) || !isStr(x.id, 64) || !PROMPT_BY_ID.has(x.id)) return null;
  if (!CARD_KINDS.includes(x.kind as CardKind) || !HOWS.includes(x.how as How)) return null;
  if (!isInt(x.seat, 0, n - 1) || !(x.target === null || isInt(x.target, 0, n - 1))) return null;
  return { id: x.id, kind: x.kind as CardKind, seat: x.seat, target: x.target as Seat | null, how: x.how as How };
}

export function parseView(x: unknown): DoDView | null {
  if (!isObj(x) || !isObj(x.pub)) return null;
  if (x.priv !== null && x.priv !== undefined) return null;
  const p = x.pub;
  if (!isInt(p.n, 2, 16)) return null;
  const n = p.n;
  if (!isInt(p.round, 1, 100_000)) return null;
  if (p.rounds !== 3 && p.rounds !== 5 && p.rounds !== 10 && p.rounds !== 'endless') return null;
  if (!isInt(p.turnCount, 0, 1_000_000)) return null;
  if (!isInt(p.actor, 0, n - 1)) return null;
  if (!PHASES.includes(p.phase as Phase)) return null;
  if (!(p.event === null || p.event === 'cheers' || p.event === 'water')) return null;
  if (!isInt(p.maxLevel, 1, 4) || !isInt(p.level, 1, p.maxLevel)) return null;

  let card: ActiveCard | null = null;
  if (p.card !== null) {
    const c = p.card;
    if (!isObj(c) || !isStr(c.id, 64) || !PROMPT_BY_ID.has(c.id)) return null;
    if (!CARD_KINDS.includes(c.kind as CardKind)) return null;
    if (!isInt(c.level, 1, p.maxLevel)) return null;
    if (!(c.target === null || isInt(c.target, 0, n - 1))) return null;
    const drink = parseDrink(c.drink);
    if (!drink) return null;
    card = {
      id: c.id,
      kind: c.kind as CardKind,
      level: c.level as Level,
      target: c.target as Seat | null,
      drink,
    };
  }

  if (!isIntArray(p.drinks, n, 0, 100_000)) return null;
  if (!isIntArray(p.completed, n, 0, 100_000)) return null;
  if (!isIntArray(p.refused, n, 0, 100_000)) return null;
  if (!isIntArray(p.shots, n, 0, 100_000) || !isIntArray(p.finishes, n, 0, 100_000) || !isIntArray(p.waters, n, 0, 100_000)) return null;
  if (!Array.isArray(p.wall) || p.wall.length > WALL_SIZE || !Array.isArray(p.best) || p.best.length !== n) return null;
  const wall: PastCard[] = [];
  for (const w of p.wall) {
    const c = parsePast(w, n);
    if (!c) return null;
    wall.push(c);
  }
  const best: (PastCard | null)[] = [];
  for (const b of p.best) {
    const c = b === null ? null : parsePast(b, n);
    if (b !== null && !c) return null;
    best.push(c);
  }
  if (!Array.isArray(p.gone) || p.gone.length !== n || !p.gone.every((v) => typeof v === 'boolean')) return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;

  return {
    pub: {
      n,
      round: p.round,
      rounds: p.rounds,
      turnCount: p.turnCount,
      actor: p.actor,
      phase: p.phase as Phase,
      event: p.event as EventKind | null,
      level: p.level as Level,
      maxLevel: p.maxLevel as Level,
      card,
      drinks: p.drinks,
      completed: p.completed,
      refused: p.refused,
      shots: p.shots,
      finishes: p.finishes,
      waters: p.waters,
      wall,
      best,
      gone: p.gone,
      endReason: p.endReason as EndReason | null,
    },
    priv: null,
  };
}

// ---- deck drawing -----------------------------------------------------------------------------

/**
 * Draw a card at `targetLevel` or below. Once every such card has been used the deck is recycled: the oldest half
 * comes back first, so nothing repeats soon. Cards above the level are used only if there is nothing at all below.
 */
function drawFromDeck(
  deck: readonly DoDPrompt[],
  rules: NightRules,
  players: number,
  targetLevel: Level,
  usedIds: readonly string[],
  rng: ReturnType<typeof makeRng>,
): DoDPrompt | undefined {
  const at = (l: number) => eligible(deck, rules, { level: l as Level, minLevel: l as Level, players });
  for (let l: number = targetLevel; l >= 1; l--) {
    const picked = pickPrompt(rng, at(l), usedIds);
    if (picked) return picked;
  }
  let pool = eligible(deck, rules, { level: targetLevel, players });
  for (let l = targetLevel + 1; pool.length === 0 && l <= rules.level; l++) pool = at(l);
  if (pool.length === 0) return undefined;
  const age = new Map(usedIds.map((id, i) => [id, i]));
  const oldest = pool.slice().sort((a, b) => (age.get(a.id) ?? -1) - (age.get(b.id) ?? -1));
  return pickPrompt(rng, oldest.slice(0, Math.ceil(oldest.length / 2)));
}

// ---- helpers ----------------------------------------------------------------------------------

const liveSeats = (s: DoDState): Seat[] => Array.from({ length: s.n }, (_, i) => i).filter((i) => !s.gone[i]);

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

/** `seat` takes `drink`, or water instead (counted, but worth nothing). */
function take(s: DoDState, seat: Seat, drink: Drink, water: boolean): DoDState {
  const plus = (a: number[], by = 1) => a.map((v, i) => (i === seat ? v + by : v));
  if (water) return { ...s, waters: plus(s.waters) };
  return {
    ...s,
    drinks: plus(s.drinks, drinkUnits(drink)),
    shots: drink.k === 'shot' ? plus(s.shots) : s.shots,
    finishes: drink.k === 'finish' ? plus(s.finishes) : s.finishes,
  };
}

/** Paste the finished card on the wall, and remember it if it is the actor's boldest so far. */
function finishCard(s: DoDState, how: How): DoDState {
  const c = s.card!;
  const past: PastCard = { id: c.id, kind: c.kind, seat: s.actor, target: c.target, how };
  const rank = (p: PastCard) => (p.kind === 'dare' ? 10 : 0) + (PROMPT_BY_ID.get(p.id)?.level ?? 0);
  const old = s.best[s.actor] ?? null;
  const best = how === 'done' && (!old || rank(past) >= rank(old)) ? s.best.map((b, i) => (i === s.actor ? past : b)) : s.best;
  return { ...s, wall: [...s.wall, past].slice(-WALL_SIZE), best };
}

function advanceTurn(s: DoDState): DoDState {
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
        event: null,
        card: null,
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
        event: null,
        card: null,
        endReason: 'left',
      };
    }
  }

  const maxLevel = s.settings.night.level;
  const base = scheduledLevel(nextRound, s.settings.rounds, maxLevel, s.settings.ramp);
  const level = clampLevel(base + s.levelOffset, maxLevel);

  let phase: Phase = 'pick';
  let event: EventKind | null = null;
  if (s.settings.night.water && nextTurnCount > 0 && nextTurnCount % 20 === 0) {
    phase = 'event';
    event = 'water';
  } else if (s.settings.cheersEvery > 0 && nextTurnCount > 0 && nextTurnCount % s.settings.cheersEvery === 0) {
    phase = 'event';
    event = 'cheers';
  }

  return {
    ...s,
    round: nextRound,
    turnCount: nextTurnCount,
    actor: nextActor,
    actedInRound: nextActed,
    phase,
    event,
    level,
    card: null,
  };
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: DoDSettings, seed: number, _now: number, _mode: PlayMode = 'online'): DoDState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const actor = n > 0 ? rng.int(n) : 0;
  const level = scheduledLevel(1, settings.rounds, settings.night.level, settings.ramp);
  return {
    n,
    rng: rng.state(),
    settings,
    round: 1,
    turnCount: 0,
    actor,
    actedInRound: Array<boolean>(n).fill(false),
    phase: 'pick',
    event: null,
    level,
    levelOffset: 0,
    card: null,
    usedIds: [],
    drinks: Array<number>(n).fill(0),
    completed: Array<number>(n).fill(0),
    refused: Array<number>(n).fill(0),
    shots: Array<number>(n).fill(0),
    finishes: Array<number>(n).fill(0),
    waters: Array<number>(n).fill(0),
    wall: [],
    best: Array<PastCard | null>(n).fill(null),
    gone: Array<boolean>(n).fill(false),
    endReason: null,
  };
}

export function apply(s: DoDState, seat: Seat, a: DoDAction, _now: number): DoDState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;

  switch (a.t) {
    case 'choose': {
      if (s.phase !== 'pick' || seat !== s.actor) return null;
      const rng = makeRng(s.rng);
      const live = liveSeats(s);
      let decks: (readonly DoDPrompt[])[];
      if (a.kind === 'truth') {
        decks = [TRUTHS, DARES, GROUPS]; // the others only if no truth is allowed tonight
      } else if (a.kind === 'dare') {
        decks = [DARES, TRUTHS, GROUPS];
      } else {
        const roll = rng.int(10);
        if (roll < 4) decks = [TRUTHS, DARES, GROUPS];
        else if (roll < 8) decks = [DARES, TRUTHS, GROUPS];
        else decks = [GROUPS, TRUTHS, DARES];
      }

      let drawn: DoDPrompt | undefined;
      for (const dk of decks) {
        drawn = drawFromDeck(dk, s.settings.night, live.length, s.level, s.usedIds, rng);
        if (drawn) break;
      }
      if (!drawn) {
        return { ...s, rng: rng.state(), phase: 'over', card: null, event: null, endReason: 'empty' };
      }

      const others = live.filter((i) => i !== s.actor);
      const target = others.length > 0 ? others[rng.int(others.length)]! : null;
      const baseDrink: Drink = drawn.drink ?? (drawn.kind === 'truth' ? { k: 'sip', n: 2 } : drawn.kind === 'dare' ? { k: 'sip', n: 3 } : { k: 'sip', n: 2 });
      const scaled = scaleDrink(baseDrink, s.settings.night);

      return {
        ...s,
        rng: rng.state(),
        phase: 'card',
        card: {
          id: drawn.id,
          kind: drawn.kind,
          level: drawn.level,
          target,
          drink: scaled,
        },
        usedIds: [...s.usedIds.filter((id) => id !== drawn.id), drawn.id],
      };
    }

    case 'done': {
      if (s.phase !== 'card' || !s.card || s.card.kind === 'group' || seat !== s.actor) return null;
      const completed = s.completed.slice();
      completed[s.actor]!++;
      return advanceTurn(finishCard({ ...s, completed }, 'done'));
    }

    case 'refuse': {
      if (s.phase !== 'card' || !s.card || s.card.kind === 'group' || seat !== s.actor) return null;
      const refused = s.refused.slice();
      refused[s.actor]!++;
      return advanceTurn(finishCard(take({ ...s, refused }, seat, s.card.drink, !!a.water), a.water ? 'water' : 'refused'));
    }

    case 'group': {
      if (s.phase !== 'card' || !s.card || s.card.kind !== 'group' || seat !== s.actor) return null;
      const waterSet = new Set((a.water ?? []).filter((i) => i >= 0 && i < s.n && !s.gone[i]));
      let next = s;
      for (const dSeat of new Set(a.drank)) {
        if (dSeat < 0 || dSeat >= s.n || s.gone[dSeat]) return null;
        next = take(next, dSeat, s.card.drink, waterSet.has(dSeat));
      }
      return advanceTurn(finishCard(next, 'group'));
    }

    case 'cheers': {
      if (s.phase !== 'event' || seat !== s.actor) return null;
      let next = s;
      if (s.event === 'cheers') {
        const drink = scaleDrink({ k: 'sip', n: 1 }, s.settings.night);
        const water = new Set(a.water ?? []);
        for (const i of liveSeats(s)) next = take(next, i, drink, water.has(i));
      }
      return { ...next, phase: 'pick', event: null };
    }

    case 'level': {
      const maxLevel = s.settings.night.level;
      const nextLevel = clampLevel(s.level + a.delta, maxLevel);
      if (nextLevel === s.level) return null;
      const base = scheduledLevel(s.round, s.settings.rounds, maxLevel, s.settings.ramp);
      return {
        ...s,
        level: nextLevel,
        levelOffset: nextLevel - base,
      };
    }

    case 'end': {
      return { ...s, phase: 'over', card: null, event: null, endReason: 'ended' };
    }
  }
}

export function leave(s: DoDState, seat: Seat, _now: number): DoDState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  let next: DoDState = { ...s, gone };
  if (s.phase === 'over') return next;

  const remaining = liveSeats(next);
  if (remaining.length < 2) {
    return { ...next, phase: 'over', card: null, event: null, endReason: 'left' };
  }

  if (seat === s.actor) {
    return advanceTurn(next);
  }

  // If the current card targeted the vanished seat for {b}, pick another live player != actor.
  if (next.card && next.card.target === seat) {
    const others = remaining.filter((i) => i !== next.actor);
    const rng = makeRng(next.rng);
    const target = others.length > 0 ? others[rng.int(others.length)]! : null;
    next = {
      ...next,
      rng: rng.state(),
      card: { ...next.card, target },
    };
  }
  return next;
}

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: DoDState, seat: Seat, _now: number): DoDState | null {
  if (s.phase === 'over' || seat !== s.actor) return null;
  // An event card sits before the actor's own turn: clear it, their turn follows.
  return s.phase === 'event' ? { ...s, phase: 'pick', event: null } : advanceTurn(s);
}

export function summary(p: DoDPub): ViewSummary {
  const scores = p.drinks.slice();
  const drinks = p.drinks.slice();
  const counts = { shots: p.shots.slice(), finishes: p.finishes.slice(), waters: p.waters.slice() };

  if (p.phase === 'over') {
    return { toAct: [], passTo: null, status: 'Game over', scores, drinks, counts, outcome: outcome(p) };
  }

  const roundText = p.rounds === 'endless' ? `Round ${p.round}` : `Round ${p.round} / ${p.rounds}`;
  const status = `${roundText} · ${LEVELS[p.level].label}`;
  return { toAct: [p.actor], passTo: null, status, scores, drinks, counts, outcome: null };
}

export interface Honours {
  /** Most cards done (fewest torn breaks a tie). */
  headliners: Seat[];
  /** Tore up the most posters. */
  shredders: Seat[];
  /** Did every card they drew. */
  clean: Seat[];
}

export function honours(p: Pick<DoDPub, 'completed' | 'refused' | 'gone'>): Honours {
  const live = p.completed.map((_, i) => i).filter((i) => !p.gone[i]);
  const done = (i: Seat) => p.completed[i] ?? 0;
  const torn = (i: Seat) => p.refused[i] ?? 0;
  const most = Math.max(0, ...live.map(done));
  const tops = most > 0 ? live.filter((i) => done(i) === most) : [];
  const fewest = Math.min(...tops.map(torn));
  const mostTorn = Math.max(0, ...live.map(torn));
  return {
    headliners: tops.filter((i) => torn(i) === fewest),
    shredders: mostTorn > 0 ? live.filter((i) => torn(i) === mostTorn) : [],
    clean: live.filter((i) => done(i) > 0 && torn(i) === 0),
  };
}

function outcome(p: DoDPub): Outcome {
  const { headliners } = honours(p);
  const title = p.endReason === 'left' ? 'The crew split up' : 'The wall is full!';
  if (headliners.length === 0) return { winners: [], title, text: 'Nobody finished a single card.' };
  const n = p.completed[headliners[0]!]!;
  // With half the table tied there is no headliner to name.
  if (headliners.length > 3) return { winners: [], title, text: `${headliners.length} players share top billing with ${n} done.` };
  return { winners: [], title, text: `${headliners.length > 1 ? 'Headliners' : 'Headliner'}: ${seatTokens(headliners)} (${n} done)` };
}

export const engine: GameEngine<DoDState, DoDAction, DoDPub, DoDPriv, DoDSettings> = {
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
