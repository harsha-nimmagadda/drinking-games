import { seatToken, seatTokens } from '../outcome';
import { eligible, pickPrompt } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, parseRules, type NightRules } from '../../drink/night';
import { makeRng } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
import { cleanText, isInt, isIntArray, isObj, isStr, pick } from '../util';
import { DARE_BY_ID, DARES } from './prompts';

// ---- settings ---------------------------------------------------------------------------------

export type RoundsOpt = 5 | 10 | 20 | 'endless';
export type RuleSet = 'classic' | 'hardcore';

export interface SipSettings {
  night: NightRules;
  rounds: RoundsOpt;
  ruleSet: RuleSet;
}

export const DEFAULT_SETTINGS: SipSettings = { night: DEFAULT_RULES, rounds: 10, ruleSet: 'classic' };

export function parseSettings(x: unknown): SipSettings {
  const o = isObj(x) ? x : {};
  return {
    night: parseRules(o.night),
    rounds: pick(o.rounds, [5, 10, 20, 'endless'] as const, DEFAULT_SETTINGS.rounds),
    ruleSet: pick(o.ruleSet, ['classic', 'hardcore'] as const, DEFAULT_SETTINGS.ruleSet),
  };
}

/** Longest run of rolls one player can chain in a single turn (keeps every turn finite). */
export const MAX_STREAK = 4;
/** Longest rule text. */
export const RULE_MAX = 80;
/** Most active rules kept (the oldest drops off). */
export const MAX_RULES = 8;

// ---- types ------------------------------------------------------------------------------------

export type Phase = 'boss' | 'roll' | 'result' | 'pick' | 'over';
export type EndReason = 'rounds' | 'ended' | 'left';
export type EffectId =
  | 'crown' // boss found
  | 'miss' // boss roll without a 3
  | 'three' // boss drinks for 3s
  | 'coup' // 1+2: roller takes the crown
  | 'keep' // 1+2 by the Boss: the crown stays where it is
  | 'seven'
  | 'eleven'
  | 'nine' // announcement, the roller decides (pending social)
  | 'social'
  | 'point'
  | 'double' // announcement, roller hands out the pips (pending handout)
  | 'handout'
  | 'snake' // announcement, roller makes a rule or draws a dare (pending snake)
  | 'rule'
  | 'dare'
  | 'dareDrink'
  | 'high'
  | 'dud'
  | 'tired';

export const EFFECT_IDS: readonly EffectId[] = [
  'crown', 'miss', 'three', 'coup', 'keep', 'seven', 'eleven', 'nine', 'social', 'point', 'double', 'handout', 'snake',
  'rule', 'dare', 'dareDrink', 'high', 'dud', 'tired',
];

export interface Effect {
  id: EffectId;
  who: Seat[];
  drink: Drink | null;
  /** Free text (a rule, a dare id) or a number (pip value) depending on `id`. */
  note?: string;
  n?: number;
}

export type Pending =
  | { k: 'social' }
  | { k: 'handout'; total: number }
  | { k: 'snake'; dare: boolean }
  | { k: 'dare'; id: string; target: Seat | null; drink: Drink };

export interface LastRoll {
  roller: Seat;
  dice: [number, number];
  effects: Effect[];
  /** Effects before this index have been drunk (counted). */
  committed: number;
  kind: 'boss' | 'turn';
  /** True when the turn passes on after this roll resolves. */
  end: boolean;
}

/** Counts for the end titles and the night tally (index = seat). */
export interface Stats {
  /** Turns that ended with this player as the Boss. */
  reign: number[];
  coups: number[];
  /** Sips handed out or pointed at others. */
  given: number[];
  duds: number[];
  /** Most rolls in one turn. */
  hot: number[];
  rules: number[];
  shots: number[];
  waters: number[];
}
const STAT_KEYS: readonly (keyof Stats)[] = ['reign', 'coups', 'given', 'duds', 'hot', 'rules', 'shots', 'waters'];
const bump = (st: Stats, key: keyof Stats, seat: Seat, by = 1): Stats => ({ ...st, [key]: st[key].map((v, i) => (i === seat ? v + by : v)) });

export interface SipState {
  n: number;
  rng: number;
  settings: SipSettings;
  round: number;
  turnCount: number;
  rolls: number;
  actor: Seat;
  actedInRound: boolean[];
  phase: Phase;
  boss: Seat | null;
  bossRolls: number;
  bestSeat: number;
  bestSum: number;
  /** Who was due to roll when a Boss hunt started mid-game (-1: the match is just starting). */
  resume: number;
  streak: number;
  last: LastRoll | null;
  pending: Pending | null;
  rules: string[];
  usedDares: string[];
  /** Drinkers of the current roll who take water instead. */
  water: Seat[];
  drinks: number[];
  stats: Stats;
  gone: boolean[];
  endReason: EndReason | null;
}

export type SipAction =
  | { t: 'roll' }
  | { t: 'ok' }
  /** Any drinker, for themselves: water instead of the drink on the table. */
  | { t: 'water'; on: boolean }
  | { t: 'social' }
  | { t: 'point'; to: Seat }
  | { t: 'handout'; give: number[] }
  | { t: 'rule'; text: string }
  | { t: 'dare' }
  | { t: 'dareDone' }
  | { t: 'dareDrink' }
  | { t: 'end' };

// ---- pure rules -------------------------------------------------------------------------------

const mult = (st: SipSettings): number => (st.ruleSet === 'hardcore' ? 2 : 1);

/** A sip amount for the rule set and the night's pace (Hardcore doubles, pace scales, max 20). */
export function sips(base: number, st: SipSettings): Drink {
  return scaleDrink({ k: 'sip', n: Math.max(1, Math.min(20, base * mult(st))) }, st.night);
}

export interface RollCtx {
  roller: Seat;
  boss: Seat | null;
  /** Live neighbours of the roller (null if alone). */
  left: Seat | null;
  right: Seat | null;
  live: Seat[];
  settings: SipSettings;
  /** A dare card can be drawn right now (Dirty level and something eligible). */
  dareOk: boolean;
}

/**
 * The rules, as one table: which effects a roll of (a, b) causes. Immediate drinks come back as effects, the
 * roller's decisions (Social, hand-out, snake eyes) come back as `pending`. An empty list is a Dud.
 *
 *  - every 3 on a die: the Boss drinks 1 (3+3: 2, or a shot in Hardcore with shots on)
 *  - 1+2: coup, the roller takes the crown (a Boss who rolls it just keeps it)
 *  - sum 7: left neighbour drinks 2. Sum 11: right neighbour drinks 2
 *  - sum 9: the roller picks Social (everyone 1) or Point (one player 2)
 *  - doubles 2..6: the roller hands out the pip value; 1+1 Snake eyes: a new rule (or at Dirty a dare card)
 *  - 5+6: High roller, the roller drinks 1
 *  - anything else: Dud, the roller drinks 1 (added by the caller)
 */
export function resolveRoll(a: number, b: number, c: RollCtx): { effects: Effect[]; pending: Pending | null } {
  const st = c.settings;
  const effects: Effect[] = [];
  let pending: Pending | null = null;
  const sum = a + b;

  const threes = (a === 3 ? 1 : 0) + (b === 3 ? 1 : 0);
  if (threes > 0 && c.boss !== null) {
    const shot = threes === 2 && st.ruleSet === 'hardcore' && st.night.shots;
    effects.push({ id: 'three', who: [c.boss], drink: shot ? scaleDrink({ k: 'shot' }, st.night) : sips(threes, st) });
  }
  if (sum === 3) effects.push({ id: c.roller === c.boss ? 'keep' : 'coup', who: [c.roller], drink: null });
  if (sum === 7 && c.left !== null) effects.push({ id: 'seven', who: [c.left], drink: sips(2, st) });
  if (sum === 11 && c.right !== null) effects.push({ id: 'eleven', who: [c.right], drink: sips(2, st) });
  if (sum === 9) {
    effects.push({ id: 'nine', who: [c.roller], drink: null });
    pending = { k: 'social' };
  }
  if (a === b) {
    if (a === 1) {
      effects.push({ id: 'snake', who: [c.roller], drink: null });
      pending = { k: 'snake', dare: c.dareOk };
    } else {
      const total = (sips(a, st) as { k: 'sip'; n: number }).n;
      effects.push({ id: 'double', who: [c.roller], drink: null, n: a });
      pending = { k: 'handout', total };
    }
  }
  if (sum === 11) effects.push({ id: 'high', who: [c.roller], drink: sips(1, st) });
  return { effects, pending };
}

/** Live neighbour of `seat` going `dir` (-1 = left, +1 = right) around the table, or null if nobody else is live. */
export function neighbour(n: number, gone: readonly boolean[], seat: Seat, dir: 1 | -1): Seat | null {
  for (let k = 1; k < n; k++) {
    const i = (((seat + dir * k) % n) + n) % n;
    if (!gone[i]) return i;
  }
  return null;
}

/** Validate a hand-out: right length, whole non-negative numbers, none to the roller or to a vanished seat, exact total. */
export function validHandout(give: readonly number[], total: number, roller: Seat, gone: readonly boolean[]): boolean {
  if (give.length !== gone.length) return false;
  let sum = 0;
  for (let i = 0; i < give.length; i++) {
    const g = give[i]!;
    if (!Number.isInteger(g) || g < 0 || g > total) return false;
    if (g > 0 && (i === roller || gone[i])) return false;
    sum += g;
  }
  return sum === total;
}

// ---- actions / views --------------------------------------------------------------------------

export function parseAction(x: unknown): SipAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'roll':
    case 'ok':
    case 'social':
    case 'dare':
    case 'dareDone':
    case 'dareDrink':
    case 'end':
      return { t: x.t };
    case 'water':
      return typeof x.on === 'boolean' ? { t: 'water', on: x.on } : null;
    case 'point':
      return isInt(x.to, 0, 15) ? { t: 'point', to: x.to } : null;
    case 'handout':
      return isIntArray(x.give, null, 0, 20) && x.give.length >= 2 && x.give.length <= 16 ? { t: 'handout', give: x.give.slice() } : null;
    case 'rule': {
      const text = cleanText(x.text, RULE_MAX);
      return text ? { t: 'rule', text } : null;
    }
    default:
      return null;
  }
}

export interface SipPub {
  n: number;
  round: number;
  rounds: RoundsOpt;
  ruleSet: RuleSet;
  turnCount: number;
  rolls: number;
  actor: Seat;
  phase: Phase;
  boss: Seat | null;
  streak: number;
  last: LastRoll | null;
  pending: Pending | null;
  rules: string[];
  water: Seat[];
  drinks: number[];
  stats: Stats;
  gone: boolean[];
  endReason: EndReason | null;
}

export type SipPriv = null;
export type SipView = PartyView<SipPub, SipPriv>;

export function publicView(s: SipState): SipPub {
  return {
    n: s.n,
    round: s.round,
    rounds: s.settings.rounds,
    ruleSet: s.settings.ruleSet,
    turnCount: s.turnCount,
    rolls: s.rolls,
    actor: s.actor,
    phase: s.phase,
    boss: s.boss,
    streak: s.streak,
    last: s.last,
    pending: s.pending,
    rules: s.rules.slice(),
    water: s.water.slice(),
    stats: s.stats,
    drinks: s.drinks.slice(),
    gone: s.gone.slice(),
    endReason: s.endReason,
  };
}

export function privateView(): SipPriv {
  return null;
}

const PHASES: readonly Phase[] = ['boss', 'roll', 'result', 'pick', 'over'];
const END_REASONS: readonly EndReason[] = ['rounds', 'ended', 'left'];

function parseEffect(x: unknown, n: number): Effect | null {
  if (!isObj(x) || !EFFECT_IDS.includes(x.id as EffectId)) return null;
  if (!isIntArray(x.who, null, 0, n - 1) || x.who.length > 16) return null;
  const drink = x.drink === null ? null : parseDrink(x.drink);
  if (x.drink !== null && !drink) return null;
  const e: Effect = { id: x.id as EffectId, who: x.who.slice(), drink };
  if (x.note !== undefined) {
    if (!isStr(x.note, 120)) return null;
    e.note = x.note;
  }
  if (x.n !== undefined) {
    if (!isInt(x.n, 0, 20)) return null;
    e.n = x.n;
  }
  return e;
}

function parsePending(x: unknown, n: number): Pending | null | undefined {
  if (x === null) return null;
  if (!isObj(x)) return undefined;
  switch (x.k) {
    case 'social':
      return { k: 'social' };
    case 'handout':
      return isInt(x.total, 1, 20) ? { k: 'handout', total: x.total } : undefined;
    case 'snake':
      return typeof x.dare === 'boolean' ? { k: 'snake', dare: x.dare } : undefined;
    case 'dare': {
      const drink = parseDrink(x.drink);
      if (!isStr(x.id, 32) || !DARE_BY_ID.has(x.id) || !drink) return undefined;
      if (!(x.target === null || isInt(x.target, 0, n - 1))) return undefined;
      return { k: 'dare', id: x.id, target: x.target, drink };
    }
    default:
      return undefined;
  }
}

export function parseView(x: unknown): SipView | null {
  if (!isObj(x) || !isObj(x.pub)) return null;
  if (x.priv !== null && x.priv !== undefined) return null;
  const p = x.pub;
  if (!isInt(p.n, 2, 16)) return null;
  const n = p.n;
  if (!isInt(p.round, 1, 100_000)) return null;
  if (p.rounds !== 5 && p.rounds !== 10 && p.rounds !== 20 && p.rounds !== 'endless') return null;
  if (p.ruleSet !== 'classic' && p.ruleSet !== 'hardcore') return null;
  if (!isInt(p.turnCount, 0, 1_000_000) || !isInt(p.rolls, 0, 10_000_000)) return null;
  if (!isInt(p.actor, 0, n - 1)) return null;
  if (!PHASES.includes(p.phase as Phase)) return null;
  if (!(p.boss === null || isInt(p.boss, 0, n - 1))) return null;
  if (!isInt(p.streak, 0, MAX_STREAK)) return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;

  let last: LastRoll | null = null;
  if (p.last !== null) {
    const l = p.last;
    if (!isObj(l) || !isInt(l.roller, 0, n - 1)) return null;
    if (!Array.isArray(l.dice) || l.dice.length !== 2 || !l.dice.every((d) => isInt(d, 1, 6))) return null;
    if (!Array.isArray(l.effects) || l.effects.length > 24) return null;
    const effects: Effect[] = [];
    for (const e of l.effects) {
      const pe = parseEffect(e, n);
      if (!pe) return null;
      effects.push(pe);
    }
    if (!isInt(l.committed, 0, effects.length)) return null;
    if (l.kind !== 'boss' && l.kind !== 'turn') return null;
    if (typeof l.end !== 'boolean') return null;
    last = { roller: l.roller, dice: [l.dice[0] as number, l.dice[1] as number], effects, committed: l.committed, kind: l.kind, end: l.end };
  }
  const pending = parsePending(p.pending, n);
  if (pending === undefined) return null;

  if (!Array.isArray(p.rules) || p.rules.length > MAX_RULES || !p.rules.every((r) => isStr(r, RULE_MAX * 2))) return null;
  if (!isIntArray(p.drinks, n, 0, 1_000_000)) return null;
  if (!isIntArray(p.water, null, 0, n - 1) || p.water.length > n) return null;
  const st = p.stats;
  if (!isObj(st) || !STAT_KEYS.every((k) => isIntArray(st[k], n, 0, 1_000_000))) return null;
  if (!Array.isArray(p.gone) || p.gone.length !== n || !p.gone.every((v) => typeof v === 'boolean')) return null;

  return {
    pub: {
      n,
      round: p.round,
      rounds: p.rounds,
      ruleSet: p.ruleSet,
      turnCount: p.turnCount,
      rolls: p.rolls,
      actor: p.actor,
      phase: p.phase as Phase,
      boss: p.boss as Seat | null,
      streak: p.streak,
      last,
      pending,
      rules: p.rules as string[],
      water: p.water,
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, st[k]])) as unknown as Stats,
      drinks: p.drinks,
      gone: p.gone,
      endReason: p.endReason as EndReason | null,
    },
    priv: null,
  };
}

// ---- helpers ----------------------------------------------------------------------------------

const liveSeats = (s: SipState): Seat[] => Array.from({ length: s.n }, (_, i) => i).filter((i) => !s.gone[i]);

function nextLive(s: SipState, from: Seat): Seat {
  return neighbour(s.n, s.gone, from, 1) ?? from;
}

function nextSeatInRound(n: number, from: Seat, gone: readonly boolean[], acted: readonly boolean[]): Seat | null {
  for (let k = 1; k <= n; k++) {
    const idx = (from + k) % n;
    if (!gone[idx] && !acted[idx]) return idx;
  }
  return null;
}

/** Boss search state reset (start of the match, or after the Boss left). */
function bossHunt(s: SipState, actor: Seat, resume: number): SipState {
  return { ...s, phase: 'boss', actor, resume, bossRolls: 0, bestSeat: -1, bestSum: 0, streak: 0, pending: null, water: [], boss: null };
}

/** The current roller's turn is over: next player in the round, or the end of the match. */
function advanceTurn(s0: SipState): SipState {
  const s: SipState = { ...s0, water: [], stats: s0.boss === null ? s0.stats : bump(s0.stats, 'reign', s0.boss) };
  const acted = s.actedInRound.slice();
  acted[s.actor] = true;
  const turnCount = s.turnCount + 1;
  let round = s.round;
  let nextActed = acted;
  let nextActor = nextSeatInRound(s.n, s.actor, s.gone, acted);
  if (nextActor === null) {
    if (s.settings.rounds !== 'endless' && s.round >= s.settings.rounds) {
      return { ...s, turnCount, actedInRound: acted, phase: 'over', pending: null, endReason: 'rounds' };
    }
    round = s.round + 1;
    nextActed = Array<boolean>(s.n).fill(false);
    nextActor = nextSeatInRound(s.n, s.actor, s.gone, nextActed);
    if (nextActor === null) return { ...s, turnCount, phase: 'over', pending: null, endReason: 'left' };
  }
  const base: SipState = { ...s, round, turnCount, actedInRound: nextActed, actor: nextActor, streak: 0, pending: null };
  return base.boss === null ? bossHunt(base, nextActor, nextActor) : { ...base, phase: 'roll' };
}

/** A roll has been resolved and its drinks counted: keep rolling, or pass the dice on. */
function proceed(s: SipState): SipState {
  const last = s.last!;
  if (last.kind === 'boss') {
    // The crown is found: the next player round the table starts the real game.
    if (s.resume >= 0) {
      const due = s.gone[s.resume] ? nextLive(s, s.resume) : s.resume;
      return { ...s, phase: 'roll', actor: due, resume: -1, streak: 0, pending: null };
    }
    const first = nextLive(s, s.boss ?? s.actor);
    return { ...s, phase: 'roll', actor: first, streak: 0, pending: null, round: 1, actedInRound: Array<boolean>(s.n).fill(false) };
  }
  if (last.end) return advanceTurn(s);
  return { ...s, phase: 'roll', pending: null };
}

function commit(s: SipState): SipState {
  const last = s.last!;
  const drinks = s.drinks.slice();
  const shots = s.stats.shots.slice();
  const waters = s.stats.waters.slice();
  for (let i = last.committed; i < last.effects.length; i++) {
    const e = last.effects[i]!;
    if (!e.drink) continue;
    const u = drinkUnits(e.drink);
    for (const seat of e.who) {
      if (s.gone[seat]) continue;
      if (s.water.includes(seat)) waters[seat]!++;
      else {
        drinks[seat]! += u;
        if (e.drink.k === 'shot') shots[seat]!++;
      }
    }
  }
  return { ...s, drinks, water: [], stats: { ...s.stats, shots, waters }, last: { ...last, committed: last.effects.length } };
}

function withEffects(s: SipState, add: Effect[]): SipState {
  const last = s.last!;
  return { ...s, pending: null, last: { ...last, effects: [...last.effects, ...add] } };
}

/** Seats with a drink on the table that has not been confirmed yet. */
export function drinkersOf(p: Pick<SipPub, 'phase' | 'last' | 'gone'>): Seat[] {
  if (p.phase !== 'result' || !p.last) return [];
  const out = new Set<Seat>();
  for (const e of p.last.effects.slice(p.last.committed)) if (e.drink) for (const w of e.who) if (!p.gone[w]) out.add(w);
  return [...out];
}

/** After a resolved decision: drinks need a confirm (result phase), otherwise move on. */
function settle(s: SipState): SipState {
  const last = s.last!;
  if (last.effects.slice(last.committed).some((e) => e.drink && e.who.length > 0)) return { ...s, phase: 'result' };
  return proceed({ ...s, last: { ...last, committed: last.effects.length } });
}

function diceFor(rng: ReturnType<typeof makeRng>): [number, number] {
  return [rng.int(6) + 1, rng.int(6) + 1];
}

function dareAvailable(s: SipState): boolean {
  return s.settings.night.level >= 4 && eligible(DARES, s.settings.night, { players: liveSeats(s).length }).length > 0;
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: SipSettings, seed: number, _now: number, _mode: PlayMode = 'online'): SipState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const actor = n > 0 ? rng.int(n) : 0;
  return {
    n,
    rng: rng.state(),
    settings,
    round: 1,
    turnCount: 0,
    rolls: 0,
    actor,
    actedInRound: Array<boolean>(n).fill(false),
    phase: 'boss',
    boss: null,
    bossRolls: 0,
    bestSeat: -1,
    bestSum: 0,
    resume: -1,
    streak: 0,
    last: null,
    pending: null,
    rules: [],
    usedDares: [],
    water: [],
    drinks: Array<number>(n).fill(0),
    stats: Object.fromEntries(STAT_KEYS.map((k) => [k, Array<number>(n).fill(0)])) as unknown as Stats,
    gone: Array<boolean>(n).fill(false),
    endReason: null,
  };
}

export function apply(s: SipState, seat: Seat, a: SipAction, _now: number): SipState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;
  const night = s.settings.night;

  if (a.t === 'end') return { ...s, phase: 'over', pending: null, endReason: 'ended' };
  if (a.t === 'water') {
    if (!drinkersOf(s).includes(seat) || s.water.includes(seat) === a.on) return null;
    return { ...s, water: a.on ? [...s.water, seat] : s.water.filter((w) => w !== seat) };
  }
  if (seat !== s.actor) return null;

  switch (a.t) {
    case 'roll': {
      if (s.phase !== 'boss' && s.phase !== 'roll') return null;
      const rng = makeRng(s.rng);
      const dice = diceFor(rng);
      const [x, y] = dice;
      const rolls = s.rolls + 1;

      if (s.phase === 'boss') {
        const live = liveSeats(s);
        const bossRolls = s.bossRolls + 1;
        let bestSeat = s.bestSeat;
        let bestSum = s.bestSum;
        if (x + y > bestSum) {
          bestSeat = seat;
          bestSum = x + y;
        }
        const hasThree = x === 3 || y === 3;
        const capped = bossRolls >= 3 * live.length;
        if (hasThree || capped) {
          const boss = hasThree ? seat : bestSeat;
          const effect: Effect = { id: 'crown', who: [boss], drink: null, ...(hasThree ? {} : { note: 'high' }) };
          return {
            ...s,
            rng: rng.state(),
            rolls,
            bossRolls,
            bestSeat,
            bestSum,
            boss,
            actor: boss,
            phase: 'result',
            last: { roller: seat, dice, effects: [effect], committed: 0, kind: 'boss', end: false },
          };
        }
        return {
          ...s,
          rng: rng.state(),
          rolls,
          bossRolls,
          bestSeat,
          bestSum,
          actor: nextLive(s, seat),
          last: { roller: seat, dice, effects: [{ id: 'miss', who: [seat], drink: null }], committed: 1, kind: 'boss', end: false },
        };
      }

      const streak = s.streak + 1;
      const { effects, pending } = resolveRoll(x, y, {
        roller: seat,
        boss: s.boss,
        left: neighbour(s.n, s.gone, seat, -1),
        right: neighbour(s.n, s.gone, seat, 1),
        live: liveSeats(s),
        settings: s.settings,
        dareOk: dareAvailable(s),
      });
      let end = false;
      if (effects.length === 0) {
        effects.push({ id: 'dud', who: [seat], drink: sips(1, s.settings) });
        end = true;
      }
      if (streak >= MAX_STREAK && !end) {
        effects.push({ id: 'tired', who: [seat], drink: null });
        end = true;
      }
      let stats = streak > s.stats.hot[seat]! ? { ...s.stats, hot: s.stats.hot.map((v, i) => (i === seat ? streak : v)) } : s.stats;
      if (effects.some((e) => e.id === 'dud')) stats = bump(stats, 'duds', seat);
      if (effects.some((e) => e.id === 'coup')) stats = bump(stats, 'coups', seat);
      return {
        ...s,
        rng: rng.state(),
        rolls,
        streak,
        stats,
        water: [],
        boss: x + y === 3 ? seat : s.boss,
        phase: 'result',
        pending,
        last: { roller: seat, dice, effects, committed: 0, kind: 'turn', end },
      };
    }

    case 'ok': {
      if (s.phase !== 'result' || !s.last) return null;
      const committed = commit(s);
      if (committed.pending) return { ...committed, phase: 'pick' };
      return proceed(committed);
    }

    case 'social': {
      if (s.phase !== 'pick' || s.pending?.k !== 'social') return null;
      return settle(withEffects(s, [{ id: 'social', who: liveSeats(s), drink: sips(1, s.settings) }]));
    }

    case 'point': {
      if (s.phase !== 'pick' || s.pending?.k !== 'social') return null;
      if (a.to === seat || a.to >= s.n || s.gone[a.to]) return null;
      return settle(withEffects({ ...s, stats: bump(s.stats, 'given', seat, drinkUnits(sips(2, s.settings))) }, [{ id: 'point', who: [a.to], drink: sips(2, s.settings) }]));
    }

    case 'handout': {
      if (s.phase !== 'pick' || s.pending?.k !== 'handout') return null;
      if (!validHandout(a.give, s.pending.total, seat, s.gone)) return null;
      const add: Effect[] = [];
      a.give.forEach((g, i) => {
        if (g > 0) add.push({ id: 'handout', who: [i], drink: { k: 'sip', n: g } });
      });
      return settle(withEffects({ ...s, stats: bump(s.stats, 'given', seat, s.pending.total) }, add));
    }

    case 'rule': {
      if (s.phase !== 'pick' || s.pending?.k !== 'snake') return null;
      const text = cleanText(a.text, RULE_MAX);
      if (!text) return null;
      const rules = [...s.rules, text].slice(-MAX_RULES);
      return settle({ ...withEffects({ ...s, stats: bump(s.stats, 'rules', seat) }, [{ id: 'rule', who: [seat], drink: null, note: text }]), rules });
    }

    case 'dare': {
      if (s.phase !== 'pick' || s.pending?.k !== 'snake' || !s.pending.dare) return null;
      const rng = makeRng(s.rng);
      const pool = eligible(DARES, night, { players: liveSeats(s).length });
      const card = pickPrompt(rng, pool, s.usedDares) ?? pickPrompt(rng, pool);
      if (!card) return null;
      const others = liveSeats(s).filter((i) => i !== seat);
      const target = others.length > 0 ? others[rng.int(others.length)]! : null;
      const base = card.drink;
      const drink = base.k === 'sip' ? sips(base.n, s.settings) : scaleDrink(base, night);
      return {
        ...s,
        rng: rng.state(),
        usedDares: [...s.usedDares, card.id].slice(-40),
        pending: { k: 'dare', id: card.id, target, drink },
      };
    }

    case 'dareDone': {
      if (s.phase !== 'pick' || s.pending?.k !== 'dare') return null;
      return settle(withEffects(s, [{ id: 'dare', who: [seat], drink: null, note: s.pending.id }]));
    }

    case 'dareDrink': {
      if (s.phase !== 'pick' || s.pending?.k !== 'dare') return null;
      return settle(withEffects(s, [{ id: 'dareDrink', who: [seat], drink: s.pending.drink, note: s.pending.id }]));
    }
  }
}

export function leave(s: SipState, seat: Seat, _now: number): SipState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  let next: SipState = { ...s, gone, water: s.water.filter((w) => w !== seat) };
  if (s.phase === 'over') return next;
  if (liveSeats(next).length < 2) return { ...next, phase: 'over', pending: null, endReason: 'left' };

  if (next.boss === seat) next = { ...next, boss: null };
  if (next.bestSeat === seat) next = { ...next, bestSeat: -1, bestSum: 0 };

  // Vanished players drop out of undrunk effects.
  if (next.last) {
    const effects = next.last.effects.map((e, i) => (i < next.last!.committed ? e : { ...e, who: e.who.filter((w) => w !== seat) }));
    next = { ...next, last: { ...next.last, effects } };
  }

  if (seat === s.actor) {
    // Whatever they had in flight is dropped.
    if (next.phase === 'boss') return { ...next, actor: nextLive(next, seat) };
    if (next.last && next.last.kind === 'boss' && next.phase === 'result') return bossHunt(next, nextLive(next, seat), nextLive(next, seat));
    return advanceTurn({ ...next, pending: null });
  }
  if (next.pending?.k === 'dare' && next.pending.target === seat) {
    const others = liveSeats(next).filter((i) => i !== next.actor);
    const rng = makeRng(next.rng);
    const target = others.length > 0 ? others[rng.int(others.length)]! : null;
    next = { ...next, rng: rng.state(), pending: { ...next.pending, target } };
  }
  return next;
}

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: SipState, seat: Seat, _now: number): SipState | null {
  if (s.phase === 'over' || seat !== s.actor) return null;
  if (s.phase === 'boss') return { ...s, actor: nextLive(s, seat) };
  // They found the crown: it is theirs, only the button press is missing.
  if (s.last?.kind === 'boss' && s.phase === 'result') return proceed(s);
  return advanceTurn({ ...s, pending: null });
}

export function summary(p: SipPub): ViewSummary {
  const drinks = p.drinks.slice();
  const counts = { shots: p.stats.shots.slice(), waters: p.stats.waters.slice() };
  if (p.phase === 'over') return { toAct: [], passTo: null, status: 'Case closed', drinks, counts, outcome: outcome(p) };
  const roundText = p.phase === 'boss' || p.last?.kind === 'boss' && p.phase === 'result' ? 'Who is the Boss?' : p.rounds === 'endless' ? `Round ${p.round}` : `Round ${p.round} of ${p.rounds}`;
  // While the hat is up for grabs the dice fly round the table: no banner over them.
  const quiet = p.last?.kind === 'boss' && (p.phase === 'boss' || p.phase === 'result');
  return { toAct: [p.actor], passTo: null, status: `${roundText}${p.ruleSet === 'hardcore' ? ' · Hardcore' : ''}`, drinks, counts, quiet, outcome: null };
}

/** The longest-serving Boss(es) and how many turns they held the hat. */
export function topBoss(p: SipPub): { seats: Seat[]; turns: number } {
  const turns = Math.max(0, ...p.stats.reign);
  return { turns, seats: turns > 0 ? p.stats.reign.map((v, i) => (v === turns ? i : -1)).filter((i) => i >= 0) : [] };
}

function outcome(p: SipPub): Outcome {
  const { seats, turns } = topBoss(p);
  const for_ = turns === 1 ? 'for one turn' : `for ${turns} turns`;
  const text =
    turns === 0 ? 'Nobody wore the hat long enough to matter.' : seats.length > 3 ? `${seats.length} players each ran the town ${for_}.` : `${seats.length === 1 ? seatToken(seats[0]!) : seatTokens(seats)} ran the town ${for_}.`;
  return { winners: [], title: 'Case closed', text };
}

export const engine: GameEngine<SipState, SipAction, SipPub, SipPriv, SipSettings> = {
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
