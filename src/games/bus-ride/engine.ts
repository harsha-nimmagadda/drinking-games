import { seatToken } from '../outcome';
import { eligible, pickPrompt } from '../../drink/content';
import { newDeck, parseCard, isRed, type Card, type Suit } from '../../drink/cards';
import { drinkUnits, scaleDrink } from '../../drink/drinks';
import { DEFAULT_RULES, parseRules, type NightRules } from '../../drink/night';
import { makeRng } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
import { bool, isInt, isIntArray, isObj, pick } from '../util';
import { DARE_BY_ID, DARES } from './prompts';

// ---- settings ---------------------------------------------------------------------------------

export type BusLen = 3 | 4 | 5;
export type PyramidOpt = 'auto' | 10 | 15;

export interface BusSettings {
  night: NightRules;
  busLen: BusLen;
  /** Liar mode: only honoured online (hands are private then). */
  liar: boolean;
  pyramid: PyramidOpt;
}

export const DEFAULT_SETTINGS: BusSettings = {
  night: DEFAULT_RULES,
  busLen: 4,
  liar: false,
  pyramid: 'auto',
};

export function parseSettings(x: unknown): BusSettings {
  const o = isObj(x) ? x : {};
  return {
    night: parseRules(o.night),
    busLen: pick(o.busLen, [3, 4, 5] as const, DEFAULT_SETTINGS.busLen),
    liar: bool(o.liar, DEFAULT_SETTINGS.liar),
    pyramid: pick(o.pyramid, ['auto', 10, 15] as const, DEFAULT_SETTINGS.pyramid),
  };
}

export const WARM_ROUNDS = 4;
/** The ride breaks down after this many flips so it never goes on forever. */
export const BUS_CAP = 30;

/** Pyramid size actually used: 10 or 15 (15 needs 4n + 15 <= 52 cards). */
export function pyramidSize(opt: PyramidOpt, players: number): 10 | 15 {
  const want = opt === 'auto' ? (players >= 7 ? 15 : 10) : opt;
  return want === 15 && 4 * players + 15 <= 52 ? 15 : 10;
}

export function rowsFor(size: number): number[] {
  return size === 15 ? [5, 4, 3, 2, 1] : [4, 3, 2, 1];
}

/** Row value (sips per matching card) of pyramid card index `idx` (flip order = bottom row first). */
export function rowValue(rows: readonly number[], idx: number): number {
  let left = idx;
  for (let r = 0; r < rows.length; r++) {
    if (left < rows[r]!) return r + 1;
    left -= rows[r]!;
  }
  return rows.length;
}

// ---- state & actions --------------------------------------------------------------------------

export type Phase = 'warm' | 'pyr' | 'bus' | 'over';
export type Sub = 'guess' | 'result' | 'give' | 'flip' | 'claim' | 'call';
export type EndReason = 'bus' | 'breakdown' | 'left';

export interface Owed {
  seat: Seat;
  /** Total sips (units) this seat may hand out, to one target. */
  n: number;
}

export interface Pending {
  seat: Seat;
  n: number;
  /** Id of an optional Dirty-level dare that can replace the drink. */
  dare: string | null;
}

export type LastKind = 'guess' | 'give' | 'flip' | 'bus' | 'liar';
export interface Last {
  k: LastKind;
  seat: Seat;
  /** Receiver for 'give', else -1. */
  to: number;
  n: number;
  ok: boolean;
  card: Card | null;
  g: string | null;
  round: number;
}

export interface Reveal {
  seat: Seat;
  truth: boolean;
  by: Seat[];
}

export interface BusState {
  n: number;
  rng: number;
  settings: BusSettings;
  liar: boolean;
  phase: Phase;
  sub: Sub;
  round: number;
  turn: Seat;
  hands: Card[][];
  dealt: number[];
  deck: Card[];
  pyr: Card[];
  rows: number[];
  flipped: number;
  owed: Owed[];
  claims: (boolean | null)[];
  calls: (number | null)[];
  rider: Seat;
  need: number;
  streak: Card[];
  flips: number;
  pending: Pending | null;
  last: Last | null;
  reveals: Reveal[];
  drinks: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export type Guess = 'red' | 'black' | 'higher' | 'lower' | 'inside' | 'outside' | Suit;
const GUESSES: readonly string[] = ['red', 'black', 'higher', 'lower', 'inside', 'outside', 'S', 'H', 'D', 'C'];
export type Settle = 'drink' | 'water' | 'dare';

export type BusAction =
  | { t: 'guess'; g: Guess }
  | { t: 'give'; to: Seat }
  | { t: 'next'; how?: Settle }
  | { t: 'flip' }
  | { t: 'claim'; yes: boolean }
  | { t: 'call'; target: Seat | null };

export function parseAction(x: unknown): BusAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'guess':
      return typeof x.g === 'string' && GUESSES.includes(x.g) ? { t: 'guess', g: x.g as Guess } : null;
    case 'give':
      return isInt(x.to, 0, 15) ? { t: 'give', to: x.to } : null;
    case 'next':
      if (x.how === undefined) return { t: 'next' };
      return x.how === 'drink' || x.how === 'water' || x.how === 'dare' ? { t: 'next', how: x.how } : null;
    case 'flip':
      return { t: 'flip' };
    case 'claim':
      return typeof x.yes === 'boolean' ? { t: 'claim', yes: x.yes } : null;
    case 'call':
      if (x.target === null) return { t: 'call', target: null };
      return isInt(x.target, 0, 15) ? { t: 'call', target: x.target } : null;
    default:
      return null;
  }
}

// ---- judging ----------------------------------------------------------------------------------

/** The guess kind that round `r` (1-4) of the warm-up expects. */
export function warmGuesses(round: number): readonly string[] {
  switch (round) {
    case 1:
      return ['red', 'black'];
    case 2:
      return ['higher', 'lower'];
    case 3:
      return ['inside', 'outside'];
    default:
      return ['S', 'H', 'D', 'C'];
  }
}

/** Judge a warm-up guess against the cards already in hand. Equal ranks are always wrong. */
export function judgeWarm(round: number, g: string, hand: readonly Card[], card: Card): boolean {
  switch (round) {
    case 1:
      return g === (isRed(card) ? 'red' : 'black');
    case 2: {
      const a = hand[0]!.r;
      return g === 'higher' ? card.r > a : card.r < a;
    }
    case 3: {
      const lo = Math.min(hand[0]!.r, hand[1]!.r);
      const hi = Math.max(hand[0]!.r, hand[1]!.r);
      return g === 'inside' ? card.r > lo && card.r < hi : card.r < lo || card.r > hi;
    }
    default:
      return card.s === g;
  }
}

/** Judge a bus guess: even step = colour, odd step = higher/lower than the previous card. Equal = wrong. */
export function judgeBus(step: number, g: string, prev: Card | null, card: Card): boolean {
  if (step % 2 === 0) return g === (isRed(card) ? 'red' : 'black');
  if (!prev) return false;
  return g === 'higher' ? card.r > prev.r : card.r < prev.r;
}

export function busGuesses(step: number): readonly string[] {
  return step % 2 === 0 ? ['red', 'black'] : ['higher', 'lower'];
}

// ---- helpers ----------------------------------------------------------------------------------

const live = (s: BusState): Seat[] => Array.from({ length: s.n }, (_, i) => i).filter((i) => !s.gone[i]);

/** Scaled sips for `base` sips under the night's pace. */
const sips = (s: BusState, base: number): number => drinkUnits(scaleDrink({ k: 'sip', n: base }, s.settings.night));

function addDrinks(s: BusState, seat: Seat, units: number): number[] {
  const d = s.drinks.slice();
  d[seat] = (d[seat] ?? 0) + units;
  return d;
}

function lastOf(p: Partial<Last> & { k: LastKind; seat: Seat }): Last {
  return { to: -1, n: 0, ok: true, card: null, g: null, round: 0, ...p };
}

function drawCard(s: BusState): { card: Card; deck: Card[]; rng: number } {
  let deck = s.deck;
  let rng = s.rng;
  if (deck.length === 0) {
    const r = makeRng(rng);
    deck = newDeck(r);
    rng = r.state();
  }
  const card = deck[deck.length - 1]!;
  return { card, deck: deck.slice(0, -1), rng };
}

function over(s: BusState, reason: EndReason): BusState {
  return { ...s, phase: 'over', sub: 'guess', endReason: reason, pending: null, owed: [], rider: s.rider };
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: BusSettings, seed: number, _now: number, mode: PlayMode = 'online'): BusState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const deck = newDeck(rng);
  const size = pyramidSize(settings.pyramid, n);
  return {
    n,
    rng: rng.state(),
    settings,
    liar: settings.liar && mode === 'online',
    phase: 'warm',
    sub: 'guess',
    round: 1,
    turn: 0,
    hands: Array.from({ length: n }, () => []),
    dealt: Array<number>(n).fill(0),
    deck,
    pyr: [],
    rows: rowsFor(size),
    flipped: 0,
    owed: [],
    claims: Array<boolean | null>(n).fill(null),
    calls: Array<number | null>(n).fill(null),
    rider: 0,
    need: settings.busLen,
    streak: [],
    flips: 0,
    pending: null,
    last: null,
    reveals: [],
    drinks: Array<number>(n).fill(0),
    gone: Array<boolean>(n).fill(false),
    endReason: null,
  };
}

function advanceWarm(s: BusState): BusState {
  let next = -1;
  for (let i = s.turn + 1; i < s.n; i++) {
    if (!s.gone[i]) {
      next = i;
      break;
    }
  }
  let round = s.round;
  if (next < 0) {
    round++;
    if (round > WARM_ROUNDS) return startPyramid({ ...s, pending: null, owed: [] });
    next = live(s)[0]!;
  }
  return { ...s, round, turn: next, sub: 'guess', pending: null, owed: [] };
}

function startPyramid(s: BusState): BusState {
  const size = s.rows.reduce((a, b) => a + b, 0);
  let deck = s.deck;
  let rng = s.rng;
  if (deck.length < size) {
    const r = makeRng(rng);
    deck = newDeck(r);
    rng = r.state();
  }
  const pyr = deck.slice(deck.length - size).reverse();
  return { ...s, rng, deck: deck.slice(0, deck.length - size), pyr, flipped: 0, phase: 'pyr', sub: 'flip', pending: null, owed: [] };
}

/** After a pyramid card is fully resolved (hand-outs done): next flip, or on to the bus. */
function afterFlip(s: BusState): BusState {
  if (s.flipped >= s.pyr.length) return startBus(s);
  return { ...s, sub: 'flip', owed: [], claims: s.claims.map(() => null), calls: s.calls.map(() => null) };
}

export function chooseRider(s: BusState): Seat {
  const cand = live(s);
  const top = Math.max(...cand.map((i) => s.drinks[i]!));
  let tied = cand.filter((i) => s.drinks[i] === top);
  if (tied.length > 1) {
    const most = Math.max(...tied.map((i) => s.hands[i]!.length));
    tied = tied.filter((i) => s.hands[i]!.length === most);
  }
  if (tied.length === 1) return tied[0]!;
  const rng = makeRng(s.rng);
  return tied[rng.int(tied.length)]!;
}

function startBus(s: BusState): BusState {
  const rider = chooseRider(s);
  return {
    ...s,
    phase: 'bus',
    sub: 'guess',
    rider,
    streak: [],
    flips: 0,
    owed: [],
    pending: null,
    claims: s.claims.map(() => null),
    calls: s.calls.map(() => null),
  };
}

function handCount(s: BusState, seat: Seat, rank: number): number {
  return s.hands[seat]!.filter((c) => c.r === rank).length;
}

function removeRank(hand: readonly Card[], rank: number): Card[] {
  return hand.filter((c) => c.r !== rank);
}

function allDecided(s: BusState): boolean {
  return live(s).every((i) => (s.sub === 'claim' ? s.claims[i] !== null : s.calls[i] !== null));
}

function afterGive(s: BusState): BusState {
  if (s.owed.length > 0) return { ...s, sub: 'give' };
  return s.phase === 'warm' ? advanceWarm(s) : afterFlip(s);
}

function resolveLiar(s: BusState): BusState {
  const rank = s.pyr[s.flipped - 1]!.r;
  const value = sips(s, rowValue(s.rows, s.flipped - 1));
  let drinks = s.drinks;
  const hands = s.hands.map((h) => h.slice());
  const owed: Owed[] = [];
  const reveals: Reveal[] = [];
  for (const c of live(s)) {
    if (s.claims[c] !== true) continue;
    const by = live(s).filter((i) => s.calls[i] === c);
    const m = handCount(s, c, rank);
    const truth = m > 0;
    if (by.length > 0) reveals.push({ seat: c, truth, by });
    if (truth) {
      hands[c] = removeRank(hands[c]!, rank);
      owed.push({ seat: c, n: value * m });
      for (const caller of by) {
        drinks = drinks.slice();
        drinks[caller] = (drinks[caller] ?? 0) + 2 * value;
      }
    } else if (by.length > 0) {
      drinks = drinks.slice();
      drinks[c] = (drinks[c] ?? 0) + 2 * value;
    } else {
      owed.push({ seat: c, n: value });
    }
  }
  const next: BusState = {
    ...s,
    hands,
    drinks,
    owed,
    reveals,
    last: lastOf({ k: 'liar', seat: s.turn, n: value, card: s.pyr[s.flipped - 1]! }),
  };
  return afterGive(next);
}

/** If everybody has decided in the claim / call stage, move on. */
function settleLiar(s: BusState): BusState {
  if (s.phase !== 'pyr') return s;
  if (s.sub === 'claim' && allDecided(s)) {
    if (!live(s).some((i) => s.claims[i] === true)) return afterFlip(s);
    return { ...s, sub: 'call', calls: s.calls.map((_, i) => (s.gone[i] ? -1 : null)) };
  }
  if (s.sub === 'call' && allDecided(s)) return resolveLiar(s);
  return s;
}

function pickDare(s: BusState): { id: string | null; rng: number } {
  if (s.settings.night.level < 4) return { id: null, rng: s.rng };
  const pool = eligible(DARES, s.settings.night, { level: 4, minLevel: 4, players: live(s).length });
  const rng = makeRng(s.rng);
  const p = pickPrompt(rng, pool);
  return { id: p ? p.id : null, rng: rng.state() };
}

export function apply(s: BusState, seat: Seat, a: BusAction, _now: number): BusState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;

  switch (a.t) {
    case 'guess': {
      if (s.sub !== 'guess') return null;
      if (s.phase === 'warm') {
        if (seat !== s.turn || !warmGuesses(s.round).includes(a.g)) return null;
        const { card, deck, rng } = drawCard(s);
        const hand = s.hands[seat]!;
        const ok = judgeWarm(s.round, a.g, hand, card);
        const hands = s.hands.slice();
        hands[seat] = [...hand, card];
        const dealt = s.dealt.slice();
        dealt[seat] = (dealt[seat] ?? 0) + 1;
        const n = sips(s, s.round);
        const base: BusState = { ...s, deck, rng, hands, dealt };
        const last = lastOf({ k: 'guess', seat, n, ok, card, g: a.g, round: s.round });
        if (ok) return { ...base, last, sub: 'give', owed: [{ seat, n }] };
        const dare = pickDare(base);
        return { ...base, rng: dare.rng, last, sub: 'result', pending: { seat, n, dare: dare.id } };
      }
      if (s.phase === 'bus') {
        if (seat !== s.rider) return null;
        const step = s.streak.length;
        if (!busGuesses(step).includes(a.g)) return null;
        const { card, deck, rng } = drawCard(s);
        const prev = s.streak.length > 0 ? s.streak[s.streak.length - 1]! : null;
        const ok = judgeBus(step, a.g, prev, card);
        const flips = s.flips + 1;
        const base: BusState = { ...s, deck, rng, flips };
        if (ok) {
          const streak = [...s.streak, card];
          const last = lastOf({ k: 'bus', seat, ok: true, card, g: a.g, n: streak.length });
          const next = { ...base, streak, last };
          if (streak.length >= s.need) return over(next, 'bus');
          if (flips >= BUS_CAP) return over(next, 'breakdown');
          return next;
        }
        const n = sips(s, s.streak.length + 1);
        const last = lastOf({ k: 'bus', seat, ok: false, card, g: a.g, n });
        return { ...base, streak: [], last, sub: 'result', pending: { seat, n, dare: null } };
      }
      return null;
    }

    case 'next': {
      if (s.sub !== 'result' || !s.pending || seat !== s.pending.seat) return null;
      const how: Settle = a.how ?? 'drink';
      if (how === 'dare' && !s.pending.dare) return null;
      const drinks = how === 'drink' ? addDrinks(s, seat, s.pending.n) : s.drinks;
      const base = { ...s, drinks, pending: null };
      if (s.phase === 'warm') return advanceWarm(base);
      if (s.flips >= BUS_CAP) return over(base, 'breakdown');
      return { ...base, sub: 'guess' };
    }

    case 'give': {
      if (s.sub !== 'give') return null;
      const head = s.owed[0];
      if (!head || head.seat !== seat) return null;
      if (a.to === seat || a.to >= s.n || s.gone[a.to]) return null;
      const drinks = addDrinks(s, a.to, head.n);
      const last = lastOf({ k: 'give', seat, to: a.to, n: head.n });
      return afterGive({ ...s, drinks, owed: s.owed.slice(1), last });
    }

    case 'flip': {
      if (s.phase !== 'pyr' || s.sub !== 'flip' || s.flipped >= s.pyr.length) return null;
      const idx = s.flipped;
      const card = s.pyr[idx]!;
      const value = sips(s, rowValue(s.rows, idx));
      const base: BusState = { ...s, flipped: idx + 1, reveals: [], turn: seat };
      if (s.liar) {
        const calls = s.calls.map((_, i) => (s.gone[i] ? -1 : null));
        const claims = s.claims.map((_, i) => (s.gone[i] ? false : null));
        return { ...base, sub: 'claim', claims, calls, last: lastOf({ k: 'flip', seat, card, n: value }) };
      }
      const owed: Owed[] = [];
      const hands = s.hands.map((h) => h.slice());
      for (const i of live(s)) {
        const m = handCount(s, i, card.r);
        if (m > 0) {
          owed.push({ seat: i, n: value * m });
          hands[i] = removeRank(hands[i]!, card.r);
        }
      }
      const next: BusState = { ...base, hands, owed, last: lastOf({ k: 'flip', seat, card, n: value, ok: owed.length > 0 }) };
      return owed.length > 0 ? { ...next, sub: 'give' } : afterFlip(next);
    }

    case 'claim': {
      if (!s.liar || s.phase !== 'pyr' || s.sub !== 'claim' || s.claims[seat] !== null) return null;
      const claims = s.claims.slice();
      claims[seat] = a.yes;
      return settleLiar({ ...s, claims });
    }

    case 'call': {
      if (!s.liar || s.phase !== 'pyr' || s.sub !== 'call' || s.calls[seat] !== null) return null;
      if (a.target !== null) {
        if (a.target === seat || a.target >= s.n || s.gone[a.target] || s.claims[a.target] !== true) return null;
      }
      const calls = s.calls.slice();
      calls[seat] = a.target ?? -1;
      return settleLiar({ ...s, calls });
    }
  }
}

export function leave(s: BusState, seat: Seat, _now: number): BusState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  let next: BusState = { ...s, gone };
  if (s.phase === 'over') return next;
  if (live(next).length < 2) return over(next, 'left');

  if (s.phase === 'bus') {
    if (seat === s.rider) return over(next, 'left');
    return next;
  }

  next = { ...next, owed: next.owed.filter((o) => o.seat !== seat) };
  if (s.phase === 'warm') {
    if (seat === s.turn) return advanceWarm(next);
    return next;
  }
  // pyramid
  if (s.sub === 'give') return afterGive(next);
  if (s.sub === 'claim' || s.sub === 'call') {
    const claims = next.claims.slice();
    const calls = next.calls.slice();
    calls[seat] = -1;
    claims[seat] = false;
    return settleLiar({ ...next, claims, calls });
  }
  return next;
}

// ---- views ------------------------------------------------------------------------------------

export interface BusPub {
  n: number;
  liar: boolean;
  phase: Phase;
  sub: Sub;
  round: number;
  turn: Seat;
  /** Cards in hand; `null` = hidden (liar mode during the pyramid). Length = cards held (or dealt when hidden). */
  hands: (Card | null)[][];
  pyr: (Card | null)[];
  rows: number[];
  flipped: number;
  owed: Owed[];
  claims: (boolean | null)[];
  calls: (number | null)[];
  rider: Seat;
  need: number;
  streak: Card[];
  flips: number;
  pending: Pending | null;
  last: Last | null;
  reveals: Reveal[];
  drinks: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export interface BusPriv {
  hand: Card[];
}
export type BusView = PartyView<BusPub, BusPriv>;

const hidden = (s: BusState): boolean => s.liar && (s.phase === 'pyr' || s.phase === 'bus');

export function publicView(s: BusState): BusPub {
  const hide = hidden(s);
  return {
    n: s.n,
    liar: s.liar,
    phase: s.phase,
    sub: s.sub,
    round: s.round,
    turn: s.turn,
    hands: s.hands.map((h, i) => (hide ? Array.from({ length: s.dealt[i]! }, () => null) : h.slice())),
    pyr: s.pyr.map((c, i) => (i < s.flipped ? c : null)),
    rows: s.rows.slice(),
    flipped: s.flipped,
    owed: s.owed.map((o) => ({ ...o })),
    claims: s.claims.slice(),
    calls: s.calls.slice(),
    rider: s.rider,
    need: s.need,
    streak: s.streak.slice(),
    flips: s.flips,
    pending: s.pending ? { ...s.pending } : null,
    last: s.last ? { ...s.last } : null,
    reveals: s.reveals.map((r) => ({ ...r, by: r.by.slice() })),
    drinks: s.drinks.slice(),
    gone: s.gone.slice(),
    endReason: s.endReason,
  };
}

export function privateView(s: BusState, seat: Seat): BusPriv | null {
  if (!hidden(s) || seat < 0 || seat >= s.n) return null;
  return { hand: s.hands[seat]!.slice() };
}

const PHASES: readonly Phase[] = ['warm', 'pyr', 'bus', 'over'];
const SUBS: readonly Sub[] = ['guess', 'result', 'give', 'flip', 'claim', 'call'];
const KINDS: readonly LastKind[] = ['guess', 'give', 'flip', 'bus', 'liar'];
const REASONS: readonly EndReason[] = ['bus', 'breakdown', 'left'];

function parseCards(x: unknown, max: number, allowNull: boolean): (Card | null)[] | null {
  if (!Array.isArray(x) || x.length > max) return null;
  const out: (Card | null)[] = [];
  for (const c of x) {
    if (c === null && allowNull) {
      out.push(null);
      continue;
    }
    const p = parseCard(c);
    if (!p) return null;
    out.push(p);
  }
  return out;
}

function boolNullArray(x: unknown, n: number): x is (boolean | null)[] {
  return Array.isArray(x) && x.length === n && x.every((v) => v === null || typeof v === 'boolean');
}

export function parseView(x: unknown): BusView | null {
  if (!isObj(x) || !isObj(x.pub)) return null;
  const p = x.pub;
  if (!isInt(p.n, 2, 16)) return null;
  const n = p.n;
  if (typeof p.liar !== 'boolean') return null;
  if (!PHASES.includes(p.phase as Phase) || !SUBS.includes(p.sub as Sub)) return null;
  if (!isInt(p.round, 1, WARM_ROUNDS + 1) || !isInt(p.turn, 0, n - 1) || !isInt(p.rider, 0, n - 1)) return null;
  if (!isInt(p.need, 3, 5) || !isInt(p.flips, 0, BUS_CAP) || !isInt(p.flipped, 0, 15)) return null;
  if (!Array.isArray(p.hands) || p.hands.length !== n) return null;
  const hands: (Card | null)[][] = [];
  for (const h of p.hands) {
    const c = parseCards(h, 4, true);
    if (!c) return null;
    hands.push(c);
  }
  const pyr = parseCards(p.pyr, 15, true);
  if (!pyr) return null;
  if (!isIntArray(p.rows, null, 1, 5) || ![4, 5].includes(p.rows.length)) return null;
  if (p.rows.reduce((a: number, b: number) => a + b, 0) !== 10 && p.rows.reduce((a: number, b: number) => a + b, 0) !== 15) return null;
  if (pyr.length !== 0 && pyr.length !== p.rows.reduce((a: number, b: number) => a + b, 0)) return null;
  if (p.flipped > pyr.length) return null;
  const streak = parseCards(p.streak, 5, false);
  if (!streak) return null;

  if (!Array.isArray(p.owed) || p.owed.length > n) return null;
  const owed: Owed[] = [];
  for (const o of p.owed) {
    if (!isObj(o) || !isInt(o.seat, 0, n - 1) || !isInt(o.n, 1, 1000)) return null;
    owed.push({ seat: o.seat, n: o.n });
  }
  if (!boolNullArray(p.claims, n)) return null;
  if (!Array.isArray(p.calls) || p.calls.length !== n || !p.calls.every((v) => v === null || isInt(v, -1, n - 1))) return null;

  let pending: Pending | null = null;
  if (p.pending !== null) {
    const q = p.pending;
    if (!isObj(q) || !isInt(q.seat, 0, n - 1) || !isInt(q.n, 1, 1000)) return null;
    if (!(q.dare === null || (typeof q.dare === 'string' && DARE_BY_ID.has(q.dare)))) return null;
    pending = { seat: q.seat, n: q.n, dare: q.dare as string | null };
  }

  let last: Last | null = null;
  if (p.last !== null) {
    const l = p.last;
    if (!isObj(l) || !KINDS.includes(l.k as LastKind)) return null;
    if (!isInt(l.seat, 0, n - 1) || !isInt(l.to, -1, n - 1) || !isInt(l.n, 0, 1000) || !isInt(l.round, 0, 5)) return null;
    if (typeof l.ok !== 'boolean') return null;
    if (!(l.g === null || (typeof l.g === 'string' && GUESSES.includes(l.g)))) return null;
    let card: Card | null = null;
    if (l.card !== null) {
      card = parseCard(l.card);
      if (!card) return null;
    }
    last = { k: l.k as LastKind, seat: l.seat, to: l.to, n: l.n, ok: l.ok, card, g: l.g as string | null, round: l.round };
  }

  if (!Array.isArray(p.reveals) || p.reveals.length > n) return null;
  const reveals: Reveal[] = [];
  for (const r of p.reveals) {
    if (!isObj(r) || !isInt(r.seat, 0, n - 1) || typeof r.truth !== 'boolean') return null;
    if (!isIntArray(r.by, null, 0, n - 1) || r.by.length > n) return null;
    reveals.push({ seat: r.seat, truth: r.truth, by: r.by });
  }

  if (!isIntArray(p.drinks, n, 0, 100_000)) return null;
  if (!Array.isArray(p.gone) || p.gone.length !== n || !p.gone.every((v) => typeof v === 'boolean')) return null;
  if (!(p.endReason === null || REASONS.includes(p.endReason as EndReason))) return null;

  // Redaction contract: hidden hands (nulls) only exist in liar mode.
  if (!p.liar && hands.some((h) => h.some((c) => c === null))) return null;
  if (!p.liar && (p.claims.some((v) => v !== null) || p.calls.some((v) => v !== null))) return null;

  let priv: BusPriv | null = null;
  if (x.priv !== null && x.priv !== undefined) {
    if (!isObj(x.priv) || !p.liar) return null;
    const hand = parseCards(x.priv.hand, 4, false);
    if (!hand) return null;
    priv = { hand: hand as Card[] };
  }

  return {
    pub: {
      n,
      liar: p.liar,
      phase: p.phase as Phase,
      sub: p.sub as Sub,
      round: p.round,
      turn: p.turn,
      hands,
      pyr,
      rows: p.rows,
      flipped: p.flipped,
      owed,
      claims: p.claims,
      calls: p.calls as (number | null)[],
      rider: p.rider,
      need: p.need,
      streak: streak as Card[],
      flips: p.flips,
      pending,
      last,
      reveals,
      drinks: p.drinks,
      gone: p.gone as boolean[],
      endReason: p.endReason as EndReason | null,
    },
    priv,
  };
}

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: BusState, seat: Seat, _now: number): BusState | null {
  if (s.phase === 'over' || s.gone[seat]) return null;
  if (s.sub === 'give') return s.owed[0]?.seat === seat ? afterGive({ ...s, owed: s.owed.slice(1) }) : null;
  if (s.phase === 'bus') return seat === s.rider ? over(s, 'left') : null;
  if (s.phase === 'warm') return seat === s.turn ? advanceWarm(s) : null;
  if (s.sub === 'claim' && s.claims[seat] === null) return settleLiar({ ...s, claims: s.claims.map((c, i) => (i === seat ? false : c)) });
  if (s.sub === 'call' && s.calls[seat] === null) return settleLiar({ ...s, calls: s.calls.map((c, i) => (i === seat ? -1 : c)) });
  return null;
}

export function summary(p: BusPub): ViewSummary {
  const scores = p.drinks.slice();
  const drinks = p.drinks.slice();
  if (p.phase === 'over') return { toAct: [], passTo: null, status: 'Game over', scores, drinks, outcome: outcome(p) };
  const liveSeats = Array.from({ length: p.n }, (_, i) => i).filter((i) => !p.gone[i]);
  let toAct: Seat[] = [];
  let status = '';
  if (p.phase === 'warm') {
    status = `Warm-up ${p.round} of ${WARM_ROUNDS}`;
    toAct = [p.turn];
  } else if (p.phase === 'pyr') {
    status = `Pyramid · card ${Math.min(p.flipped + (p.sub === 'flip' ? 1 : 0), p.pyr.length)} of ${p.pyr.length}`;
    if (p.sub === 'give') toAct = p.owed.length ? [p.owed[0]!.seat] : [];
    else if (p.sub === 'flip') toAct = liveSeats;
    else if (p.sub === 'claim') toAct = liveSeats.filter((i) => p.claims[i] === null);
    else if (p.sub === 'call') toAct = liveSeats.filter((i) => p.calls[i] === null);
  } else {
    status = `The Bus · ${p.streak.length} of ${p.need}`;
    toAct = [p.sub === 'result' && p.pending ? p.pending.seat : p.rider];
  }
  if (p.phase === 'warm' && p.sub === 'give') toAct = p.owed.length ? [p.owed[0]!.seat] : [];
  if (p.phase === 'warm' && p.sub === 'result' && p.pending) toAct = [p.pending.seat];
  return { toAct, passTo: null, status, scores, drinks, outcome: null };
}

function outcome(p: BusPub): Outcome {
  const rider = seatToken(p.rider);
  const title = p.endReason === 'bus' ? 'End of the line!' : p.endReason === 'breakdown' ? 'The bus broke down!' : 'Everybody off!';
  const text =
    p.endReason === 'bus'
      ? `${rider} got off the bus after ${p.flips} flips`
      : p.endReason === 'breakdown'
        ? `${rider} walks free after ${p.flips} flips`
        : 'The table broke up early';
  return { winners: [], title, text };
}

export const engine: GameEngine<BusState, BusAction, BusPub, BusPriv, BusSettings> = {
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
