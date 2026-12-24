import { seatTokens } from '../outcome';
import { eligible, pickPrompt } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, LEVELS, parseRules, type Level, type NightRules } from '../../drink/night';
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

// ---- state & actions --------------------------------------------------------------------------

export type Phase = 'vote' | 'reveal' | 'over';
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

export interface MLState {
  n: number;
  rng: number;
  mode: PlayMode;
  settings: MLSettings;
  round: number;
  level: Level;
  hotTake: boolean;
  promptId: string | null;
  promptLevel: Level;
  usedIds: string[];
  phase: Phase;
  votes: (Seat | null)[];
  voted: boolean[];
  passSeat: Seat | null;
  timerSeq: number;
  voteDeadline: number;
  reveal: RevealSummary | null;
  scores: number[];
  drinks: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export type MLAction =
  | { t: 'vote'; target: Seat }
  | { t: 'next'; water?: Seat[] }
  | { t: 'end' };

function parseSeatList(x: unknown): Seat[] | null {
  if (x === undefined) return [];
  if (!isIntArray(x, null, 0, 15) || x.length > 16) return null;
  return [...new Set(x)];
}

export function parseAction(x: unknown): MLAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'vote':
      return isInt(x.target, 0, 15) ? { t: 'vote', target: x.target } : null;
    case 'next': {
      const water = parseSeatList(x.water);
      if (water === null) return null;
      return water.length > 0 ? { t: 'next', water } : { t: 'next' };
    }
    case 'end':
      return { t: 'end' };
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
  voted: boolean[];
  passTo: Seat | null;
  timer: number | null;
  limitMs: number;
  reveal: RevealSummary | null;
  scores: number[];
  drinks: number[];
  gone: boolean[];
  endReason: EndReason | null;
}

export interface MLPriv {
  vote: Seat;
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

export function publicView(s: MLState): MLPub {
  const isVote = s.phase === 'vote';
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
    voted: s.voted.slice(),
    passTo: isVote && s.mode === 'pass' ? s.passSeat : null,
    timer: isVote && s.mode === 'online' ? s.timerSeq : null,
    limitMs: isVote && s.mode === 'online' ? s.settings.voteTimerSec * 1000 : 0,
    reveal: isVote ? null : cloneReveal(s.reveal),
    scores: s.scores.slice(),
    drinks: s.drinks.slice(),
    gone: s.gone.slice(),
    endReason: s.endReason,
  };
}

export function privateView(s: MLState, seat: Seat): MLPriv | null {
  if (s.phase !== 'vote' || seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const v = s.votes[seat];
  if (v === null || v === undefined) return null;
  return { vote: v };
}

const PHASES: readonly Phase[] = ['vote', 'reveal', 'over'];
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
  if (!Array.isArray(p.voted) || p.voted.length !== n || !p.voted.every((v) => typeof v === 'boolean')) return null;
  if (!(p.passTo === null || isInt(p.passTo, 0, n - 1))) return null;
  if (!(p.timer === null || isInt(p.timer, 0, 1_000_000))) return null;
  if (!isInt(p.limitMs, 0, 120_000)) return null;

  let reveal: RevealSummary | null = null;
  if (p.phase === 'vote') {
    if (p.reveal !== null) return null;
  } else if (p.reveal !== null) {
    reveal = parseReveal(p.reveal, n);
    if (!reveal) return null;
  }

  if (!isIntArray(p.scores, n, 0, 1_000_000)) return null;
  if (!isIntArray(p.drinks, n, 0, 1_000_000)) return null;
  if (!Array.isArray(p.gone) || p.gone.length !== n || !p.gone.every((v) => typeof v === 'boolean')) return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;

  let priv: MLPriv | null = null;
  if (x.priv !== null && x.priv !== undefined) {
    if (!isObj(x.priv) || !isInt(x.priv.vote, 0, n - 1)) return null;
    priv = { vote: x.priv.vote };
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
      voted: p.voted,
      passTo: p.passTo as Seat | null,
      timer: p.timer as number | null,
      limitMs: p.limitMs,
      reveal,
      scores: p.scores,
      drinks: p.drinks,
      gone: p.gone,
      endReason: p.endReason as EndReason | null,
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

function drawPrompt(
  rules: NightRules,
  players: number,
  targetLevel: Level,
  usedIds: readonly string[],
  rng: ReturnType<typeof makeRng>,
): { prompt: MLPrompt; recycled: boolean } | undefined {
  const order: Level[] = [targetLevel];
  for (let l = targetLevel - 1; l >= 1; l--) order.push(l as Level);
  for (let l = targetLevel + 1; l <= rules.level; l++) order.push(l as Level);

  for (const lvl of order) {
    const pool = eligible(ALL_PROMPTS, rules, { level: lvl, minLevel: lvl, players });
    const picked = pickPrompt(rng, pool, usedIds);
    if (picked) return { prompt: picked, recycled: false };
  }

  // If all eligible prompts were used once (e.g. long endless game), recycle excluding only the last card.
  const lastId = usedIds.length > 0 ? [usedIds[usedIds.length - 1]!] : [];
  for (const lvl of order) {
    const pool = eligible(ALL_PROMPTS, rules, { level: lvl, minLevel: lvl, players });
    const picked = pickPrompt(rng, pool, lastId);
    if (picked) return { prompt: picked, recycled: true };
  }
  const anyPool = eligible(ALL_PROMPTS, rules, { players });
  const anyPicked = pickPrompt(rng, anyPool);
  return anyPicked ? { prompt: anyPicked, recycled: true } : undefined;
}

function startRound(s: MLState, round: number, now: number): MLState {
  const rng = makeRng(s.rng);
  const live = liveSeats(s.n, s.gone);
  const level = scheduledLevel(round, s.settings.rounds, s.settings.night.level, s.settings.ramp);
  const drawn = drawPrompt(s.settings.night, live.length, level, s.usedIds, rng);
  if (!drawn) {
    return {
      ...s,
      rng: rng.state(),
      round,
      level,
      phase: 'over',
      passSeat: null,
      voteDeadline: 0,
      endReason: 'empty',
    };
  }

  const voted = Array<boolean>(s.n).fill(false);
  const votes = Array<Seat | null>(s.n).fill(null);
  const nextUsed = drawn.recycled ? [drawn.prompt.id] : [...s.usedIds, drawn.prompt.id];
  const timerSeq = s.mode === 'online' ? s.timerSeq + 1 : s.timerSeq;
  const voteDeadline = s.mode === 'online' ? now + s.settings.voteTimerSec * 1000 : 0;

  return {
    ...s,
    rng: rng.state(),
    round,
    level,
    hotTake: round % 5 === 0,
    promptId: drawn.prompt.id,
    promptLevel: drawn.prompt.level,
    usedIds: nextUsed,
    phase: 'vote',
    votes,
    voted,
    passSeat: s.mode === 'pass' ? firstUnvotedSeat(s.n, s.gone, voted) : null,
    timerSeq,
    voteDeadline,
    reveal: null,
  };
}

function resolveVoting(s: MLState): MLState {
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

  const nextScores = s.scores.map((sc, i) => sc + (counts[i] ?? 0));

  return {
    ...s,
    phase: 'reveal',
    passSeat: null,
    voteDeadline: 0,
    scores: nextScores,
    reveal: {
      counts,
      voters,
      topSeats,
      unanimous,
      selfVoters,
      drinkers,
    },
  };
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
    hotTake: false,
    promptId: null,
    promptLevel: level,
    usedIds: [],
    phase: 'vote',
    votes: Array<Seat | null>(n).fill(null),
    voted: Array<boolean>(n).fill(false),
    passSeat: null,
    timerSeq: 0,
    voteDeadline: 0,
    reveal: null,
    scores: Array<number>(n).fill(0),
    drinks: Array<number>(n).fill(0),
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
      votes[seat] = a.target;
      voted[seat] = true;

      const next: MLState = { ...s, votes, voted };
      const live = liveSeats(s.n, s.gone);
      if (live.every((i) => voted[i])) {
        return resolveVoting(next);
      }
      if (s.mode === 'pass') {
        return { ...next, passSeat: firstUnvotedSeat(s.n, s.gone, voted) };
      }
      return next;
    }

    case 'next': {
      if (s.phase !== 'reveal') return null;
      const waterSet = new Set((a.water ?? []).filter((i) => i >= 0 && i < s.n && !s.gone[i]));
      const drinks = s.drinks.slice();
      for (const d of s.reveal?.drinkers ?? []) {
        if (!waterSet.has(d.seat)) {
          drinks[d.seat] = (drinks[d.seat] ?? 0) + d.units;
        }
      }
      if (s.settings.rounds !== 'endless' && s.round >= s.settings.rounds) {
        return {
          ...s,
          drinks,
          phase: 'over',
          passSeat: null,
          voteDeadline: 0,
          endReason: 'rounds',
        };
      }
      return startRound({ ...s, drinks }, s.round + 1, now);
    }

    case 'end': {
      return {
        ...s,
        phase: 'over',
        passSeat: null,
        voteDeadline: 0,
        endReason: 'ended',
      };
    }
  }
}

export function tick(s: MLState, now: number): MLState | null {
  if (s.phase !== 'vote' || s.mode !== 'online' || s.voteDeadline <= 0) return null;
  if (now < s.voteDeadline) return null;
  return resolveVoting(s);
}

export function leave(s: MLState, seat: Seat, _now: number): MLState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  const next: MLState = { ...s, gone };
  if (s.phase === 'over') return next;

  const remaining = liveSeats(s.n, gone);
  if (remaining.length < 2) {
    return {
      ...next,
      phase: 'over',
      passSeat: null,
      voteDeadline: 0,
      endReason: 'left',
    };
  }

  if (s.phase === 'vote') {
    const votes = s.votes.slice();
    const voted = s.voted.slice();
    votes[seat] = null;
    voted[seat] = false;
    const dropped: MLState = { ...next, votes, voted };
    if (remaining.every((i) => voted[i])) {
      return resolveVoting(dropped);
    }
    if (s.mode === 'pass') {
      return { ...dropped, passSeat: firstUnvotedSeat(s.n, gone, voted) };
    }
    return dropped;
  }

  return next;
}

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: MLState, seat: Seat, _now: number): MLState | null {
  if (s.phase !== 'vote' || s.gone[seat] || s.voted[seat]) return null;
  const voted = s.voted.slice();
  voted[seat] = true; // counted as a blank vote
  const next: MLState = { ...s, voted };
  return liveSeats(s.n, s.gone).every((i) => voted[i]) ? resolveVoting(next) : next;
}

export function summary(p: MLPub): ViewSummary {
  const scores = p.scores.slice();
  const drinks = p.drinks.slice();
  const live = liveSeats(p.n, p.gone);

  if (p.phase === 'over') {
    return {
      toAct: [],
      passTo: null,
      status: 'Game over',
      scores,
      drinks,
      outcome: outcome(p),
    };
  }

  const roundText = p.rounds === 'endless' ? `Round ${p.round}` : `Round ${p.round} / ${p.rounds}`;
  if (p.phase === 'vote') {
    const toAct = p.passTo !== null ? [p.passTo] : live.filter((i) => !p.voted[i]);
    const tag = p.hotTake ? 'Hot take!' : LEVELS[p.level].label;
    return {
      toAct,
      passTo: p.passTo,
      status: `${roundText} · ${tag}`,
      scores,
      drinks,
      outcome: null,
    };
  }

  return {
    toAct: live,
    passTo: null,
    status: `${roundText} · Reveal`,
    scores,
    drinks,
    outcome: null,
  };
}

export function computeAwards(p: Pick<MLPub, 'n' | 'scores' | 'gone'>): {
  mostLikely: Seat[];
  mystery: Seat[];
  maxVotes: number;
  minVotes: number;
} {
  const live = liveSeats(p.n, p.gone);
  const pool = live.length >= 2 ? live : Array.from({ length: p.n }, (_, i) => i);
  const maxVotes = Math.max(0, ...pool.map((i) => p.scores[i] ?? 0));
  if (maxVotes <= 0) {
    return { mostLikely: [], mystery: [], maxVotes: 0, minVotes: 0 };
  }
  const minVotes = Math.min(...pool.map((i) => p.scores[i] ?? 0));
  const mostLikely = pool.filter((i) => (p.scores[i] ?? 0) === maxVotes);
  const mystery = minVotes < maxVotes ? pool.filter((i) => (p.scores[i] ?? 0) === minVotes) : [];
  return { mostLikely, mystery, maxVotes, minVotes };
}

function outcome(p: MLPub): Outcome {
  const { mostLikely, mystery, maxVotes, minVotes } = computeAwards(p);
  if (mostLikely.length === 0) {
    return { winners: [], title: "That's a wrap!", text: 'No votes cast yet!' };
  }
  const topWord = maxVotes === 1 ? '1 vote' : `${maxVotes} votes`;
  const minWord = minVotes === 1 ? '1 vote' : `${minVotes} votes`;
  const mysteryText = mystery.length > 0 ? ` · Least suspected: ${seatTokens(mystery)} (${minWord})` : '';
  return {
    winners: mostLikely,
    title: 'The votes are in!',
    text: `Most likely to everything: ${seatTokens(mostLikely)} (${topWord})${mysteryText}`,
  };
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
