import { seatTokens } from '../outcome';
import { eligible, pickPrompt } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, parseRules, type Level, type NightRules } from '../../drink/night';
import { makeRng } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
import { bool, isInt, isIntArray, isObj, isStr, pick } from '../util';
import { ALL_PROMPTS, PROMPT_BY_ID, type MLPrompt } from './prompts';

// ---- settings ---------------------------------------------------------------------------------

export type RoundsOpt = 10 | 15 | 20 | 30 | 'endless';
export type VoteTimerOpt = 20 | 30 | 60;

export interface MLSettings {
  night: NightRules;
  rounds: RoundsOpt;
  ramp: boolean;
  voteTimerSec: VoteTimerOpt;
}

export const DEFAULT_SETTINGS: MLSettings = {
  night: DEFAULT_RULES,
  rounds: 15,
  ramp: true,
  voteTimerSec: 30,
};

export function parseSettings(x: unknown): MLSettings {
  const o = isObj(x) ? x : {};
  return {
    night: parseRules(o.night),
    rounds: pick(o.rounds, [10, 15, 20, 30, 'endless'] as const, DEFAULT_SETTINGS.rounds),
    ramp: bool(o.ramp, DEFAULT_SETTINGS.ramp),
    voteTimerSec: pick(o.voteTimerSec, [20, 30, 60] as const, DEFAULT_SETTINGS.voteTimerSec),
  };
}

/** Target level for `round` given `rounds`, `maxLevel`, and `ramp`. */
export function scheduledLevel(round: number, rounds: RoundsOpt, maxLevel: Level, ramp: boolean): Level {
  if (!ramp) return maxLevel;
  const span = rounds === 'endless' ? 15 : rounds;
  if (span <= 1) return maxLevel;
  const frac = Math.max(0, Math.min(1, (round - 1) / (span - 1)));
  return Math.max(1, Math.min(maxLevel, Math.round(1 + (maxLevel - 1) * frac))) as Level;
}

// ---- pacing -----------------------------------------------------------------------------------

/** How long each ballot stays up while they are read out (ms). The UI uses the same number as the host. */
export const ballotMs = (ballots: number): number => Math.max(320, Math.min(900, Math.round(5200 / Math.max(1, ballots))));
/** The drum roll between the last ballot read out and the envelope opening. */
export const DRUMROLL_MS = 1700;
/** From the start of the count to the open envelope. */
export const countMs = (ballots: number): number => (ballots === 0 ? 900 : ballotMs(ballots) * ballots + DRUMROLL_MS);
/** Online: nobody can move on until the open envelope has been up this long. */
export const READ_MS = 2500;
/** Online: time to check your ballot again after somebody left. */
export const RECAST_MS = 15_000;
/** Pass & play: how long a voter sees the sealed ballot before the curtain comes up. */
export const LINGER_MS = 1500;
/** Awards listed in the programme at the end (the latest ones, for very long endless shows). */
export const MAX_AWARDS = 80;

// ---- state & actions --------------------------------------------------------------------------

export type Phase = 'vote' | 'reveal' | 'over';
/**
 * Steps of a reveal. 'sealed' (one phone only): all ballots are in, the phone goes back to the middle. 'counting':
 * ballots are read out. 'opened': the envelope is open and the votes count. 'ready': the table may move on.
 */
export type Stage = 'sealed' | 'counting' | 'opened' | 'ready';
export type EndReason = 'rounds' | 'ended' | 'empty' | 'left';

export interface DrinkerBreakdown {
  seat: Seat;
  base: Drink | null;
  tax: Drink | null;
  units: number;
}

export interface RevealSummary {
  counts: number[];
  voters: Seat[][];
  topSeats: Seat[];
  unanimous: boolean;
  selfVoters: Seat[];
  drinkers: DrinkerBreakdown[];
}

/** One category that was decided. */
export interface Award {
  round: number;
  promptId: string;
  hot: boolean;
  /** Winner(s): several on a tie. */
  seats: Seat[];
  votes: number;
  cast: number;
  unanimous: boolean;
}

/** End-of-show figures, public only once the match is over. */
export interface FinalStats {
  awards: Award[];
  /** Per seat: categories won, votes for themselves, votes that went to the winner. */
  won: number[];
  selfs: number[];
  jury: number[];
}

export interface MLState {
  n: number;
  rng: number;
  mode: PlayMode;
  settings: MLSettings;
  round: number;
  level: Level;
  /** Turn it up / calm down: added to the scheduled level. */
  levelOffset: number;
  hotTake: boolean;
  promptId: string | null;
  promptLevel: Level;
  /** Categories used so far, oldest first (each id once). */
  usedIds: string[];
  phase: Phase;
  stage: Stage | null;
  /** Host time when the current stage ends by itself (0 = it does not). */
  stageUntil: number;
  /** Secret until the count. After a recast, a kept ballot stays here although `voted` is false again. */
  votes: (Seat | null)[];
  voted: boolean[];
  /** Secret: this seat's ballot named somebody who left. */
  lost: boolean[];
  /** Somebody left during this vote: everybody may check their ballot again. */
  recast: Seat | null;
  passSeat: Seat | null;
  timerSeq: number;
  voteDeadline: number;
  limitMs: number;
  reveal: RevealSummary | null;
  /** Drinkers of this reveal who swapped to water. */
  water: boolean[];
  scores: number[];
  drinks: number[];
  /** Drinks behind `drinks`, by type. */
  shots: number[];
  waters: number[];
  final: FinalStats;
  gone: boolean[];
  endReason: EndReason | null;
}

export type MLAction =
  | { t: 'vote'; target: Seat }
  /** One phone: the phone is back in the middle ('sealed'), or skip to the envelope ('counting'). */
  | { t: 'open' }
  /** The acting seat drinks water instead (or not after all). */
  | { t: 'water'; on: boolean }
  | { t: 'next' }
  | { t: 'level'; delta: 1 | -1 }
  | { t: 'end' };

export function parseAction(x: unknown): MLAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'vote':
      return isInt(x.target, 0, 15) ? { t: 'vote', target: x.target } : null;
    case 'water':
      return typeof x.on === 'boolean' ? { t: 'water', on: x.on } : null;
    case 'level':
      return x.delta === 1 || x.delta === -1 ? { t: 'level', delta: x.delta } : null;
    case 'open':
    case 'next':
    case 'end':
      return { t: x.t };
    default:
      return null;
  }
}

// ---- views ------------------------------------------------------------------------------------

export interface MLPub {
  n: number;
  round: number;
  rounds: RoundsOpt;
  level: Level;
  maxLevel: Level;
  hotTake: boolean;
  promptId: string | null;
  promptLevel: Level;
  phase: Phase;
  stage: Stage | null;
  voted: boolean[];
  /** Somebody left during this vote, so ballots are open again. */
  recast: Seat | null;
  passTo: Seat | null;
  timer: number | null;
  limitMs: number;
  /** Null until the count starts. */
  reveal: RevealSummary | null;
  water: boolean[];
  /** Votes received. A round's votes are added when its envelope is open, never during the count. */
  scores: number[];
  drinks: number[];
  shots: number[];
  waters: number[];
  gone: boolean[];
  endReason: EndReason | null;
  final: FinalStats | null;
}

export interface MLPriv {
  vote: Seat | null;
  /** Your ballot named somebody who left: it no longer counts. */
  lost: boolean;
}

export type MLView = PartyView<MLPub, MLPriv>;

function cloneReveal(r: RevealSummary | null): RevealSummary | null {
  if (!r) return null;
  return {
    counts: r.counts.slice(),
    voters: r.voters.map((v) => v.slice()),
    topSeats: r.topSeats.slice(),
    unanimous: r.unanimous,
    selfVoters: r.selfVoters.slice(),
    drinkers: r.drinkers.map((d) => ({ ...d })),
  };
}

function cloneFinal(f: FinalStats): FinalStats {
  return { awards: f.awards.map((a) => ({ ...a, seats: a.seats.slice() })), won: f.won.slice(), selfs: f.selfs.slice(), jury: f.jury.slice() };
}

export function publicView(s: MLState): MLPub {
  const isVote = s.phase === 'vote';
  const timed = isVote && s.mode === 'online';
  return {
    n: s.n,
    round: s.round,
    rounds: s.settings.rounds,
    level: s.level,
    maxLevel: s.settings.night.level,
    hotTake: s.hotTake,
    promptId: s.promptId,
    promptLevel: s.promptLevel,
    phase: s.phase,
    stage: s.stage,
    voted: s.voted.slice(),
    recast: isVote ? s.recast : null,
    passTo: isVote && s.mode === 'pass' ? s.passSeat : null,
    timer: timed ? s.timerSeq : null,
    limitMs: timed ? s.limitMs : 0,
    reveal: isVote || s.stage === 'sealed' ? null : cloneReveal(s.reveal),
    water: s.water.slice(),
    scores: s.scores.slice(),
    drinks: s.drinks.slice(),
    shots: s.shots.slice(),
    waters: s.waters.slice(),
    gone: s.gone.slice(),
    endReason: s.endReason,
    final: s.phase === 'over' ? cloneFinal(s.final) : null,
  };
}

export function privateView(s: MLState, seat: Seat): MLPriv | null {
  if (s.phase !== 'vote' || seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const vote = s.votes[seat] ?? null;
  const lost = s.lost[seat] ?? false;
  return vote === null && !lost ? null : { vote, lost };
}

const PHASES: readonly Phase[] = ['vote', 'reveal', 'over'];
const STAGES: readonly Stage[] = ['sealed', 'counting', 'opened', 'ready'];
const END_REASONS: readonly EndReason[] = ['rounds', 'ended', 'empty', 'left'];

function parseReveal(x: unknown, n: number): RevealSummary | null {
  if (!isObj(x)) return null;
  if (!isIntArray(x.counts, n, 0, n)) return null;
  if (!Array.isArray(x.voters) || x.voters.length !== n) return null;
  const voters: Seat[][] = [];
  for (const row of x.voters) {
    if (!isIntArray(row, null, 0, n - 1) || row.length > n) return null;
    voters.push(row);
  }
  if (!isIntArray(x.topSeats, null, 0, n - 1) || x.topSeats.length > n) return null;
  if (typeof x.unanimous !== 'boolean') return null;
  if (!isIntArray(x.selfVoters, null, 0, n - 1) || x.selfVoters.length > n) return null;
  if (!Array.isArray(x.drinkers) || x.drinkers.length > n) return null;

  const drinkers: DrinkerBreakdown[] = [];
  for (const d of x.drinkers) {
    if (!isObj(d) || !isInt(d.seat, 0, n - 1) || !isInt(d.units, 0, 100)) return null;
    const base = d.base === null ? null : parseDrink(d.base);
    if (d.base !== null && !base) return null;
    const tax = d.tax === null ? null : parseDrink(d.tax);
    if (d.tax !== null && !tax) return null;
    drinkers.push({ seat: d.seat, base, tax, units: d.units });
  }

  return {
    counts: x.counts,
    voters,
    topSeats: x.topSeats,
    unanimous: x.unanimous,
    selfVoters: x.selfVoters,
    drinkers,
  };
}

const isFlags = (x: unknown, n: number): x is boolean[] => Array.isArray(x) && x.length === n && x.every((v) => typeof v === 'boolean');

function parseFinal(x: unknown, n: number): FinalStats | null {
  if (!isObj(x) || !Array.isArray(x.awards) || x.awards.length > MAX_AWARDS) return null;
  if (!isIntArray(x.won, n, 0, 1_000_000) || !isIntArray(x.selfs, n, 0, 1_000_000) || !isIntArray(x.jury, n, 0, 1_000_000)) return null;
  const awards: Award[] = [];
  for (const a of x.awards) {
    if (!isObj(a) || !isInt(a.round, 1, 100_000) || !isStr(a.promptId, 64) || !PROMPT_BY_ID.has(a.promptId)) return null;
    if (typeof a.hot !== 'boolean' || typeof a.unanimous !== 'boolean') return null;
    if (!isIntArray(a.seats, null, 0, n - 1) || a.seats.length > n || !isInt(a.votes, 1, n) || !isInt(a.cast, 1, n)) return null;
    awards.push({ round: a.round, promptId: a.promptId, hot: a.hot, seats: a.seats, votes: a.votes, cast: a.cast, unanimous: a.unanimous });
  }
  return { awards, won: x.won, selfs: x.selfs, jury: x.jury };
}

export function parseView(x: unknown): MLView | null {
  if (!isObj(x) || !isObj(x.pub)) return null;
  const p = x.pub;
  if (!isInt(p.n, 3, 16)) return null;
  const n = p.n;
  if (!isInt(p.round, 1, 100_000)) return null;
  if (p.rounds !== 10 && p.rounds !== 15 && p.rounds !== 20 && p.rounds !== 30 && p.rounds !== 'endless') return null;
  if (!isInt(p.maxLevel, 1, 4) || !isInt(p.level, 1, p.maxLevel)) return null;
  if (typeof p.hotTake !== 'boolean') return null;
  if (!(p.promptId === null || (isStr(p.promptId, 64) && PROMPT_BY_ID.has(p.promptId)))) return null;
  if (!isInt(p.promptLevel, 1, p.maxLevel)) return null;
  if (!PHASES.includes(p.phase as Phase)) return null;
  if (!(p.stage === null || STAGES.includes(p.stage as Stage)) || (p.phase === 'reveal') !== (p.stage !== null)) return null;
  if (!isFlags(p.voted, n) || !isFlags(p.water, n)) return null;
  if (!(p.recast === null || isInt(p.recast, 0, n - 1))) return null;
  if (!(p.passTo === null || isInt(p.passTo, 0, n - 1))) return null;
  if (!(p.timer === null || isInt(p.timer, 0, 1_000_000))) return null;
  if (!isInt(p.limitMs, 0, 120_000)) return null;

  let reveal: RevealSummary | null = null;
  if (p.phase === 'vote' || p.stage === 'sealed') {
    if (p.reveal !== null) return null;
  } else if (p.reveal !== null) {
    reveal = parseReveal(p.reveal, n);
    if (!reveal) return null;
  } else if (p.phase === 'reveal') {
    return null;
  }

  if (!isIntArray(p.scores, n, 0, 1_000_000)) return null;
  if (!isIntArray(p.drinks, n, 0, 1_000_000)) return null;
  if (!isIntArray(p.shots, n, 0, 1_000_000) || !isIntArray(p.waters, n, 0, 1_000_000)) return null;
  if (!isFlags(p.gone, n)) return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;

  let final: FinalStats | null = null;
  if (p.phase === 'over') {
    final = parseFinal(p.final, n);
    if (!final) return null;
  } else if (p.final !== null) {
    return null;
  }

  let priv: MLPriv | null = null;
  if (x.priv !== null && x.priv !== undefined) {
    const q = x.priv;
    if (!isObj(q) || !(q.vote === null || isInt(q.vote, 0, n - 1)) || typeof q.lost !== 'boolean') return null;
    priv = { vote: q.vote as Seat | null, lost: q.lost };
  }

  return {
    pub: {
      n,
      round: p.round,
      rounds: p.rounds,
      level: p.level as Level,
      maxLevel: p.maxLevel as Level,
      hotTake: p.hotTake,
      promptId: p.promptId,
      promptLevel: p.promptLevel as Level,
      phase: p.phase as Phase,
      stage: p.stage as Stage | null,
      voted: p.voted,
      recast: p.recast as Seat | null,
      passTo: p.passTo as Seat | null,
      timer: p.timer as number | null,
      limitMs: p.limitMs,
      reveal,
      water: p.water,
      scores: p.scores,
      drinks: p.drinks,
      shots: p.shots,
      waters: p.waters,
      gone: p.gone,
      endReason: p.endReason as EndReason | null,
      final,
    },
    priv,
  };
}

// ---- helpers ----------------------------------------------------------------------------------

const liveSeats = (n: number, gone: readonly boolean[]): Seat[] =>
  Array.from({ length: n }, (_, i) => i).filter((i) => !gone[i]);

function firstUnvotedSeat(n: number, gone: readonly boolean[], voted: readonly boolean[]): Seat | null {
  for (let i = 0; i < n; i++) {
    if (!gone[i] && !voted[i]) return i;
  }
  return null;
}

const clampLevel = (l: number, maxLevel: Level): Level => Math.max(1, Math.min(maxLevel, l)) as Level;

/**
 * Draw a category at `targetLevel` or below. Once every such category has been used the deck is recycled: the oldest
 * half comes back first, so nothing repeats soon. Categories above the level are used only if there is nothing below.
 */
function drawPrompt(
  rules: NightRules,
  players: number,
  targetLevel: Level,
  usedIds: readonly string[],
  rng: ReturnType<typeof makeRng>,
): MLPrompt | undefined {
  const at = (l: number) => eligible(ALL_PROMPTS, rules, { level: l as Level, minLevel: l as Level, players });
  for (let l: number = targetLevel; l >= 1; l--) {
    const picked = pickPrompt(rng, at(l), usedIds);
    if (picked) return picked;
  }
  let pool = eligible(ALL_PROMPTS, rules, { level: targetLevel, players });
  for (let l = targetLevel + 1; pool.length === 0 && l <= rules.level; l++) pool = at(l);
  if (pool.length === 0) return undefined;
  const age = new Map(usedIds.map((id, i) => [id, i]));
  const oldest = pool.slice().sort((a, b) => (age.get(a.id) ?? -1) - (age.get(b.id) ?? -1));
  return pickPrompt(rng, oldest.slice(0, Math.ceil(oldest.length / 2)));
}

function finish(s: MLState, endReason: EndReason): MLState {
  return { ...s, phase: 'over', stage: null, stageUntil: 0, passSeat: null, voteDeadline: 0, endReason };
}

function startRound(s: MLState, round: number, now: number): MLState {
  const rng = makeRng(s.rng);
  const live = liveSeats(s.n, s.gone);
  const maxLevel = s.settings.night.level;
  const level = clampLevel(scheduledLevel(round, s.settings.rounds, maxLevel, s.settings.ramp) + s.levelOffset, maxLevel);
  const drawn = drawPrompt(s.settings.night, live.length, level, s.usedIds, rng);
  if (!drawn) return finish({ ...s, rng: rng.state(), round, level }, 'empty');

  const none = Array<boolean>(s.n).fill(false);
  const online = s.mode === 'online';
  const limitMs = online ? s.settings.voteTimerSec * 1000 : 0;
  return {
    ...s,
    rng: rng.state(),
    round,
    level,
    hotTake: round % 5 === 0,
    promptId: drawn.id,
    promptLevel: drawn.level,
    usedIds: [...s.usedIds.filter((id) => id !== drawn.id), drawn.id],
    phase: 'vote',
    stage: null,
    stageUntil: 0,
    votes: Array<Seat | null>(s.n).fill(null),
    voted: none,
    lost: none,
    recast: null,
    passSeat: online ? null : firstUnvotedSeat(s.n, s.gone, none),
    timerSeq: online ? s.timerSeq + 1 : s.timerSeq,
    voteDeadline: online ? now + limitMs : 0,
    limitMs,
    reveal: null,
    water: none,
  };
}

/** Everybody has voted (or time is up): work out the result. It stays secret until the count starts. */
function resolveVoting(s: MLState, now: number): MLState {
  const rules = s.settings.night;
  const live = liveSeats(s.n, s.gone);
  const voters: Seat[][] = Array.from({ length: s.n }, () => []);

  for (const voter of live) {
    const target = s.votes[voter];
    if (target !== null && target !== undefined && target >= 0 && target < s.n && !s.gone[target]) {
      voters[target]!.push(voter);
    }
  }

  const counts = voters.map((arr) => arr.length);
  const totalCast = counts.reduce((a, b) => a + b, 0);
  const maxVotes = Math.max(0, ...counts);
  const topSeats = maxVotes > 0 ? live.filter((i) => counts[i] === maxVotes) : [];
  const unanimous = live.length >= 2 && totalCast === live.length && topSeats.length === 1 && maxVotes === live.length;
  const selfVoters = live.filter((i) => s.votes[i] === i);

  const topSet = new Set(topSeats);
  const selfSet = new Set(selfVoters);

  const topDrink: Drink | null =
    maxVotes > 0
      ? unanimous
        ? rules.shots
          ? { k: 'shot' }
          : scaleDrink({ k: 'sip', n: 5 }, rules)
        : scaleDrink({ k: 'sip', n: maxVotes }, rules)
      : null;

  const taxDrink: Drink = scaleDrink({ k: 'sip', n: 1 }, rules);

  const drinkers: DrinkerBreakdown[] = [];
  for (const seat of live) {
    const isTop = topSet.has(seat);
    const isSelf = selfSet.has(seat);
    if (!isTop && !isSelf) continue;
    const base = isTop ? topDrink : null;
    const tax = isSelf ? taxDrink : null;
    const units = (base ? drinkUnits(base) : 0) + (tax ? drinkUnits(tax) : 0);
    drinkers.push({ seat, base, tax, units });
  }

  const next: MLState = {
    ...s,
    phase: 'reveal',
    stage: 'sealed',
    stageUntil: 0,
    passSeat: null,
    voteDeadline: 0,
    reveal: { counts, voters, topSeats, unanimous, selfVoters, drinkers },
  };
  // One phone: the last voter still holds it, so wait until it is back in the middle.
  return s.mode === 'pass' ? next : startCount(next, now);
}

const ballotsIn = (r: RevealSummary | null): number => (r?.counts ?? []).reduce((a, b) => a + b, 0);

function startCount(s: MLState, now: number): MLState {
  return { ...s, stage: 'counting', stageUntil: now + countMs(ballotsIn(s.reveal)) };
}

/** Open the envelope: only now do this round's votes show up in the scores and the programme. */
function openEnvelope(s: MLState, now: number): MLState {
  const r = s.reveal;
  if (!r) return s;
  const plus = (a: number[], by: (i: Seat) => number) => a.map((v, i) => v + by(i));
  const f = s.final;
  const inTune = new Set(r.topSeats.flatMap((t) => r.voters[t] ?? []));
  const award: Award[] =
    r.topSeats.length > 0 && s.promptId !== null
      ? [{ round: s.round, promptId: s.promptId, hot: s.hotTake, seats: r.topSeats.slice(), votes: r.counts[r.topSeats[0]!] ?? 0, cast: ballotsIn(r), unanimous: r.unanimous }]
      : [];
  const online = s.mode === 'online';
  return {
    ...s,
    stage: online ? 'opened' : 'ready',
    stageUntil: online ? now + READ_MS : 0,
    scores: plus(s.scores, (i) => r.counts[i] ?? 0),
    final: {
      awards: [...f.awards, ...award].slice(-MAX_AWARDS),
      won: plus(f.won, (i) => (r.topSeats.includes(i) ? 1 : 0)),
      selfs: plus(f.selfs, (i) => (r.selfVoters.includes(i) ? 1 : 0)),
      jury: plus(f.jury, (i) => (inTune.has(i) ? 1 : 0)),
    },
  };
}

/** Everybody who had to drink did (or had water). */
function pour(s: MLState): MLState {
  const drinks = s.drinks.slice();
  const shots = s.shots.slice();
  const waters = s.waters.slice();
  for (const d of s.reveal?.drinkers ?? []) {
    if (s.gone[d.seat]) continue;
    if (s.water[d.seat]) {
      waters[d.seat]!++;
      continue;
    }
    drinks[d.seat]! += d.units;
    if (d.base?.k === 'shot') shots[d.seat]!++;
  }
  return { ...s, drinks, shots, waters };
}

/** The match ends in the middle of a reveal: what the table has seen still counts. */
function settle(s: MLState, now: number): MLState {
  if (s.stage === 'counting') return openEnvelope(s, now);
  return s.stage === 'opened' || s.stage === 'ready' ? pour(s) : s;
}

// ---- engine -----------------------------------------------------------------------------------

export function init(
  players: PlayerInfo[],
  rawSettings: MLSettings,
  seed: number,
  now: number,
  mode: PlayMode = 'online',
): MLState {
  const n = players.length;
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const level = scheduledLevel(1, settings.rounds, settings.night.level, settings.ramp);
  const base: MLState = {
    n,
    rng: rng.state(),
    mode,
    settings,
    round: 1,
    level,
    levelOffset: 0,
    hotTake: false,
    promptId: null,
    promptLevel: level,
    usedIds: [],
    phase: 'vote',
    stage: null,
    stageUntil: 0,
    votes: Array<Seat | null>(n).fill(null),
    voted: Array<boolean>(n).fill(false),
    lost: Array<boolean>(n).fill(false),
    recast: null,
    passSeat: null,
    timerSeq: 0,
    voteDeadline: 0,
    limitMs: 0,
    reveal: null,
    water: Array<boolean>(n).fill(false),
    scores: Array<number>(n).fill(0),
    drinks: Array<number>(n).fill(0),
    shots: Array<number>(n).fill(0),
    waters: Array<number>(n).fill(0),
    final: { awards: [], won: Array<number>(n).fill(0), selfs: Array<number>(n).fill(0), jury: Array<number>(n).fill(0) },
    gone: Array<boolean>(n).fill(false),
    endReason: null,
  };
  return startRound(base, 1, now);
}

export function apply(s: MLState, seat: Seat, a: MLAction, now: number): MLState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;

  switch (a.t) {
    case 'vote': {
      if (s.phase !== 'vote') return null;
      if (a.target < 0 || a.target >= s.n || s.gone[a.target]) return null;
      if (s.voted[seat]) return null;
      if (s.mode === 'pass' && seat !== s.passSeat) return null;

      const votes = s.votes.slice();
      const voted = s.voted.slice();
      const lost = s.lost.slice();
      votes[seat] = a.target;
      voted[seat] = true;
      lost[seat] = false;

      const next: MLState = { ...s, votes, voted, lost };
      if (liveSeats(s.n, s.gone).every((i) => voted[i])) return resolveVoting(next, now);
      return s.mode === 'pass' ? { ...next, passSeat: firstUnvotedSeat(s.n, s.gone, voted) } : next;
    }

    case 'open': {
      if (s.phase !== 'reveal' || s.mode !== 'pass') return null;
      if (s.stage === 'sealed') return startCount(s, now);
      return s.stage === 'counting' ? openEnvelope(s, now) : null;
    }

    case 'water': {
      if (s.phase !== 'reveal' || (s.stage !== 'opened' && s.stage !== 'ready')) return null;
      if (s.water[seat] === a.on || !s.reveal?.drinkers.some((d) => d.seat === seat)) return null;
      return { ...s, water: s.water.map((w, i) => (i === seat ? a.on : w)) };
    }

    case 'next': {
      if (s.phase !== 'reveal' || s.stage !== 'ready') return null;
      const done = pour(s);
      if (s.settings.rounds !== 'endless' && s.round >= s.settings.rounds) return finish(done, 'rounds');
      return startRound(done, s.round + 1, now);
    }

    case 'level': {
      const maxLevel = s.settings.night.level;
      const level = clampLevel(s.level + a.delta, maxLevel);
      if (level === s.level) return null;
      return { ...s, level, levelOffset: level - scheduledLevel(s.round, s.settings.rounds, maxLevel, s.settings.ramp) };
    }

    case 'end':
      return finish(settle(s, now), 'ended');
  }
}

export function tick(s: MLState, now: number): MLState | null {
  if (s.phase === 'vote') return s.voteDeadline > 0 && now >= s.voteDeadline ? resolveVoting(s, now) : null;
  if (s.phase !== 'reveal' || s.stageUntil <= 0 || now < s.stageUntil) return null;
  return hurry(s, now);
}

/**
 * A player left. During a vote, ballots that named them are void. Who that concerns must stay secret, so the vote opens
 * again for everybody: a ballot that is still valid counts as it is unless its owner changes it before time is up.
 */
export function leave(s: MLState, seat: Seat, now: number): MLState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  const next: MLState = { ...s, gone };
  if (s.phase === 'over') return next;

  const remaining = liveSeats(s.n, gone);
  if (remaining.length < 2) return finish(settle(next, now), 'left');
  if (s.phase !== 'vote') return next;

  const started = s.recast !== null || remaining.some((i) => s.voted[i]);
  const votes = s.votes.map((v, i) => (i === seat || v === seat ? null : v));
  const lost = s.lost.map((l, i) => i !== seat && (l || s.votes[i] === seat));
  const voted = Array<boolean>(s.n).fill(false);
  const open: MLState = { ...next, votes, lost, voted };
  if (s.mode === 'pass') return { ...open, recast: started ? seat : null, passSeat: firstUnvotedSeat(s.n, gone, voted) };
  if (!started) return open;
  const voteDeadline = Math.max(s.voteDeadline, now + RECAST_MS);
  return { ...open, recast: seat, voteDeadline, limitMs: voteDeadline - now, timerSeq: s.timerSeq + 1 };
}

/** One step on in the reveal: ballots, envelope, then the Next button. Null once it is ready. */
function hurry(s: MLState, now: number): MLState | null {
  if (s.stage === 'sealed') return startCount(s, now);
  if (s.stage === 'counting') return openEnvelope(s, now);
  return s.stage === 'opened' ? { ...s, stage: 'ready', stageUntil: 0 } : null;
}

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: MLState, seat: Seat, now: number): MLState | null {
  if (s.phase === 'reveal') return s.gone[seat] ? null : hurry(s, now);
  if (s.phase !== 'vote' || s.gone[seat] || s.voted[seat]) return null;
  const voted = s.voted.slice();
  voted[seat] = true; // counted as a blank vote
  const next: MLState = { ...s, voted };
  return liveSeats(s.n, s.gone).every((i) => voted[i]) ? resolveVoting(next, now) : next;
}

const STAGE_TEXT: Record<Stage, string> = { sealed: 'Votes in', counting: 'Counting', opened: 'Result', ready: 'Result' };

export function summary(p: MLPub): ViewSummary {
  const live = liveSeats(p.n, p.gone);
  const base = {
    scores: p.scores.slice(),
    drinks: p.drinks.slice(),
    counts: { shots: p.shots.slice(), finishes: p.shots.map(() => 0), waters: p.waters.slice() },
    quiet: true, // several people act at once, and the last voter is usually already choosing
  };
  if (p.phase === 'over') return { ...base, toAct: [], passTo: null, status: 'The show is over', outcome: outcome(p) };

  const at = p.rounds === 'endless' ? `No. ${p.round}` : `${p.round} of ${p.rounds}`;
  if (p.phase === 'vote') {
    return {
      ...base,
      toAct: p.passTo !== null ? [p.passTo] : live.filter((i) => !p.voted[i]),
      passTo: p.passTo,
      lingerMs: LINGER_MS,
      status: `${at} · Voting`,
      outcome: null,
    };
  }
  return { ...base, toAct: live, passTo: null, status: `${at} · ${STAGE_TEXT[p.stage ?? 'ready']}`, outcome: null };
}

/** Star(s) of the night: most votes over the whole show, among the players who are still here. */
export function stars(p: Pick<MLPub, 'n' | 'scores' | 'gone'>): Seat[] {
  const live = liveSeats(p.n, p.gone);
  const max = Math.max(0, ...live.map((i) => p.scores[i] ?? 0));
  return max > 0 ? live.filter((i) => p.scores[i] === max) : [];
}

function endText(p: MLPub): string {
  const done = p.final?.awards.length ?? 0;
  const given = done === 1 ? '1 award' : `${done} awards`;
  switch (p.endReason) {
    case 'ended':
      return `The show was ended early, after ${given}.`;
    case 'left':
      return `Too many players left to go on. ${given} handed out.`;
    case 'empty':
      return 'No category fits tonight’s settings.';
    default:
      return `All ${p.round} categories are decided.`;
  }
}

/** Nobody "wins": the title names whoever got the most votes, the text says why the show ended. */
function outcome(p: MLPub): Outcome {
  const top = stars(p);
  const votes = p.scores[top[0] ?? 0] ?? 0;
  const title =
    top.length === 0 ? 'That was the show!' : top.length > 2 ? `${top.length} stars of the night` : `${top.length > 1 ? 'Stars' : 'Star'} of the night: ${seatTokens(top)}`;
  const most = top.length === 0 ? '' : ` Most votes: ${votes}${top.length > 1 ? ' each' : ''}.`;
  return { winners: [], title, text: endText(p) + most };
}

export const engine: GameEngine<MLState, MLAction, MLPub, MLPriv, MLSettings> = {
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
