import { seatToken, seatTokens } from '../outcome';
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
  /** The ones of `seats` having water instead. */
  water: Seat[];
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

/** The last card that was played out: what it was and what came of it. */
export interface LastCard {
  card: Card;
  /** Rule id. */
  rule: string;
  by: Seat;
  drink: Drink | null;
  drank: Seat[];
  water: Seat[];
  /** The mate that was picked. */
  mate: Seat | null;
  /** A dare that was done. */
  done: boolean;
}

/** The fourth king: who drew it, and who really drank from the Cup. */
export interface Cup {
  drawer: Seat;
  drank: Seat[];
}

/** Per-seat facts for the titles at the end. */
export interface Stats {
  kings: number[];
  lost: number[];
  shots: number[];
  finishes: number[];
  waters: number[];
}
const STAT_KEYS = ['kings', 'lost', 'shots', 'finishes', 'waters'] as const;

export interface CustomRule {
  text: string;
  by: Seat;
}

export interface RorState {
  n: number;
  rng: number;
  settings: RorSettings;
  /** Undrawn cards. SECRET: never put this in the public view. */
  deck: Card[];
  /** Where each card of `deck` lies in the ring (same order as `deck`). Only the places are public. */
  slots: number[];
  deckSize: number;
  actor: Seat;
  phase: Phase;
  card: Card | null;
  rule: ActiveRule | null;
  pending: Pending | null;
  thumb: Role | null;
  quiz: Role | null;
  mates: [Seat, Seat][];
  /** The pair of `mates` that only lasts until the next 8. */
  swap: [Seat, Seat] | null;
  /** The pair that this 8 just split up. */
  split: [Seat, Seat] | null;
  custom: CustomRule[];
  kings: number;
  turns: number;
  /** Ring place of the card on the table. */
  from: number | null;
  last: LastCard | null;
  drinks: number[];
  stats: Stats;
  gone: boolean[];
  cup: Cup | null;
  endReason: EndReason | null;
}

export type RorAction =
  /** `at`: place in the ring. Without it the next card is drawn. */
  | { t: 'draw'; at?: number }
  | { t: 'pick'; seat: Seat }
  /** Wrong name tapped: back to the question before anybody drinks. */
  | { t: 'back' }
  | { t: 'skip' }
  | { t: 'ack' }
  | { t: 'done' }
  | { t: 'refuse' }
  | { t: 'rule'; text: string }
  | { t: 'cheers' }
  | { t: 'water'; seat: Seat; on: boolean }
  | { t: 'penalty'; why: 'thumb' | 'quiz'; seat: Seat }
  | { t: 'end' };

export function parseAction(x: unknown): RorAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'draw':
      if (x.at === undefined) return { t: 'draw' };
      return isInt(x.at, 0, 51) ? { t: 'draw', at: x.at } : null;
    case 'skip':
    case 'back':
    case 'cheers':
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
    case 'water':
      return isInt(x.seat, 0, 15) && typeof x.on === 'boolean' ? { t: 'water', seat: x.seat, on: x.on } : null;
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
  /** Places in the ring that still hold a card (sorted). */
  ring: number[];
  actor: Seat;
  phase: Phase;
  card: Card | null;
  rule: ActiveRule | null;
  pending: Pending | null;
  thumb: Role | null;
  quiz: Role | null;
  mates: [Seat, Seat][];
  swap: [Seat, Seat] | null;
  split: [Seat, Seat] | null;
  custom: CustomRule[];
  kings: number;
  turns: number;
  from: number | null;
  last: LastCard | null;
  drinks: number[];
  stats: Stats;
  gone: boolean[];
  cup: Cup | null;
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
    ring: s.slots.slice().sort((a, b) => a - b),
    actor: s.actor,
    phase: s.phase,
    card: s.card,
    rule: s.rule,
    pending: s.pending,
    thumb: s.thumb,
    quiz: s.quiz,
    mates: s.mates.map((m) => [m[0], m[1]]),
    swap: s.swap,
    split: s.split,
    custom: s.custom.slice(),
    kings: s.kings,
    turns: s.turns,
    from: s.from,
    last: s.last,
    drinks: s.drinks.slice(),
    stats: s.stats,
    gone: s.gone.slice(),
    cup: s.cup,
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

const isSeats = (x: unknown, n: number): x is Seat[] => isIntArray(x, null, 0, n - 1) && x.length <= n && new Set(x).size === x.length;

function parsePair(x: unknown, n: number): [Seat, Seat] | null | undefined {
  if (x === null) return null;
  return isIntArray(x, 2, 0, n - 1) && x[0] !== x[1] ? [x[0]!, x[1]!] : undefined;
}

function parseLast(x: unknown, n: number): LastCard | null | undefined {
  if (x === null) return null;
  if (!isObj(x)) return undefined;
  const card = parseCard(x.card);
  const drink = x.drink === null ? null : parseDrink(x.drink);
  if (!card || (x.drink !== null && !drink) || !isStr(x.rule, 32) || !RULE_BY_ID.has(x.rule)) return undefined;
  if (!isInt(x.by, 0, n - 1) || !isSeats(x.drank, n) || !isSeats(x.water, n) || typeof x.done !== 'boolean') return undefined;
  if (!(x.mate === null || isInt(x.mate, 0, n - 1))) return undefined;
  return { card, rule: x.rule, by: x.by, drink, drank: x.drank, water: x.water, mate: x.mate, done: x.done };
}

function parseStats(x: unknown, n: number): Stats | null {
  if (!isObj(x)) return null;
  const out = {} as Stats;
  for (const k of STAT_KEYS) {
    const v = x[k];
    if (!isIntArray(v, n, 0, 10_000)) return null;
    out[k] = v;
  }
  return out;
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
  if (!isIntArray(p.ring, p.left, 0, p.deckSize - 1) || new Set(p.ring).size !== p.left) return null;
  if (!(p.from === null || isInt(p.from, 0, p.deckSize - 1))) return null;
  if (!isInt(p.actor, 0, n - 1)) return null;
  if (!PHASES.includes(p.phase as Phase)) return null;
  if (!isInt(p.kings, 0, 4) || !isInt(p.turns, 0, 100_000)) return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;
  let cup: Cup | null = null;
  if (p.cup !== null) {
    if (!isObj(p.cup) || !isInt(p.cup.drawer, 0, n - 1) || !isSeats(p.cup.drank, n)) return null;
    cup = { drawer: p.cup.drawer, drank: p.cup.drank };
  }
  const last = parseLast(p.last, n);
  const stats = parseStats(p.stats, n);
  const swap = parsePair(p.swap, n);
  const split = parsePair(p.split, n);
  if (last === undefined || !stats || swap === undefined || split === undefined) return null;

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
    if (!isObj(q) || !isSeats(q.seats, n) || !isSeats(q.water, n)) return null;
    const drink = parseDrink(q.drink);
    if (!drink || !isStr(q.why, 40)) return null;
    if (q.after !== 'next' && q.after !== 'same') return null;
    if (typeof q.finish !== 'boolean') return null;
    pending = { seats: q.seats, water: q.water, drink, why: q.why, after: q.after, finish: q.finish };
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
      ring: p.ring,
      actor: p.actor,
      phase: p.phase as Phase,
      card,
      rule,
      pending,
      thumb,
      quiz,
      mates,
      swap,
      split,
      custom,
      kings: p.kings,
      turns: p.turns,
      from: p.from,
      last,
      drinks: p.drinks,
      stats,
      gone: p.gone,
      cup,
      endReason: p.endReason as EndReason | null,
    },
    priv: null,
  };
}

// ---- helpers ----------------------------------------------------------------------------------

export const liveSeats = (s: { n: number; gone: readonly boolean[] }): Seat[] => Array.from({ length: s.n }, (_, i) => i).filter((i) => !s.gone[i]);

/** The seat that may stand in for the drawer (online: the host sits in the lowest live seat). */
export const hostSeat = (s: { n: number; gone: readonly boolean[] }): Seat => liveSeats(s)[0] ?? 0;

/** Who everybody waits for: the drawer, or the host once the drawer has left with drinks still to be had. */
export const waitSeat = (s: { n: number; actor: Seat; gone: readonly boolean[] }): Seat => (s.gone[s.actor] ? hostSeat(s) : s.actor);

const canResolve = (s: RorState, seat: Seat): boolean => seat === s.actor || seat === hostSeat(s);

const bump = (list: readonly number[], seats: readonly Seat[], by = 1): number[] => list.map((v, i) => (seats.includes(i) ? v + by : v));

const samePair = (p: readonly [Seat, Seat], a: Seat, b: Seat): boolean => (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a);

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

/** What came of the card on the table (for the "last card" line). */
function remember(s: RorState, out: Partial<LastCard> = {}): LastCard | null {
  if (!s.card || !s.rule) return s.last;
  return { card: s.card, rule: s.rule.id, by: s.actor, drink: s.rule.drink, drank: [], water: [], mate: null, done: false, ...out };
}

/** Move on to the next live player (or end if the deck ran dry). */
function advance(s: RorState, out: Partial<LastCard> = {}): RorState {
  const base: RorState = { ...s, last: remember(s, out), card: null, rule: null, pending: null, split: null };
  if (s.deck.length === 0) return { ...base, phase: 'over', endReason: 'deck' };
  for (let k = 1; k <= s.n; k++) {
    const idx = (s.actor + k) % s.n;
    if (!s.gone[idx]) return { ...base, phase: 'draw', actor: idx };
  }
  return { ...base, phase: 'over', endReason: 'left' };
}

/** The fourth king has been dealt with: the game is over. `drank`: who really drank from the Cup. */
function emptyCup(s: RorState, drank: Seat[]): RorState {
  return { ...s, last: remember(s, { drank, water: s.pending?.water ?? [] }), phase: 'over', pending: null, card: null, rule: null, cup: { drawer: s.actor, drank }, endReason: 'cup' };
}

function toDrink(s: RorState, seats: Seat[], drink: Drink, why: string, after: 'next' | 'same', finish = false): RorState {
  return { ...s, phase: 'drink', pending: { seats, water: [], drink, why, after, finish } };
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: RorSettings, seed: number, _now: number, _mode: PlayMode = 'online'): RorState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const deck = buildDeck(rng, settings.deck);
  const actor = rng.int(n);
  const zero = () => Array<number>(n).fill(0);
  return {
    n,
    rng: rng.state(),
    settings,
    deck,
    slots: deck.map((_, i) => i),
    deckSize: settings.deck,
    actor,
    phase: 'draw',
    card: null,
    rule: null,
    pending: null,
    thumb: null,
    quiz: null,
    mates: [],
    swap: null,
    split: null,
    custom: [],
    kings: 0,
    turns: 0,
    from: null,
    last: null,
    drinks: zero(),
    stats: { kings: zero(), lost: zero(), shots: zero(), finishes: zero(), waters: zero() },
    gone: Array<boolean>(n).fill(false),
    cup: null,
    endReason: null,
  };
}

export function apply(s: RorState, seat: Seat, a: RorAction, _now: number): RorState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;
  const night = s.settings.night;
  const live = (i: number) => i >= 0 && i < s.n && !s.gone[i];

  switch (a.t) {
    case 'end':
      return { ...s, last: remember(s), phase: 'over', card: null, rule: null, pending: null, endReason: 'ended' };

    case 'draw': {
      if (s.phase !== 'draw' || seat !== s.actor || s.deck.length === 0) return null;
      const at = a.at === undefined ? 0 : s.slots.indexOf(a.at);
      const card = s.deck[at];
      if (!card) return null;
      const rng = makeRng(s.rng);
      const def = chooseRule(s.settings.preset, card.r, night, liveSeats(s).length, rng);
      const drink = def.drink ? scaleDrink(def.drink, night) : null;
      let next: RorState = {
        ...s,
        rng: rng.state(),
        deck: s.deck.filter((_, i) => i !== at),
        slots: s.slots.filter((_, i) => i !== at),
        from: s.slots[at] ?? null,
        card,
        rule: { id: def.id, drink },
        pending: null,
        turns: s.turns + 1,
        phase: 'rule',
      };
      const actor = s.actor;
      const swap = s.swap;
      if (card.r === 8 && swap) next = { ...next, mates: s.mates.filter((m) => !samePair(m, swap[0], swap[1])), swap: null, split: swap };
      switch (def.kind) {
        case 'cascade': {
          const order = liveSeats(s);
          const start = order.indexOf(actor);
          const seats = [...order.slice(start), ...order.slice(0, start)];
          if (def.reverse) seats.push(...seats.splice(1).reverse());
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
          next = { ...next, kings, stats: { ...s.stats, kings: bump(s.stats.kings, [actor]) } };
          if (kings >= 4) {
            const finish = scaleDrink({ k: 'finish' }, night);
            return toDrink(next, groupOf(next, actor), finish, 'Drink the Cup', 'next', true);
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
        return toDrink({ ...s, stats: { ...s.stats, lost: bump(s.stats.lost, [a.seat]) } }, groupOf(s, a.seat), s.rule.drink, def.name, 'next');
      }
      if (def.kind === 'mate') {
        if (a.seat === s.actor || s.mates.some((m) => samePair(m, s.actor, a.seat))) return null;
        const pair: [Seat, Seat] = [s.actor, a.seat];
        return advance({ ...s, mates: [...s.mates, pair], swap: def.until8 ? pair : s.swap }, { mate: a.seat });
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
      if (a.t === 'done') return advance(s, { done: true });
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
      return toDrink({ ...s, stats: { ...s.stats, lost: bump(s.stats.lost, [a.seat]) } }, groupOf(s, a.seat), role.drink, a.why === 'thumb' ? 'Last thumb' : 'Answered the Quiz Master', 'same');
    }

    case 'back': {
      if (s.phase !== 'drink' || !s.pending || s.pending.finish || !canResolve(s, seat)) return null;
      const undo = (): Stats => ({ ...s.stats, lost: bump(s.stats.lost, s.pending!.seats.slice(0, 1), -1) });
      if (s.pending.after === 'same') return { ...s, phase: 'draw', pending: null, stats: undo() };
      const kind = s.rule ? RULE_BY_ID.get(s.rule.id)?.kind : undefined;
      if (s.gone[s.actor] || (kind !== 'target' && kind !== 'loser' && kind !== 'dare')) return null;
      return { ...s, phase: 'rule', pending: null, stats: kind === 'loser' ? undo() : s.stats };
    }

    case 'water': {
      const pend = s.pending;
      if (s.phase !== 'drink' || !pend || !pend.seats.includes(a.seat)) return null;
      if (seat !== a.seat && !canResolve(s, seat)) return null;
      if (pend.water.includes(a.seat) === a.on) return null;
      const water = a.on ? [...pend.water, a.seat] : pend.water.filter((i) => i !== a.seat);
      return { ...s, pending: { ...pend, water } };
    }

    case 'cheers': {
      const pend = s.pending;
      if (s.phase !== 'drink' || !pend) return null;
      // The one person drinking may say so too.
      if (!canResolve(s, seat) && !(pend.seats.length === 1 && pend.seats[0] === seat)) return null;
      const drank = pend.seats.filter((i) => !pend.water.includes(i));
      const { shots, finishes, waters } = s.stats;
      const done: RorState = {
        ...s,
        drinks: bump(s.drinks, drank, drinkUnits(pend.drink)),
        stats: {
          ...s.stats,
          shots: pend.drink.k === 'shot' ? bump(shots, drank) : shots,
          finishes: pend.drink.k === 'finish' ? bump(finishes, drank) : finishes,
          waters: bump(waters, pend.water),
        },
      };
      if (pend.finish) return emptyCup(done, drank);
      if (pend.after === 'same' && !s.gone[s.actor]) return { ...done, phase: 'draw', pending: null };
      return advance(done, { drank, water: pend.water });
    }
  }
}

export function leave(s: RorState, seat: Seat, _now: number): RorState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  const next: RorState = {
    ...s,
    gone,
    mates: s.mates.filter(([a, b]) => a !== seat && b !== seat),
    swap: s.swap?.includes(seat) ? null : s.swap,
    thumb: s.thumb?.seat === seat ? null : s.thumb,
    quiz: s.quiz?.seat === seat ? null : s.quiz,
  };
  if (s.phase === 'over') return next;
  if (liveSeats(next).length < 2) return { ...next, last: remember(next), phase: 'over', card: null, rule: null, pending: null, endReason: 'left' };

  if (next.pending) {
    // The others still have their drink, even if the drawer is the one who left (the host confirms then).
    const seats = next.pending.seats.filter((i) => i !== seat);
    if (seats.length > 0) return { ...next, pending: { ...next.pending, seats, water: next.pending.water.filter((i) => i !== seat) } };
    if (next.pending.finish) return emptyCup(next, []);
    return next.pending.after === 'same' && !gone[s.actor] ? { ...next, phase: 'draw', pending: null } : advance(next);
  }
  return seat === s.actor ? advance(next) : next;
}

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: RorState, seat: Seat, _now: number): RorState | null {
  if (s.phase === 'over' || seat !== waitSeat(s)) return null;
  return s.pending?.finish ? emptyCup(s, []) : advance(s);
}

export function summary(p: RorPub): ViewSummary {
  const drinks = p.drinks.slice();
  const { shots, finishes, waters } = p.stats;
  const base = { passTo: null, drinks, counts: { shots, finishes, waters } };
  if (p.phase === 'over') return { ...base, toAct: [], status: 'Game over', outcome: outcome(p) };
  return { ...base, toAct: [waitSeat(p)], status: `${p.left} ${p.left === 1 ? 'card' : 'cards'} left in the ring`, outcome: null };
}

/** Nobody wins: the headline says why it ended, the line under it who drank the Cup. */
function outcome(p: RorPub): Outcome {
  if (p.cup) {
    const { drawer, drank } = p.cup;
    const rest = drank.filter((s) => s !== drawer);
    const who = drank.length === 0 ? 'nobody drank the Cup' : !drank.includes(drawer) ? `${seatTokens(rest)} drank the Cup` : rest.length ? `drank the Cup with ${seatTokens(rest)}` : 'drank the Cup';
    const join = drank.includes(drawer) ? ' and ' : ', but ';
    return { winners: [], title: drank.length ? 'The Cup is empty!' : 'The fourth king!', text: `${seatToken(drawer)} drew the fourth king${join}${who}.` };
  }
  const kings = p.kings === 0 ? 'before a single king was drawn' : `with ${p.kings} of 4 kings drawn`;
  if (p.endReason === 'deck') return { winners: [], title: 'The ring is empty!', text: 'Every card has been drawn.' };
  if (p.endReason === 'left') return { winners: [], title: 'Last one at the table', text: `Everybody else left ${kings}.` };
  return { winners: [], title: 'Last orders!', text: `The game was ended ${kings}.` };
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
