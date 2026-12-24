import { thirstiest } from '../outcome';
import { newDeck, parseCard, type Card } from '../../drink/cards';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, parseRules, type NightRules } from '../../drink/night';
import { makeRng, shuffle } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
import { cleanText, isInt, isIntArray, isObj, isStr, pick } from '../util';
import { chooseRule, RULE_BY_ID, type Preset } from './rules';

// ---- settings ---------------------------------------------------------------------------------

export type DeckOpt = 52 | 26;

export interface RorSettings {
  night: NightRules;
  preset: Preset;
  deck: DeckOpt;
}

export const DEFAULT_SETTINGS: RorSettings = { night: DEFAULT_RULES, preset: 'classic', deck: 52 };

export function parseSettings(x: unknown): RorSettings {
  const o = isObj(x) ? x : {};
  return {
    night: parseRules(o.night),
    preset: pick(o.preset, ['classic', 'wild'] as const, DEFAULT_SETTINGS.preset),
    deck: pick(o.deck, [52, 26] as const, DEFAULT_SETTINGS.deck),
  };
}

// ---- state ------------------------------------------------------------------------------------

export const RULE_MAX = 80;
export const RULES_KEPT = 12;

export type Phase = 'draw' | 'rule' | 'drink' | 'over';
export type EndReason = 'cup' | 'deck' | 'ended' | 'left';

export interface ActiveRule {
  id: string;
  /** The rule's amount, already scaled by pace / shots. */
  drink: Drink | null;
}

export interface Pending {
  /** Who drinks (mates included), in drinking order. */
  seats: Seat[];
  drink: Drink;
  why: string;
  /** After "Cheers": go to the next player, or back to the same drawer (thumb / quiz penalties). */
  after: 'next' | 'same';
  /** The 4th king: when this is drunk the game ends. */
  finish: boolean;
}

export interface Role {
  seat: Seat;
  drink: Drink;
}

export interface CustomRule {
  text: string;
  by: Seat;
}

export interface RorState {
  n: number;
  rng: number;
  settings: RorSettings;
  deck: Card[];
  deckSize: number;
  actor: Seat;
  phase: Phase;
  card: Card | null;
  rule: ActiveRule | null;
  pending: Pending | null;
  thumb: Role | null;
  quiz: Role | null;
  mates: [Seat, Seat][];
  custom: CustomRule[];
  kings: number;
  turns: number;
  drinks: number[];
  gone: boolean[];
  finisher: Seat | null;
  endReason: EndReason | null;
}

export type RorAction =
  | { t: 'draw' }
  | { t: 'pick'; seat: Seat }
  | { t: 'skip' }
  | { t: 'ack' }
  | { t: 'done' }
  | { t: 'refuse' }
  | { t: 'rule'; text: string }
  | { t: 'cheers'; water?: Seat[] }
  | { t: 'penalty'; why: 'thumb' | 'quiz'; seat: Seat }
  | { t: 'end' };

export function parseAction(x: unknown): RorAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'draw':
    case 'skip':
    case 'ack':
    case 'done':
    case 'refuse':
    case 'end':
      return { t: x.t };
    case 'pick':
      return isInt(x.seat, 0, 15) ? { t: 'pick', seat: x.seat } : null;
    case 'rule': {
      const text = cleanText(x.text, RULE_MAX);
      return text ? { t: 'rule', text } : null;
    }
    case 'cheers': {
      if (x.water === undefined) return { t: 'cheers' };
      if (!isIntArray(x.water, null, 0, 15) || x.water.length > 16) return null;
      return { t: 'cheers', water: [...new Set(x.water)] };
    }
    case 'penalty':
      if ((x.why !== 'thumb' && x.why !== 'quiz') || !isInt(x.seat, 0, 15)) return null;
      return { t: 'penalty', why: x.why, seat: x.seat };
    default:
      return null;
  }
}

// ---- views ------------------------------------------------------------------------------------

export interface RorPub {
  n: number;
  preset: Preset;
  deckSize: DeckOpt;
  left: number;
  actor: Seat;
  phase: Phase;
  card: Card | null;
  rule: ActiveRule | null;
  pending: Pending | null;
  thumb: Role | null;
  quiz: Role | null;
  mates: [Seat, Seat][];
  custom: CustomRule[];
  kings: number;
  turns: number;
  drinks: number[];
  gone: boolean[];
  finisher: Seat | null;
  endReason: EndReason | null;
}

export type RorPriv = null;
export type RorView = PartyView<RorPub, RorPriv>;

export function publicView(s: RorState): RorPub {
  return {
    n: s.n,
    preset: s.settings.preset,
    deckSize: s.deckSize as DeckOpt,
    left: s.deck.length,
    actor: s.actor,
    phase: s.phase,
    card: s.card,
    rule: s.rule,
    pending: s.pending,
    thumb: s.thumb,
    quiz: s.quiz,
    mates: s.mates.map((m) => [m[0], m[1]]),
    custom: s.custom.slice(),
    kings: s.kings,
    turns: s.turns,
    drinks: s.drinks.slice(),
    gone: s.gone.slice(),
    finisher: s.finisher,
    endReason: s.endReason,
  };
}

export function privateView(): RorPriv {
  return null;
}

const PHASES: readonly Phase[] = ['draw', 'rule', 'drink', 'over'];
const END_REASONS: readonly EndReason[] = ['cup', 'deck', 'ended', 'left'];

function parseRole(x: unknown, n: number): Role | null | undefined {
  if (x === null) return null;
  if (!isObj(x) || !isInt(x.seat, 0, n - 1)) return undefined;
  const drink = parseDrink(x.drink);
  return drink ? { seat: x.seat, drink } : undefined;
}

export function parseView(x: unknown): RorView | null {
  if (!isObj(x) || !isObj(x.pub)) return null;
  if (x.priv !== null && x.priv !== undefined) return null;
  const p = x.pub;
  if (!isInt(p.n, 2, 16)) return null;
  const n = p.n;
  if (p.preset !== 'classic' && p.preset !== 'wild') return null;
  if (p.deckSize !== 52 && p.deckSize !== 26) return null;
  if (!isInt(p.left, 0, p.deckSize)) return null;
  if (!isInt(p.actor, 0, n - 1)) return null;
  if (!PHASES.includes(p.phase as Phase)) return null;
  if (!isInt(p.kings, 0, 4) || !isInt(p.turns, 0, 100_000)) return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;
  if (!(p.finisher === null || isInt(p.finisher, 0, n - 1))) return null;

  let card: Card | null = null;
  if (p.card !== null) {
    card = parseCard(p.card);
    if (!card) return null;
  }
  let rule: ActiveRule | null = null;
  if (p.rule !== null) {
    if (!isObj(p.rule) || !isStr(p.rule.id, 32) || !RULE_BY_ID.has(p.rule.id)) return null;
    let drink: Drink | null = null;
    if (p.rule.drink !== null) {
      drink = parseDrink(p.rule.drink);
      if (!drink) return null;
    }
    rule = { id: p.rule.id, drink };
  }
  let pending: Pending | null = null;
  if (p.pending !== null) {
    const q = p.pending;
    if (!isObj(q) || !isIntArray(q.seats, null, 0, n - 1) || q.seats.length > n || new Set(q.seats).size !== q.seats.length) return null;
    const drink = parseDrink(q.drink);
    if (!drink || !isStr(q.why, 40)) return null;
    if (q.after !== 'next' && q.after !== 'same') return null;
    if (typeof q.finish !== 'boolean') return null;
    pending = { seats: q.seats, drink, why: q.why, after: q.after, finish: q.finish };
  }
  const thumb = parseRole(p.thumb, n);
  const quiz = parseRole(p.quiz, n);
  if (thumb === undefined || quiz === undefined) return null;

  if (!Array.isArray(p.mates) || p.mates.length > 64) return null;
  const mates: [Seat, Seat][] = [];
  for (const m of p.mates) {
    if (!isIntArray(m, 2, 0, n - 1) || m[0] === m[1]) return null;
    mates.push([m[0]!, m[1]!]);
  }
  if (!Array.isArray(p.custom) || p.custom.length > RULES_KEPT) return null;
  const custom: CustomRule[] = [];
  for (const c of p.custom) {
    if (!isObj(c) || !isStr(c.text, RULE_MAX * 4) || c.text.length === 0 || !isInt(c.by, 0, n - 1)) return null;
    custom.push({ text: c.text, by: c.by });
  }
  if (!isIntArray(p.drinks, n, 0, 100_000)) return null;
  if (!Array.isArray(p.gone) || p.gone.length !== n || !p.gone.every((v) => typeof v === 'boolean')) return null;

  return {
    pub: {
      n,
      preset: p.preset,
      deckSize: p.deckSize,
      left: p.left,
      actor: p.actor,
      phase: p.phase as Phase,
      card,
      rule,
      pending,
      thumb,
      quiz,
      mates,
      custom,
      kings: p.kings,
      turns: p.turns,
      drinks: p.drinks,
      gone: p.gone,
      finisher: p.finisher,
      endReason: p.endReason as EndReason | null,
    },
    priv: null,
  };
}

// ---- helpers ----------------------------------------------------------------------------------

export const liveSeats = (s: { n: number; gone: readonly boolean[] }): Seat[] => Array.from({ length: s.n }, (_, i) => i).filter((i) => !s.gone[i]);

/** The seat that may stand in for the drawer (online: the host sits in the lowest live seat). */
export const hostSeat = (s: { n: number; gone: readonly boolean[] }): Seat => liveSeats(s)[0] ?? 0;

const canResolve = (s: RorState, seat: Seat): boolean => seat === s.actor || seat === hostSeat(s);

/** `seat` plus everyone linked to them through mate chains (A-B, B-C: A gives A, B, C). Loop-safe. */
export function mateGroup(mates: readonly (readonly [Seat, Seat])[], seat: Seat): Seat[] {
  const out: Seat[] = [seat];
  const seen = new Set<Seat>([seat]);
  for (let i = 0; i < out.length; i++) {
    const cur = out[i]!;
    for (const [a, b] of mates) {
      const other = a === cur ? b : b === cur ? a : -1;
      if (other >= 0 && !seen.has(other)) {
        seen.add(other);
        out.push(other);
      }
    }
  }
  return out;
}

function groupOf(s: RorState, seat: Seat): Seat[] {
  return mateGroup(s.mates, seat).filter((i) => !s.gone[i]);
}

function buildDeck(rng: ReturnType<typeof makeRng>, size: DeckOpt): Card[] {
  const full = newDeck(rng);
  if (size === 52) return full;
  // Quick deck: all four kings stay in so the cup can still be finished.
  const kings = full.filter((c) => c.r === 13);
  const rest = full.filter((c) => c.r !== 13).slice(0, size - kings.length);
  return shuffle([...kings, ...rest], rng);
}

/** Move on to the next live player (or end if the deck ran dry). */
function advance(s: RorState): RorState {
  const base: RorState = { ...s, card: null, rule: null, pending: null };
  if (s.deck.length === 0) return { ...base, phase: 'over', endReason: 'deck' };
  for (let k = 1; k <= s.n; k++) {
    const idx = (s.actor + k) % s.n;
    if (!s.gone[idx]) return { ...base, phase: 'draw', actor: idx };
  }
  return { ...base, phase: 'over', endReason: 'left' };
}

function toDrink(s: RorState, seats: Seat[], drink: Drink, why: string, after: 'next' | 'same', finish = false): RorState {
  return { ...s, phase: 'drink', pending: { seats, drink, why, after, finish } };
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: RorSettings, seed: number, _now: number, _mode: PlayMode = 'online'): RorState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const deck = buildDeck(rng, settings.deck);
  return {
    n,
    rng: rng.state(),
    settings,
    deck,
    deckSize: settings.deck,
    actor: 0,
    phase: 'draw',
    card: null,
    rule: null,
    pending: null,
    thumb: null,
    quiz: null,
    mates: [],
    custom: [],
    kings: 0,
    turns: 0,
    drinks: Array<number>(n).fill(0),
    gone: Array<boolean>(n).fill(false),
    finisher: null,
    endReason: null,
  };
}

export function apply(s: RorState, seat: Seat, a: RorAction, _now: number): RorState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;
  const night = s.settings.night;
  const live = (i: number) => i >= 0 && i < s.n && !s.gone[i];

  switch (a.t) {
    case 'end':
      return { ...s, phase: 'over', card: null, rule: null, pending: null, endReason: 'ended' };

    case 'draw': {
      if (s.phase !== 'draw' || seat !== s.actor || s.deck.length === 0) return null;
      const card = s.deck[0]!;
      const rng = makeRng(s.rng);
      const def = chooseRule(s.settings.preset, card.r, night, liveSeats(s).length, rng);
      const drink = def.drink ? scaleDrink(def.drink, night) : null;
      let next: RorState = {
        ...s,
        rng: rng.state(),
        deck: s.deck.slice(1),
        card,
        rule: { id: def.id, drink },
        pending: null,
        turns: s.turns + 1,
        phase: 'rule',
      };
      const actor = s.actor;
      switch (def.kind) {
        case 'cascade': {
          const order = liveSeats(s);
          const start = order.indexOf(actor);
          const seats = [...order.slice(start), ...order.slice(0, start)];
          return toDrink(next, seats, drink!, def.name, 'next');
        }
        case 'self':
          return toDrink(next, groupOf(next, actor), drink!, def.name, 'next');
        case 'thumb':
          next = { ...next, thumb: { seat: actor, drink: drink! } };
          return next;
        case 'quiz':
          next = { ...next, quiz: { seat: actor, drink: drink! } };
          return next;
        case 'pour': {
          const kings = s.kings + 1;
          next = { ...next, kings };
          if (kings >= 4) {
            const finish = scaleDrink({ k: 'finish' }, night);
            return toDrink({ ...next, finisher: actor }, groupOf(next, actor), finish, 'Drink the Cup', 'next', true);
          }
          return next;
        }
        default:
          return next;
      }
    }

    case 'pick': {
      if (s.phase !== 'rule' || !s.rule || !canResolve(s, seat)) return null;
      const def = RULE_BY_ID.get(s.rule.id);
      if (!def || !live(a.seat)) return null;
      if (def.kind === 'target') {
        if (a.seat === s.actor || !s.rule.drink) return null;
        return toDrink(s, groupOf(s, a.seat), s.rule.drink, def.name, 'next');
      }
      if (def.kind === 'loser') {
        if (!s.rule.drink) return null;
        return toDrink(s, groupOf(s, a.seat), s.rule.drink, def.name, 'next');
      }
      if (def.kind === 'mate') {
        if (a.seat === s.actor) return null;
        if (s.mates.some(([x, y]) => (x === s.actor && y === a.seat) || (x === a.seat && y === s.actor))) return null;
        return advance({ ...s, mates: [...s.mates, [s.actor, a.seat]] });
      }
      return null;
    }

    case 'skip': {
      if (s.phase !== 'rule' || !s.rule || !canResolve(s, seat)) return null;
      const def = RULE_BY_ID.get(s.rule.id);
      if (!def || (def.kind !== 'loser' && def.kind !== 'mate' && def.kind !== 'rule')) return null;
      return advance(s);
    }

    case 'ack': {
      if (s.phase !== 'rule' || !s.rule || !canResolve(s, seat)) return null;
      const def = RULE_BY_ID.get(s.rule.id);
      if (!def || (def.kind !== 'thumb' && def.kind !== 'quiz' && def.kind !== 'pour')) return null;
      return advance(s);
    }

    case 'done':
    case 'refuse': {
      if (s.phase !== 'rule' || !s.rule || !canResolve(s, seat)) return null;
      const def = RULE_BY_ID.get(s.rule.id);
      if (!def || def.kind !== 'dare') return null;
      if (a.t === 'done') return advance(s);
      return toDrink(s, groupOf(s, s.actor), s.rule.drink ?? { k: 'sip', n: 3 }, def.name, 'next');
    }

    case 'rule': {
      if (s.phase !== 'rule' || !s.rule || !canResolve(s, seat)) return null;
      const def = RULE_BY_ID.get(s.rule.id);
      if (!def || def.kind !== 'rule') return null;
      const text = cleanText(a.text, RULE_MAX);
      if (!text) return null;
      const custom = [...s.custom, { text, by: s.actor }].slice(-RULES_KEPT);
      return advance({ ...s, custom });
    }

    case 'penalty': {
      if (s.phase !== 'draw') return null;
      const role = a.why === 'thumb' ? s.thumb : s.quiz;
      if (!role || !live(a.seat) || a.seat === role.seat) return null;
      return toDrink({ ...s, card: s.card }, groupOf(s, a.seat), role.drink, a.why === 'thumb' ? 'Last thumb' : 'Answered the Quiz Master', 'same');
    }

    case 'cheers': {
      if (s.phase !== 'drink' || !s.pending || !canResolve(s, seat)) return null;
      const water = new Set((a.water ?? []).filter((i) => s.pending!.seats.includes(i)));
      const drinks = s.drinks.slice();
      const units = drinkUnits(s.pending.drink);
      for (const i of s.pending.seats) if (!water.has(i) && live(i)) drinks[i] = (drinks[i] ?? 0) + units;
      const done: RorState = { ...s, drinks };
      if (s.pending.finish) return { ...done, phase: 'over', pending: null, card: null, rule: null, endReason: 'cup' };
      if (s.pending.after === 'same') return { ...done, phase: 'draw', pending: null };
      return advance(done);
    }
  }
}

export function leave(s: RorState, seat: Seat, _now: number): RorState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  let next: RorState = {
    ...s,
    gone,
    mates: s.mates.filter(([a, b]) => a !== seat && b !== seat),
    thumb: s.thumb?.seat === seat ? null : s.thumb,
    quiz: s.quiz?.seat === seat ? null : s.quiz,
  };
  if (s.phase === 'over') return next;
  if (liveSeats(next).length < 2) return { ...next, phase: 'over', card: null, rule: null, pending: null, endReason: 'left' };

  if (next.pending) {
    const seats = next.pending.seats.filter((i) => i !== seat);
    if (seats.length === 0) {
      if (next.pending.finish) return { ...next, phase: 'over', pending: null, card: null, rule: null, endReason: 'cup' };
      return next.pending.after === 'same' ? { ...next, phase: 'draw', pending: null } : advance(next);
    }
    next = { ...next, pending: { ...next.pending, seats } };
  }
  if (seat === s.actor) {
    if (next.pending?.finish) return { ...next, finisher: null };
    return advance(next);
  }
  return next;
}

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: RorState, seat: Seat, _now: number): RorState | null {
  if (s.phase === 'over' || seat !== s.actor) return null;
  if (s.pending?.finish) return { ...s, phase: 'over', pending: null, card: null, rule: null, endReason: 'cup' };
  return advance(s);
}

export function summary(p: RorPub): ViewSummary {
  const drinks = p.drinks.slice();
  if (p.phase === 'over') return { toAct: [], passTo: null, status: 'Game over', scores: drinks.slice(), drinks, outcome: outcome(p) };
  const status = `${p.left} cards left · cup ${p.kings}/4 kings`;
  return { toAct: [p.actor], passTo: null, status, scores: drinks.slice(), drinks, outcome: null };
}

function outcome(p: RorPub): Outcome {
  const title = p.endReason === 'cup' ? 'The Cup is empty!' : p.endReason === 'deck' ? 'The ring is done!' : undefined;
  return thirstiest(p.drinks, title);
}

export const engine: GameEngine<RorState, RorAction, RorPub, RorPriv, RorSettings> = {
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
