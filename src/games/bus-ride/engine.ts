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

/** Online only: how long the host waits before it answers for whoever has not. On one phone nobody is hurried. */
export const LIMIT_MS: Partial<Record<Sub, number>> = { claim: 25_000, call: 25_000, take: 30_000 };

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
/**
 * guess: the turn player (or rider) guesses. give: `owed[0]` picks who drinks. take: everyone in `due` drinks or has
 * water. flip: anyone turns the next pyramid card. claim / call: liar mode. board: the rider is announced.
 */
export type Sub = 'guess' | 'give' | 'take' | 'flip' | 'claim' | 'call' | 'board';
/** asleep: the host skipped an idle rider. ended: somebody pressed End. */
export type EndReason = 'bus' | 'breakdown' | 'left' | 'asleep' | 'ended';

export interface Owed {
  seat: Seat;
  /** Total sips (units) this seat may hand out, to one target. */
  n: number;
}

export type Settle = 'drink' | 'water' | 'dare';
/** miss: own wrong guess. gift: handed out by `from`. lie: caught bluffing. doubt: called an honest player a liar. */
export type DueWhy = 'miss' | 'gift' | 'lie' | 'doubt';

/** A drink waiting for its drinker. Nothing counts until they say whether it was the drink or water. */
export interface Due {
  seat: Seat;
  n: number;
  /** Giver of a 'gift', else -1. */
  from: Seat;
  why: DueWhy;
  /** Id of an optional Dirty-level dare that can replace the drink. */
  dare: string | null;
  done: Settle | null;
}

export type LastKind = 'guess' | 'flip' | 'bus' | 'liar';
/** The last thing that happened, for the display board. */
export interface Last {
  k: LastKind;
  seat: Seat;
  n: number;
  ok: boolean;
  card: Card | null;
  g: string | null;
  /** guess: the warm-up round. bus: how many stops the rider had before this guess. */
  round: number;
  /** bus: the cards of this run before this one, so a miss can still be seen in full. */
  run: Card[];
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
  /** Online: idle players are answered for by the host's clock. */
  timed: boolean;
  timer: number;
  deadline: number | null;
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
  due: Due[];
  claims: (boolean | null)[];
  calls: (number | null)[];
  /** -1 until the pyramid is done. */
  rider: Seat;
  riderWhy: RiderWhy;
  need: number;
  streak: Card[];
  flips: number;
  /** Stops reached in every missed run, in order. */
  runs: number[];
  last: Last | null;
  reveals: Reveal[];
  drinks: number[];
  waters: number[];
  /** Per seat: warm-up guesses, right or wrong (null = skipped). */
  marks: (boolean | null)[][];
  /** Per seat: sips handed out. */
  gave: number[];
  /** Per seat: bluffs that worked. Public only once the match is over. */
  bluffs: number[];
  /** Per seat: bluffs that were caught. */
  caught: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export type RiderWhy = 'most' | 'cards' | 'lot';

export type Guess = 'red' | 'black' | 'higher' | 'lower' | 'inside' | 'outside' | Suit;
const GUESSES: readonly string[] = ['red', 'black', 'higher', 'lower', 'inside', 'outside', 'S', 'H', 'D', 'C'];

export type BusAction =
  | { t: 'guess'; g: Guess }
  | { t: 'give'; to: Seat }
  | { t: 'next'; how?: Settle }
  | { t: 'flip' }
  | { t: 'board' }
  | { t: 'end' }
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
    case 'board':
    case 'end':
      return { t: x.t };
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

const bump = (xs: readonly number[], seat: Seat, by: number): number[] => xs.map((v, i) => (i === seat ? v + by : v));

const lastOf = (p: Partial<Last> & { k: LastKind; seat: Seat }): Last => ({ n: 0, ok: true, card: null, g: null, round: 0, run: [], ...p });

const dueOf = (p: Pick<Due, 'seat' | 'n' | 'why'> & Partial<Due>): Due => ({ from: -1, dare: null, done: null, ...p });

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
  return { ...s, phase: 'over', sub: 'guess', endReason: reason, due: [], owed: [] };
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
    timed: mode === 'online',
    timer: 0,
    deadline: null,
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
    due: [],
    claims: Array<boolean | null>(n).fill(null),
    calls: Array<number | null>(n).fill(null),
    rider: -1,
    riderWhy: 'most',
    need: settings.busLen,
    streak: [],
    flips: 0,
    runs: [],
    last: null,
    reveals: [],
    drinks: Array<number>(n).fill(0),
    waters: Array<number>(n).fill(0),
    marks: Array.from({ length: n }, () => []),
    gave: Array<number>(n).fill(0),
    bluffs: Array<number>(n).fill(0),
    caught: Array<number>(n).fill(0),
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
    if (round > WARM_ROUNDS) return startPyramid({ ...s, due: [], owed: [] });
    next = live(s)[0]!;
  }
  return { ...s, round, turn: next, sub: 'guess', due: [], owed: [] };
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
  return { ...s, rng, deck: deck.slice(0, deck.length - size), pyr, flipped: 0, phase: 'pyr', sub: 'flip', due: [], owed: [], last: null };
}

/** After a pyramid card is fully resolved (everyone has had their drink): next flip, or on to the bus. */
function afterFlip(s: BusState): BusState {
  if (s.flipped >= s.pyr.length) return startBus(s);
  return { ...s, sub: 'flip', owed: [], due: [], claims: s.claims.map(() => null), calls: s.calls.map(() => null) };
}

/** Whoever drank the most rides. Ties: most cards left in hand, then drawn by lot. */
export function pickRider(s: BusState): { seat: Seat; why: RiderWhy } {
  const cand = live(s);
  const top = Math.max(...cand.map((i) => s.drinks[i]!));
  let tied = cand.filter((i) => s.drinks[i] === top);
  if (tied.length === 1) return { seat: tied[0]!, why: 'most' };
  const most = Math.max(...tied.map((i) => s.hands[i]!.length));
  tied = tied.filter((i) => s.hands[i]!.length === most);
  if (tied.length === 1) return { seat: tied[0]!, why: 'cards' };
  return { seat: tied[makeRng(s.rng).int(tied.length)]!, why: 'lot' };
}

export const chooseRider = (s: BusState): Seat => pickRider(s).seat;

function startBus(s: BusState): BusState {
  const { seat, why } = pickRider(s);
  return {
    ...s,
    phase: 'bus',
    sub: 'board',
    rider: seat,
    riderWhy: why,
    streak: [],
    flips: 0,
    runs: [],
    owed: [],
    due: [],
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

/** Hand-outs first, then everybody who got something drinks, then the game moves on. */
function proceed(s: BusState): BusState {
  if (s.owed.length > 0) return { ...s, sub: 'give' };
  if (s.due.some((d) => d.done === null)) return { ...s, sub: 'take' };
  if (s.phase === 'warm') return advanceWarm(s);
  if (s.phase === 'pyr') return afterFlip(s);
  return s.flips >= BUS_CAP ? over(s, 'breakdown') : { ...s, sub: 'guess', due: [] };
}

function resolveLiar(s: BusState): BusState {
  const card = s.pyr[s.flipped - 1]!;
  const value = sips(s, rowValue(s.rows, s.flipped - 1));
  const hands = s.hands.map((h) => h.slice());
  const owed: Owed[] = [];
  const due: Due[] = [];
  const reveals: Reveal[] = [];
  const bluffs = s.bluffs.slice();
  const caught = s.caught.slice();
  for (const c of live(s)) {
    if (s.claims[c] !== true) continue;
    const by = live(s).filter((i) => s.calls[i] === c);
    const m = handCount(s, c, card.r);
    if (by.length > 0) reveals.push({ seat: c, truth: m > 0, by });
    if (by.length === 0) {
      // Nobody asked to see it, so it counts as one card for honest players and bluffers alike: a bigger hand-out
      // would tell the table that this claim was true.
      if (m > 0) hands[c]!.splice(hands[c]!.findIndex((x) => x.r === card.r), 1);
      else bluffs[c] = bluffs[c]! + 1;
      owed.push({ seat: c, n: value });
    } else if (m > 0) {
      hands[c] = removeRank(hands[c]!, card.r);
      owed.push({ seat: c, n: value * m });
      for (const seat of by) due.push(dueOf({ seat, n: 2 * value, why: 'doubt' }));
    } else {
      caught[c] = caught[c]! + 1;
      due.push(dueOf({ seat: c, n: 2 * value, why: 'lie' }));
    }
  }
  return proceed({ ...s, hands, owed, due, reveals, bluffs, caught, last: lastOf({ k: 'liar', seat: s.turn, n: value, card }) });
}

/** If everybody has decided in the claim / call stage, move on. */
function settleLiar(s: BusState): BusState {
  if (s.phase !== 'pyr') return s;
  if (s.sub === 'claim' && allDecided(s)) {
    if (!live(s).some((i) => s.claims[i] === true)) return afterFlip(s);
    // Nobody to doubt (left, or the only one claiming): nothing to decide.
    const calls = s.calls.map((_, i) => (s.gone[i] || !live(s).some((c) => c !== i && s.claims[c] === true) ? -1 : null));
    return settleLiar({ ...s, sub: 'call', calls });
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

/** Start the host's clock whenever a stage begins that waits for several people (online only). */
function clocked(prev: BusState, next: BusState, now: number): BusState {
  if (prev.sub === next.sub && prev.phase === next.phase) return next;
  const limit = next.timed && next.phase !== 'over' ? LIMIT_MS[next.sub] : undefined;
  if (limit === undefined) return next.deadline === null ? next : { ...next, deadline: null };
  return { ...next, timer: prev.timer + 1, deadline: now + limit };
}

export function apply(s: BusState, seat: Seat, a: BusAction, now: number): BusState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;
  const next = step(s, seat, a);
  return next && clocked(s, next, now);
}

function dealWarm(s: BusState, seat: Seat, mark: (card: Card) => boolean | null): { base: BusState; card: Card } {
  const { card, deck, rng } = drawCard(s);
  const hands = s.hands.map((h, i) => (i === seat ? [...h, card] : h));
  const marks = s.marks.map((m, i) => (i === seat ? [...m, mark(card)] : m));
  return { card, base: { ...s, deck, rng, hands, marks, dealt: bump(s.dealt, seat, 1) } };
}

function step(s: BusState, seat: Seat, a: BusAction): BusState | null {
  switch (a.t) {
    case 'end':
      return over(s, 'ended');

    case 'guess': {
      if (s.sub !== 'guess') return null;
      if (s.phase === 'warm') {
        if (seat !== s.turn || !warmGuesses(s.round).includes(a.g)) return null;
        const hand = s.hands[seat]!;
        const { base, card } = dealWarm(s, seat, (c) => judgeWarm(s.round, a.g, hand, c));
        const ok = judgeWarm(s.round, a.g, hand, card);
        const n = sips(s, s.round);
        const last = lastOf({ k: 'guess', seat, n, ok, card, g: a.g, round: s.round });
        if (ok) return proceed({ ...base, last, owed: [{ seat, n }] });
        const dare = pickDare(base);
        return proceed({ ...base, rng: dare.rng, last, due: [dueOf({ seat, n, why: 'miss', dare: dare.id })] });
      }
      if (s.phase !== 'bus' || seat !== s.rider) return null;
      const at = s.streak.length;
      if (!busGuesses(at).includes(a.g)) return null;
      const { card, deck, rng } = drawCard(s);
      const prev = s.streak[at - 1] ?? null;
      const ok = judgeBus(at, a.g, prev, card);
      const n = sips(s, at + 1);
      const base: BusState = { ...s, deck, rng, flips: s.flips + 1, last: lastOf({ k: 'bus', seat, ok, card, g: a.g, n: ok ? 0 : n, round: at, run: s.streak }) };
      if (!ok) return proceed({ ...base, streak: [], runs: [...s.runs, at], due: [dueOf({ seat, n, why: 'miss' })] });
      const streak = [...s.streak, card];
      if (streak.length >= s.need) return over({ ...base, streak }, 'bus');
      return proceed({ ...base, streak });
    }

    case 'next': {
      const mine = s.due.filter((d) => d.seat === seat && d.done === null);
      if (s.sub !== 'take' || mine.length === 0) return null;
      const how: Settle = a.how ?? 'drink';
      if (how === 'dare' && !mine.every((d) => d.dare)) return null;
      return settle(s, seat, how);
    }

    case 'give': {
      const head = s.owed[0];
      if (s.sub !== 'give' || !head || head.seat !== seat) return null;
      if (a.to === seat || a.to >= s.n || s.gone[a.to]) return null;
      const due = [...s.due, dueOf({ seat: a.to, n: head.n, why: 'gift', from: seat })];
      return proceed({ ...s, due, gave: bump(s.gave, seat, head.n), owed: s.owed.slice(1) });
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
      return proceed({ ...base, hands, owed, last: lastOf({ k: 'flip', seat, card, n: value, ok: owed.length > 0 }) });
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

    case 'board':
      return s.phase === 'bus' && s.sub === 'board' ? { ...s, sub: 'guess' } : null;
  }
}

/** `seat` had everything it owes: as a drink, as water, or (one missed guess) as a dare. */
function settle(s: BusState, seat: Seat, how: Settle): BusState {
  const n = s.due.reduce((sum, d) => (d.seat === seat && d.done === null ? sum + d.n : sum), 0);
  return proceed({
    ...s,
    due: s.due.map((d) => (d.seat === seat && d.done === null ? { ...d, done: how } : d)),
    drinks: how === 'drink' ? bump(s.drinks, seat, n) : s.drinks,
    waters: how === 'water' ? bump(s.waters, seat, 1) : s.waters,
  });
}

/** Time is up: silent players hold nothing, doubt nobody, and have had their drink. */
export function tick(s: BusState, now: number): BusState | null {
  if (s.deadline === null || now < s.deadline || s.phase === 'over') return null;
  if (s.sub === 'claim') return clocked(s, settleLiar({ ...s, claims: s.claims.map((c) => c ?? false) }), now);
  if (s.sub === 'call') return clocked(s, settleLiar({ ...s, calls: s.calls.map((c) => c ?? -1) }), now);
  if (s.sub !== 'take') return null;
  let next = s;
  for (const seat of new Set(s.due.filter((d) => d.done === null).map((d) => d.seat))) next = settle(next, seat, 'drink');
  return clocked(s, next, now);
}

/** Take back what `seat` still has to drink. */
const forgive = (s: BusState, seat: Seat): BusState => ({ ...s, due: s.due.filter((d) => d.seat !== seat || d.done !== null) });

export function leave(s: BusState, seat: Seat, now: number): BusState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  const next: BusState = { ...s, gone };
  if (s.phase === 'over') return next;
  if (live(next).length < 2) return over(next, 'left');
  if (s.phase === 'bus' && seat === s.rider) return over(next, 'left');
  return clocked(s, without(next, seat), now);
}

function without(s: BusState, seat: Seat): BusState {
  if (s.sub === 'give') return proceed({ ...s, owed: s.owed.filter((o) => o.seat !== seat), due: s.due.filter((d) => d.seat !== seat) });
  if (s.sub === 'take') return proceed(forgive(s, seat));
  if (s.phase === 'warm') return seat === s.turn ? advanceWarm(s) : s;
  if (s.sub === 'claim' || s.sub === 'call') {
    const claims = s.claims.map((c, i) => (i === seat ? false : c));
    // A doubt aimed at the player who left is void; whoever has nobody left to doubt is done.
    const open = (i: Seat) => live(s).some((c) => c !== i && claims[c] === true);
    const calls = s.calls.map((c, i) => (i === seat || c === seat || (s.sub === 'call' && !open(i)) ? -1 : c));
    return settleLiar({ ...s, claims, calls });
  }
  return s;
}

// ---- views ------------------------------------------------------------------------------------

export interface BusPub {
  n: number;
  liar: boolean;
  phase: Phase;
  sub: Sub;
  round: number;
  turn: Seat;
  /** Host clock for claim / call / take: length and a counter that goes up each time it starts (null = no clock). */
  limitMs: number;
  timer: number | null;
  /** Cards in hand; `null` = hidden (liar mode during the pyramid). Length = cards held (or dealt when hidden). */
  hands: (Card | null)[][];
  pyr: (Card | null)[];
  rows: number[];
  flipped: number;
  owed: Owed[];
  due: Due[];
  /** Liar mode: who has answered in this claim / call stage. The answers stay hidden until everyone has. */
  decided: boolean[];
  claims: (boolean | null)[];
  calls: (number | null)[];
  /** -1 until the pyramid is done. */
  rider: Seat;
  riderWhy: RiderWhy;
  need: number;
  streak: Card[];
  flips: number;
  runs: number[];
  last: Last | null;
  reveals: Reveal[];
  drinks: number[];
  waters: number[];
  marks: (boolean | null)[][];
  gave: number[];
  /** All zero until the match is over: a bluff that worked is a secret. */
  bluffs: number[];
  caught: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export interface BusPriv {
  hand: Card[];
  /** Your own answer in this claim / call stage. */
  claim: boolean | null;
  call: number | null;
}
export type BusView = PartyView<BusPub, BusPriv>;

const hidden = (s: BusState): boolean => s.liar && (s.phase === 'pyr' || s.phase === 'bus');

export function publicView(s: BusState): BusPub {
  const hide = hidden(s);
  const claiming = s.sub === 'claim';
  const calling = s.sub === 'call';
  return {
    n: s.n,
    liar: s.liar,
    phase: s.phase,
    sub: s.sub,
    round: s.round,
    turn: s.turn,
    limitMs: s.deadline === null ? 0 : (LIMIT_MS[s.sub] ?? 0),
    timer: s.deadline === null ? null : s.timer,
    hands: s.hands.map((h, i) => (hide ? Array.from({ length: s.dealt[i]! }, () => null) : h.slice())),
    pyr: s.pyr.map((c, i) => (i < s.flipped ? c : null)),
    rows: s.rows.slice(),
    flipped: s.flipped,
    owed: s.owed.map((o) => ({ ...o })),
    due: s.due.map((d) => ({ ...d })),
    decided: s.claims.map((c, i) => (claiming ? c !== null : calling ? s.calls[i] !== null : false)),
    claims: claiming ? s.claims.map(() => null) : s.claims.slice(),
    calls: claiming || calling ? s.calls.map(() => null) : s.calls.slice(),
    rider: s.rider,
    riderWhy: s.riderWhy,
    need: s.need,
    streak: s.streak.slice(),
    flips: s.flips,
    runs: s.runs.slice(),
    last: s.last ? { ...s.last, run: s.last.run.slice() } : null,
    reveals: s.reveals.map((r) => ({ ...r, by: r.by.slice() })),
    drinks: s.drinks.slice(),
    waters: s.waters.slice(),
    marks: s.marks.map((m) => m.slice()),
    gave: s.gave.slice(),
    bluffs: s.phase === 'over' ? s.bluffs.slice() : s.bluffs.map(() => 0),
    caught: s.caught.slice(),
    gone: s.gone.slice(),
    endReason: s.endReason,
  };
}

export function privateView(s: BusState, seat: Seat): BusPriv | null {
  if (!hidden(s) || seat < 0 || seat >= s.n) return null;
  const call = s.calls[seat] ?? null;
  return { hand: s.hands[seat]!.slice(), claim: s.claims[seat] ?? null, call };
}

const PHASES: readonly Phase[] = ['warm', 'pyr', 'bus', 'over'];
const SUBS: readonly Sub[] = ['guess', 'give', 'take', 'flip', 'claim', 'call', 'board'];
const KINDS: readonly LastKind[] = ['guess', 'flip', 'bus', 'liar'];
const REASONS: readonly EndReason[] = ['bus', 'breakdown', 'left', 'asleep', 'ended'];
const WHYS: readonly DueWhy[] = ['miss', 'gift', 'lie', 'doubt'];
const SETTLES: readonly Settle[] = ['drink', 'water', 'dare'];
const RIDER_WHYS: readonly RiderWhy[] = ['most', 'cards', 'lot'];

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
  if (!isInt(p.round, 1, WARM_ROUNDS + 1) || !isInt(p.turn, 0, n - 1) || !isInt(p.rider, -1, n - 1)) return null;
  if (!RIDER_WHYS.includes(p.riderWhy as RiderWhy)) return null;
  if (!isInt(p.limitMs, 0, 120_000) || !(p.timer === null || isInt(p.timer, 0, 100_000))) return null;
  if (!isIntArray(p.runs, null, 0, 5) || p.runs.length > BUS_CAP) return null;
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

  // Everyone may owe for their own mistake, get a hand-out from every other player, and more than one doubt.
  if (!Array.isArray(p.due) || p.due.length > 3 * n) return null;
  const due: Due[] = [];
  for (const q of p.due) {
    if (!isObj(q) || !isInt(q.seat, 0, n - 1) || !isInt(q.n, 1, 1000) || !isInt(q.from, -1, n - 1)) return null;
    if (!WHYS.includes(q.why as DueWhy) || !(q.done === null || SETTLES.includes(q.done as Settle))) return null;
    if (!(q.dare === null || (typeof q.dare === 'string' && DARE_BY_ID.has(q.dare)))) return null;
    due.push({ seat: q.seat, n: q.n, from: q.from, why: q.why as DueWhy, dare: q.dare as string | null, done: q.done as Settle | null });
  }

  let last: Last | null = null;
  if (p.last !== null) {
    const l = p.last;
    if (!isObj(l) || !KINDS.includes(l.k as LastKind)) return null;
    if (!isInt(l.seat, 0, n - 1) || !isInt(l.n, 0, 1000) || !isInt(l.round, 0, 5)) return null;
    if (typeof l.ok !== 'boolean') return null;
    if (!(l.g === null || (typeof l.g === 'string' && GUESSES.includes(l.g)))) return null;
    let card: Card | null = null;
    if (l.card !== null) {
      card = parseCard(l.card);
      if (!card) return null;
    }
    const run = parseCards(l.run, 5, false);
    if (!run) return null;
    last = { k: l.k as LastKind, seat: l.seat, n: l.n, ok: l.ok, card, g: l.g as string | null, round: l.round, run: run as Card[] };
  }

  if (!Array.isArray(p.reveals) || p.reveals.length > n) return null;
  const reveals: Reveal[] = [];
  for (const r of p.reveals) {
    if (!isObj(r) || !isInt(r.seat, 0, n - 1) || typeof r.truth !== 'boolean') return null;
    if (!isIntArray(r.by, null, 0, n - 1) || r.by.length > n) return null;
    reveals.push({ seat: r.seat, truth: r.truth, by: r.by });
  }

  const counts = (v: unknown): v is number[] => isIntArray(v, n, 0, 100_000);
  if (!counts(p.drinks) || !counts(p.waters) || !counts(p.gave) || !counts(p.bluffs) || !counts(p.caught)) return null;
  const flags = (v: unknown): v is boolean[] => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'boolean');
  if (!flags(p.gone) || !flags(p.decided)) return null;
  if (!Array.isArray(p.marks) || p.marks.length !== n) return null;
  if (!p.marks.every((m) => Array.isArray(m) && m.length <= WARM_ROUNDS && boolNullArray(m, m.length))) return null;
  if (!(p.endReason === null || REASONS.includes(p.endReason as EndReason))) return null;

  // Redaction contract: hidden hands (nulls) only exist in liar mode.
  if (!p.liar && hands.some((h) => h.some((c) => c === null))) return null;
  if (!p.liar && (p.claims.some((v) => v !== null) || p.calls.some((v) => v !== null))) return null;

  let priv: BusPriv | null = null;
  if (x.priv !== null && x.priv !== undefined) {
    if (!isObj(x.priv) || !p.liar) return null;
    const hand = parseCards(x.priv.hand, 4, false);
    if (!hand) return null;
    const { claim, call } = x.priv;
    if (!(claim === null || typeof claim === 'boolean') || !(call === null || isInt(call, -1, n - 1))) return null;
    priv = { hand: hand as Card[], claim, call };
  }

  return {
    pub: {
      n,
      liar: p.liar,
      phase: p.phase as Phase,
      sub: p.sub as Sub,
      round: p.round,
      turn: p.turn,
      limitMs: p.limitMs,
      timer: p.timer,
      hands,
      pyr,
      rows: p.rows,
      flipped: p.flipped,
      owed,
      due,
      decided: p.decided,
      claims: p.claims,
      calls: p.calls as (number | null)[],
      rider: p.rider,
      riderWhy: p.riderWhy as RiderWhy,
      need: p.need,
      streak: streak as Card[],
      flips: p.flips,
      runs: p.runs,
      last,
      reveals,
      drinks: p.drinks,
      waters: p.waters,
      marks: p.marks as (boolean | null)[][],
      gave: p.gave,
      bluffs: p.bluffs,
      caught: p.caught,
      gone: p.gone,
      endReason: p.endReason as EndReason | null,
    },
    priv,
  };
}

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: BusState, seat: Seat, now: number): BusState | null {
  if (s.phase === 'over' || seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const next = skipped(s, seat);
  return next && clocked(s, next, now);
}

function skipped(s: BusState, seat: Seat): BusState | null {
  switch (s.sub) {
    case 'give':
      return s.owed[0]?.seat === seat ? proceed({ ...s, owed: s.owed.slice(1) }) : null;
    case 'take':
      return s.due.some((d) => d.seat === seat && d.done === null) ? proceed(forgive(s, seat)) : null;
    case 'claim':
      return s.claims[seat] === null ? settleLiar({ ...s, claims: s.claims.map((c, i) => (i === seat ? false : c)) }) : null;
    case 'call':
      return s.calls[seat] === null ? settleLiar({ ...s, calls: s.calls.map((c, i) => (i === seat ? -1 : c)) }) : null;
    case 'guess':
      if (s.phase === 'bus') return seat === s.rider ? over(s, 'asleep') : null;
      if (seat !== s.turn) return null;
      // They still get their card: later rounds compare with it.
      return advanceWarm({ ...dealWarm(s, seat, () => null).base, last: null });
    default:
      // flip and board wait for a tap from anybody: the skip is that tap.
      return step(s, seat, { t: s.sub });
  }
}

export function summary(p: BusPub): ViewSummary {
  const scores = p.drinks.slice();
  const none = p.drinks.map(() => 0);
  const base = { passTo: null, scores, drinks: p.drinks.slice(), counts: { shots: none, finishes: none, waters: p.waters.slice() } };
  if (p.phase === 'over') return { ...base, toAct: [], status: 'End of the line', outcome: outcome(p) };
  const everyone = p.gone.map((_, i) => i).filter((i) => !p.gone[i]);
  const status =
    p.phase === 'warm'
      ? `Warm-up, round ${p.round} of ${WARM_ROUNDS}`
      : p.phase === 'pyr'
        ? `Pyramid, card ${Math.min(p.flipped + (p.sub === 'flip' ? 1 : 0), p.pyr.length)} of ${p.pyr.length}`
        : `The bus, ${p.streak.length} of ${p.need} stops`;
  let toAct: Seat[];
  switch (p.sub) {
    case 'guess':
      toAct = [p.phase === 'bus' ? p.rider : p.turn];
      break;
    case 'give':
      toAct = p.owed.slice(0, 1).map((o) => o.seat);
      break;
    case 'take':
      toAct = [...new Set(p.due.filter((d) => d.done === null).map((d) => d.seat))];
      break;
    case 'claim':
    case 'call':
      toAct = everyone.filter((i) => !p.decided[i]);
      break;
    default:
      toAct = everyone;
  }
  // Drinking up, turning a card or boarding is not a turn.
  return { ...base, toAct, status, quiet: p.sub === 'take' || p.sub === 'flip' || p.sub === 'board', outcome: null };
}

function outcome(p: BusPub): Outcome {
  const rider = seatToken(p.rider);
  const flips = p.flips === 1 ? '1 flip' : `${p.flips} flips`;
  switch (p.endReason) {
    case 'bus':
      return { winners: [], title: 'End of the line!', text: `${rider} got off the bus after ${flips}.` };
    case 'breakdown':
      return { winners: [], title: 'The bus broke down!', text: `That is ${BUS_CAP} flips, so ${rider} walks home.` };
    case 'asleep':
      return { winners: [], title: 'Asleep on the back seat', text: `${rider} stopped answering, so the ride is over.` };
    case 'ended':
      return { winners: [], title: 'Everybody off!', text: 'The ride was ended early.' };
    default:
      return p.gone[p.rider] && p.gone.filter((g) => !g).length > 1
        ? { winners: [], title: 'Everybody off!', text: `${rider} left while riding the bus.` }
        : { winners: [], title: 'Everybody off!', text: 'Not enough passengers left to go on.' };
  }
}

export const engine: GameEngine<BusState, BusAction, BusPub, BusPriv, BusSettings> = {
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
