import { eligible, pickPrompt } from '../../drink/content';
import { drinkUnits, parseDrink, scaleDrink, type Drink } from '../../drink/drinks';
import { DEFAULT_RULES, parseRules, type Level, type NightRules } from '../../drink/night';
import { makeRng } from '../rng';
import type { GameEngine, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../types';
import { bool, cleanText, isInt, isIntArray, isObj, isStr, isStrArray, pick } from '../util';
import { closingLine } from './text';
import { ALL_PROMPTS, PROMPT_BY_ID, type NHPrompt } from './prompts';

// ---- settings ---------------------------------------------------------------------------------

export type RoundsOpt = 10 | 20 | 30 | 'endless';
export type TimerOpt = 0 | 20 | 30 | 60;

export interface NHSettings {
  night: NightRules;
  rounds: RoundsOpt;
  ramp: boolean;
  answerTimer: TimerOpt;
}

export const DEFAULT_SETTINGS: NHSettings = {
  night: DEFAULT_RULES,
  rounds: 20,
  ramp: true,
  answerTimer: 30,
};

export const WRITE_EVERY = 6;

export function parseSettings(x: unknown): NHSettings {
  const o = isObj(x) ? x : {};
  return {
    night: parseRules(o.night),
    rounds: pick(o.rounds, [10, 20, 30, 'endless'] as const, DEFAULT_SETTINGS.rounds),
    ramp: bool(o.ramp, DEFAULT_SETTINGS.ramp),
    answerTimer: pick(o.answerTimer, [0, 20, 30, 60] as const, DEFAULT_SETTINGS.answerTimer),
  };
}

/** Target level for `round` given `rounds`, `maxLevel`, and `ramp`. */
export function scheduledLevel(round: number, rounds: RoundsOpt, maxLevel: Level, ramp: boolean): Level {
  if (!ramp) return maxLevel;
  const span = rounds === 'endless' ? 20 : rounds;
  if (span <= 1) return maxLevel;
  const frac = Math.max(0, Math.min(1, (round - 1) / (span - 1)));
  return Math.max(1, Math.min(maxLevel, Math.round(1 + (maxLevel - 1) * frac))) as Level;
}

// ---- state & actions --------------------------------------------------------------------------

export type Phase = 'write' | 'answer' | 'reveal' | 'over';
export type RevealKind = 'group' | 'onlyYou' | 'nobody';
export type EndReason = 'rounds' | 'ended' | 'empty' | 'left';

export interface ActivePrompt {
  id: string | null;
  customText: string | null;
  level: Level;
  drink: Drink;
  spicy: boolean;
}

export interface DrinkerEntry {
  seat: Seat;
  drink: Drink;
}

/** One finished charge: who was guilty of it. Goes into the case file at the end. */
export interface LogEntry {
  id: string | null;
  text: string | null;
  who: Seat[];
}

/** The case file keeps the last this many charges (Endless can run all night). */
export const LOG_MAX = 60;

export interface NHState {
  n: number;
  names: string[];
  mode: PlayMode;
  rng: number;
  settings: NHSettings;
  round: number;
  roundsCompleted: number;
  reader: Seat;
  phase: Phase;
  level: Level;
  levelOffset: number;
  prompt: ActivePrompt | null;
  usedIds: string[];
  answers: (boolean | null)[];
  revealKind: RevealKind | null;
  drinkers: DrinkerEntry[];
  guilty: number[];
  onlyYou: number[];
  drinks: number[];
  /** Drinks swapped for water. */
  waters: number[];
  /** Times each player drank as the reader because nobody owned up. */
  covered: number[];
  /** Charges nobody owned up to. */
  unsolved: number;
  /** This round: having water instead. */
  wet: boolean[];
  /** This round: gave no answer in time, or was skipped. */
  silent: boolean[];
  /** Rounds without an answer. */
  silences: number[];
  log: LogEntry[];
  gone: boolean[];
  deadline: number | null;
  timer: number;
  timerLimitMs: number;
  endReason: EndReason | null;
}

export type NHAction =
  | { t: 'writePrompt'; text: string }
  | { t: 'answer'; have: boolean }
  | { t: 'passReveal'; have: Seat[] }
  | { t: 'next'; water?: Seat[] }
  | { t: 'water'; on: boolean }
  | { t: 'draw' }
  | { t: 'level'; delta: 1 | -1 }
  | { t: 'end' };

function parseSeatList(x: unknown): Seat[] | null {
  if (x === undefined) return [];
  if (!isIntArray(x, null, 0, 15) || x.length > 16) return null;
  return [...new Set(x)];
}

export function parseAction(x: unknown): NHAction | null {
  if (!isObj(x) || typeof x.t !== 'string') return null;
  switch (x.t) {
    case 'writePrompt': {
      const text = cleanText(x.text, 100);
      return text ? { t: 'writePrompt', text } : null;
    }
    case 'answer':
      return typeof x.have === 'boolean' ? { t: 'answer', have: x.have } : null;
    case 'passReveal': {
      const have = parseSeatList(x.have);
      if (!Array.isArray(x.have) || have === null) return null;
      return { t: 'passReveal', have };
    }
    case 'next': {
      const water = parseSeatList(x.water);
      if (water === null) return null;
      return { t: 'next', water };
    }
    case 'level':
      return x.delta === 1 || x.delta === -1 ? { t: 'level', delta: x.delta } : null;
    case 'water':
      return typeof x.on === 'boolean' ? { t: 'water', on: x.on } : null;
    case 'draw':
      return { t: 'draw' };
    case 'end':
      return { t: 'end' };
    default:
      return null;
  }
}

// ---- views ------------------------------------------------------------------------------------

export interface NHPub {
  n: number;
  names: string[];
  mode: PlayMode;
  round: number;
  rounds: RoundsOpt;
  roundsCompleted: number;
  reader: Seat;
  phase: Phase;
  level: Level;
  maxLevel: Level;
  prompt: ActivePrompt | null;
  answered: boolean[];
  answers: (boolean | null)[] | null;
  revealKind: RevealKind | null;
  drinkers: DrinkerEntry[];
  guilty: number[];
  onlyYou: number[];
  drinks: number[];
  waters: number[];
  covered: number[];
  unsolved: number;
  wet: boolean[];
  silent: boolean[];
  silences: number[];
  /** How many were guilty of the previous charge (null before the first verdict). */
  last: number | null;
  /** Everything that was revealed, only once the match is over. */
  log: LogEntry[] | null;
  gone: boolean[];
  timer: number | null;
  timerLimitMs: number;
  endReason: EndReason | null;
}

export interface NHPriv {
  myAnswer: boolean | null;
}

export type NHView = PartyView<NHPub, NHPriv>;

export function publicView(s: NHState): NHPub {
  const showTimer = s.phase === 'answer' && s.mode === 'online' && s.timerLimitMs > 0;
  return {
    n: s.n,
    names: s.names.slice(),
    mode: s.mode,
    round: s.round,
    rounds: s.settings.rounds,
    roundsCompleted: s.roundsCompleted,
    reader: s.reader,
    phase: s.phase,
    level: s.level,
    maxLevel: s.settings.night.level,
    prompt: s.prompt,
    answered: s.answers.map((a) => a !== null),
    answers: s.phase === 'reveal' ? s.answers.slice() : null,
    revealKind: s.revealKind,
    drinkers: s.drinkers.map((d) => ({ seat: d.seat, drink: d.drink })),
    guilty: s.guilty.slice(),
    onlyYou: s.onlyYou.slice(),
    drinks: s.drinks.slice(),
    waters: s.waters.slice(),
    covered: s.covered.slice(),
    unsolved: s.unsolved,
    wet: s.wet.slice(),
    silent: s.silent.slice(),
    silences: s.silences.slice(),
    last: s.log.length ? s.log[s.log.length - 1]!.who.length : null,
    log: s.phase === 'over' ? s.log.slice() : null,
    gone: s.gone.slice(),
    timer: showTimer ? s.timer : null,
    timerLimitMs: showTimer ? s.timerLimitMs : 0,
    endReason: s.endReason,
  };
}

export function privateView(s: NHState, seat: Seat): NHPriv | null {
  if (seat < 0 || seat >= s.n) return null;
  if (s.phase === 'answer' && s.mode === 'online' && s.answers[seat] !== null) {
    return { myAnswer: s.answers[seat]! };
  }
  return null;
}

function parseLog(x: unknown, n: number): LogEntry[] | null {
  if (!Array.isArray(x) || x.length > LOG_MAX) return null;
  const out: LogEntry[] = [];
  for (const e of x) {
    if (!isObj(e)) return null;
    const known = e.text === null && isStr(e.id, 64) && PROMPT_BY_ID.has(e.id);
    const custom = e.id === null && isStr(e.text, 100) && e.text.length > 0;
    if (!known && !custom) return null;
    if (!isIntArray(e.who, null, 0, n - 1) || e.who.length > n) return null;
    out.push({ id: e.id as string | null, text: e.text as string | null, who: e.who });
  }
  return out;
}

const isFlags = (x: unknown, n: number): x is boolean[] => Array.isArray(x) && x.length === n && x.every((v) => typeof v === 'boolean');

const PHASES: readonly Phase[] = ['write', 'answer', 'reveal', 'over'];
const REVEAL_KINDS: readonly RevealKind[] = ['group', 'onlyYou', 'nobody'];
const END_REASONS: readonly EndReason[] = ['rounds', 'ended', 'empty', 'left'];

export function parseView(x: unknown): NHView | null {
  if (!isObj(x) || !isObj(x.pub)) return null;
  let priv: NHPriv | null = null;
  if (x.priv !== null && x.priv !== undefined) {
    if (!isObj(x.priv)) return null;
    if (!(x.priv.myAnswer === null || typeof x.priv.myAnswer === 'boolean')) return null;
    priv = { myAnswer: x.priv.myAnswer };
  }

  const p = x.pub;
  if (!isInt(p.n, 2, 16)) return null;
  const n = p.n;
  if (!isStrArray(p.names, n, 32)) return null;
  if (p.mode !== 'online' && p.mode !== 'pass') return null;
  if (!isInt(p.round, 1, 100_000)) return null;
  if (p.rounds !== 10 && p.rounds !== 20 && p.rounds !== 30 && p.rounds !== 'endless') return null;
  if (!isInt(p.roundsCompleted, 0, 100_000)) return null;
  if (!isInt(p.reader, 0, n - 1)) return null;
  if (!PHASES.includes(p.phase as Phase)) return null;
  if (!isInt(p.maxLevel, 1, 4) || !isInt(p.level, 1, p.maxLevel)) return null;

  let prompt: ActivePrompt | null = null;
  if (p.prompt !== null) {
    const pr = p.prompt;
    if (!isObj(pr)) return null;
    const idOk = pr.id === null || (isStr(pr.id, 64) && PROMPT_BY_ID.has(pr.id));
    const customOk = pr.customText === null || (isStr(pr.customText, 100) && pr.customText.length > 0);
    if (!idOk || !customOk || (pr.id === null && pr.customText === null)) return null;
    if (!isInt(pr.level, 1, p.maxLevel)) return null;
    const drink = parseDrink(pr.drink);
    if (!drink || typeof pr.spicy !== 'boolean') return null;
    prompt = {
      id: pr.id as string | null,
      customText: pr.customText as string | null,
      level: pr.level as Level,
      drink,
      spicy: pr.spicy,
    };
  }

  if (!Array.isArray(p.answered) || p.answered.length !== n || !p.answered.every((v) => typeof v === 'boolean')) return null;

  let answers: (boolean | null)[] | null = null;
  if (p.answers !== null) {
    if (!Array.isArray(p.answers) || p.answers.length !== n || !p.answers.every((v) => v === null || typeof v === 'boolean')) return null;
    answers = p.answers;
  }
  if (p.phase !== 'reveal' && answers !== null) return null;

  if (!(p.revealKind === null || REVEAL_KINDS.includes(p.revealKind as RevealKind))) return null;

  if (!Array.isArray(p.drinkers) || p.drinkers.length > n) return null;
  const drinkers: DrinkerEntry[] = [];
  for (const item of p.drinkers) {
    if (!isObj(item) || !isInt(item.seat, 0, n - 1)) return null;
    const d = parseDrink(item.drink);
    if (!d) return null;
    drinkers.push({ seat: item.seat, drink: d });
  }

  if (!isIntArray(p.guilty, n, 0, 100_000)) return null;
  if (!isIntArray(p.onlyYou, n, 0, 100_000)) return null;
  if (!isIntArray(p.drinks, n, 0, 100_000)) return null;
  if (!isIntArray(p.waters, n, 0, 100_000) || !isIntArray(p.covered, n, 0, 100_000) || !isIntArray(p.silences, n, 0, 100_000)) return null;
  if (!isInt(p.unsolved, 0, 100_000) || !(p.last === null || isInt(p.last, 0, n))) return null;
  if (!isFlags(p.gone, n) || !isFlags(p.wet, n) || !isFlags(p.silent, n)) return null;
  const log = p.log === null ? null : parseLog(p.log, n);
  if (p.log !== null && (log === null || p.phase !== 'over')) return null;

  if (!(p.timer === null || isInt(p.timer, 1, 1_000_000))) return null;
  if (!isInt(p.timerLimitMs, 0, 120_000)) return null;
  if (!(p.endReason === null || END_REASONS.includes(p.endReason as EndReason))) return null;

  return {
    pub: {
      n,
      names: p.names,
      mode: p.mode,
      round: p.round,
      rounds: p.rounds,
      roundsCompleted: p.roundsCompleted,
      reader: p.reader,
      phase: p.phase as Phase,
      level: p.level as Level,
      maxLevel: p.maxLevel as Level,
      prompt,
      answered: p.answered,
      answers,
      revealKind: p.revealKind as RevealKind | null,
      drinkers,
      guilty: p.guilty,
      onlyYou: p.onlyYou,
      drinks: p.drinks,
      waters: p.waters,
      covered: p.covered,
      unsolved: p.unsolved,
      wet: p.wet,
      silent: p.silent,
      silences: p.silences,
      last: p.last as number | null,
      log,
      gone: p.gone,
      timer: p.timer as number | null,
      timerLimitMs: p.timerLimitMs,
      endReason: p.endReason as EndReason | null,
    },
    priv,
  };
}

// ---- deck drawing & helpers -------------------------------------------------------------------

/**
 * Draw a charge at `targetLevel` or below. Once all of those have been read the deck is recycled, oldest half first, so
 * nothing comes back soon. Charges above the level are used only if there is nothing at all at or below it.
 */
function drawFromDeck(
  deck: readonly NHPrompt[],
  rules: NightRules,
  players: number,
  targetLevel: Level,
  usedIds: readonly string[],
  rng: ReturnType<typeof makeRng>,
): NHPrompt | undefined {
  const at = (l: number) => eligible(deck, rules, { level: l as Level, minLevel: l as Level, players });
  for (let l: number = targetLevel; l >= 1; l--) {
    const picked = pickPrompt(rng, at(l), usedIds);
    if (picked) return picked;
  }
  let pool = eligible(deck, rules, { level: targetLevel, players });
  for (let l = targetLevel + 1; pool.length === 0 && l <= rules.level; l++) pool = at(l);
  const readAt = new Map(usedIds.map((id, i) => [id, i]));
  const oldest = pool.slice().sort((a, b) => (readAt.get(a.id) ?? -1) - (readAt.get(b.id) ?? -1));
  return pickPrompt(rng, oldest.slice(0, Math.ceil(oldest.length / 2)));
}

const liveSeats = (s: { n: number; gone: readonly boolean[] }): Seat[] =>
  Array.from({ length: s.n }, (_, i) => i).filter((i) => !s.gone[i]);

function clampLevel(l: number, maxLevel: Level): Level {
  return Math.max(1, Math.min(maxLevel, l)) as Level;
}

function nextLiveSeat(n: number, from: Seat, gone: readonly boolean[]): Seat | null {
  for (let k = 1; k <= n; k++) {
    const idx = (from + k) % n;
    if (!gone[idx]) return idx;
  }
  return null;
}

const noFlags = (n: number) => ({ wet: Array<boolean>(n).fill(false), silent: Array<boolean>(n).fill(false) });

/** The match is over. Answers nobody has seen yet are dropped, never published. */
function finish(s: NHState, endReason: EndReason): NHState {
  return {
    ...s,
    phase: 'over',
    prompt: null,
    answers: Array<boolean | null>(s.n).fill(null),
    revealKind: null,
    drinkers: [],
    ...noFlags(s.n),
    deadline: null,
    timerLimitMs: 0,
    endReason,
  };
}

function startAnswerPhase(s: NHState, prompt: ActivePrompt, now: number): NHState {
  const useTimer = s.mode === 'online' && s.settings.answerTimer > 0;
  const limitMs = useTimer ? s.settings.answerTimer * 1000 : 0;
  return {
    ...s,
    phase: 'answer',
    prompt,
    answers: Array<boolean | null>(s.n).fill(null),
    revealKind: null,
    drinkers: [],
    ...noFlags(s.n),
    deadline: useTimer ? now + limitMs : null,
    timer: useTimer ? s.timer + 1 : s.timer,
    timerLimitMs: limitMs,
  };
}

function startRound(s: NHState, round: number, reader: Seat, now: number, mayWrite = true): NHState {
  const maxLevel = s.settings.night.level;
  const base = scheduledLevel(round, s.settings.rounds, maxLevel, s.settings.ramp);
  const level = clampLevel(base + s.levelOffset, maxLevel);

  if (mayWrite && round % WRITE_EVERY === 0) {
    return {
      ...s,
      round,
      reader,
      level,
      phase: 'write',
      prompt: null,
      answers: Array<boolean | null>(s.n).fill(null),
      revealKind: null,
      drinkers: [],
      ...noFlags(s.n),
      deadline: null,
      timerLimitMs: 0,
    };
  }

  const rng = makeRng(s.rng);
  const liveCount = liveSeats(s).length;
  const drawn = drawFromDeck(ALL_PROMPTS, s.settings.night, liveCount, level, s.usedIds, rng);
  // Only when the "nope" list rules out the whole deck.
  if (!drawn) return finish({ ...s, rng: rng.state(), round, reader, level }, 'empty');

  const baseDrink: Drink = drawn.drink ?? { k: 'sip', n: 1 };
  const spicy = baseDrink.k === 'sip' && baseDrink.n >= 2;
  const scaled = scaleDrink(baseDrink, s.settings.night);
  const nextState: NHState = {
    ...s,
    rng: rng.state(),
    round,
    reader,
    level,
    usedIds: [...s.usedIds.filter((id) => id !== drawn.id), drawn.id],
  };
  return startAnswerPhase(
    nextState,
    {
      id: drawn.id,
      customText: null,
      level: drawn.level,
      drink: scaled,
      spicy,
    },
    now,
  );
}

function doubleDrink(d: Drink): Drink {
  if (d.k === 'sip') return { k: 'sip', n: Math.min(20, d.n * 2) };
  return d;
}

function enterReveal(s: NHState, rawAnswers: readonly (boolean | null)[]): NHState {
  const live = liveSeats(s);
  const answers = rawAnswers.map((v, i) => (s.gone[i] ? null : v === true));
  const guiltySeats = live.filter((i) => answers[i] === true);

  const guilty = s.guilty.slice();
  const onlyYou = s.onlyYou.slice();
  for (const seat of guiltySeats) guilty[seat] = (guilty[seat] ?? 0) + 1;
  const silent = rawAnswers.map((v, i) => !s.gone[i] && (v === null || !!s.silent[i]));
  const entry: LogEntry = { id: s.prompt?.id ?? null, text: s.prompt?.customText ?? null, who: guiltySeats };

  const roundDrink = s.prompt?.drink ?? scaleDrink({ k: 'sip', n: 1 }, s.settings.night);
  let revealKind: RevealKind;
  let drinkers: DrinkerEntry[];

  if (guiltySeats.length === 0) {
    revealKind = 'nobody';
    const readerDrink = scaleDrink({ k: 'sip', n: 1 }, s.settings.night);
    drinkers = [{ seat: s.reader, drink: readerDrink }];
  } else if (guiltySeats.length === 1) {
    revealKind = 'onlyYou';
    const onlySeat = guiltySeats[0]!;
    onlyYou[onlySeat] = (onlyYou[onlySeat] ?? 0) + 1;
    drinkers = [{ seat: onlySeat, drink: doubleDrink(roundDrink) }];
  } else {
    revealKind = 'group';
    drinkers = guiltySeats.map((seat) => ({ seat, drink: roundDrink }));
  }

  return {
    ...s,
    phase: 'reveal',
    roundsCompleted: s.roundsCompleted + 1,
    unsolved: s.unsolved + (guiltySeats.length === 0 ? 1 : 0),
    silent,
    silences: s.silences.map((v, i) => v + (silent[i] ? 1 : 0)),
    log: [...s.log, entry].slice(-LOG_MAX),
    answers,
    revealKind,
    drinkers,
    guilty,
    onlyYou,
    deadline: null,
    timerLimitMs: 0,
  };
}

/** Everybody has had this round's drink (or water): count it. */
function settle(s: NHState, water: readonly Seat[] = []): NHState {
  const drinks = s.drinks.slice();
  const waters = s.waters.slice();
  const covered = s.covered.slice();
  for (const { seat, drink } of s.drinkers) {
    if (s.gone[seat]) continue;
    if (s.wet[seat] || water.includes(seat)) waters[seat]!++;
    else drinks[seat]! += drinkUnits(drink);
    if (s.revealKind === 'nobody') covered[seat]!++;
  }
  return { ...s, drinks, waters, covered };
}

/** After a verdict: the next charge, or the end. */
function moveOn(s: NHState, now: number): NHState {
  if (s.settings.rounds !== 'endless' && s.round >= s.settings.rounds) return finish(s, 'rounds');
  const reader = nextLiveSeat(s.n, s.reader, s.gone);
  return reader === null ? finish(s, 'left') : startRound(s, s.round + 1, reader, now);
}

// ---- engine -----------------------------------------------------------------------------------

export function init(players: PlayerInfo[], rawSettings: NHSettings, seed: number, now: number, mode: PlayMode = 'online'): NHState {
  const n = players.length;
  const names = players.map((p, i) => cleanText(p.name, 24) ?? `Player ${i + 1}`);
  const settings = parseSettings(rawSettings);
  const rng = makeRng(seed);
  const reader = n > 0 ? rng.int(n) : 0;
  const base: NHState = {
    n,
    names,
    mode,
    rng: rng.state(),
    settings,
    round: 1,
    roundsCompleted: 0,
    reader,
    phase: 'answer',
    level: 1,
    levelOffset: 0,
    prompt: null,
    usedIds: [],
    answers: Array<boolean | null>(n).fill(null),
    revealKind: null,
    drinkers: [],
    guilty: Array<number>(n).fill(0),
    onlyYou: Array<number>(n).fill(0),
    drinks: Array<number>(n).fill(0),
    waters: Array<number>(n).fill(0),
    covered: Array<number>(n).fill(0),
    unsolved: 0,
    ...noFlags(n),
    silences: Array<number>(n).fill(0),
    log: [],
    gone: Array<boolean>(n).fill(false),
    deadline: null,
    timer: 0,
    timerLimitMs: 0,
    endReason: null,
  };
  return startRound(base, 1, reader, now);
}

export function apply(s: NHState, seat: Seat, a: NHAction, now: number): NHState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat] || s.phase === 'over') return null;

  switch (a.t) {
    case 'writePrompt': {
      if (s.phase !== 'write' || seat !== s.reader) return null;
      const drink = scaleDrink({ k: 'sip', n: 1 }, s.settings.night);
      return startAnswerPhase(
        s,
        {
          id: null,
          customText: a.text,
          level: s.level,
          drink,
          spicy: false,
        },
        now,
      );
    }

    case 'answer': {
      if (s.phase !== 'answer' || s.mode !== 'online') return null;
      if (s.answers[seat] !== null) return null;
      const answers = s.answers.slice();
      answers[seat] = a.have;
      const live = liveSeats(s);
      if (live.every((i) => answers[i] !== null)) {
        return enterReveal(s, answers);
      }
      return { ...s, answers };
    }

    case 'passReveal': {
      if (s.phase !== 'answer' || s.mode !== 'pass' || seat !== s.reader) return null;
      for (const hSeat of a.have) {
        if (hSeat < 0 || hSeat >= s.n || s.gone[hSeat]) return null;
      }
      const haveSet = new Set(a.have);
      const answers = Array.from({ length: s.n }, (_, i) => (s.gone[i] ? null : haveSet.has(i)));
      return enterReveal(s, answers);
    }

    case 'next': {
      if (s.phase !== 'reveal' || seat !== s.reader) return null;
      return moveOn(settle(s, a.water), now);
    }

    case 'water': {
      if (s.phase !== 'reveal' || !s.drinkers.some((d) => d.seat === seat) || s.wet[seat] === a.on) return null;
      return { ...s, wet: s.wet.map((v, i) => (i === seat ? a.on : v)) };
    }

    case 'draw': {
      // The writer has no idea: read one from the deck instead.
      if (s.phase !== 'write' || seat !== s.reader) return null;
      return startRound(s, s.round, s.reader, now, false);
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

    case 'end':
      // Mid-verdict everybody has already been told to drink.
      return finish(s.phase === 'reveal' ? settle(s) : s, 'ended');
  }
}

export function tick(s: NHState, now: number): NHState | null {
  if (s.phase !== 'answer' || s.mode !== 'online' || s.deadline === null) return null;
  if (now < s.deadline) return null;
  return enterReveal(s, s.answers);
}

export function leave(s: NHState, seat: Seat, _now: number): NHState | null {
  if (seat < 0 || seat >= s.n || s.gone[seat]) return null;
  const gone = s.gone.slice();
  gone[seat] = true;
  let next: NHState = { ...s, gone };
  if (s.phase === 'over') return next;

  const remaining = liveSeats(next);
  if (remaining.length < 2) return finish(next.phase === 'reveal' ? settle(next) : next, 'left');

  if (seat === next.reader) {
    const newReader = nextLiveSeat(next.n, seat, gone);
    if (newReader === null) return finish(next, 'left');
    next = { ...next, reader: newReader };
  }

  if (next.phase === 'answer' && next.mode === 'online') {
    if (remaining.every((i) => next.answers[i] !== null)) {
      return enterReveal(next, next.answers);
    }
  }

  return next;
}

// ---- awards & summary -------------------------------------------------------------------------

export interface NHAwards {
  guiltiest: { seats: Seat[]; count: number } | null;
  saint: { seats: Seat[]; count: number } | null;
  darkHorse: { seats: Seat[]; count: number } | null;
}

/**
 * Titles for the case file. The Saint is somebody still here who answered at least half the charges: leaving early or
 * never answering is not a clean record.
 */
export function computeAwards(p: Pick<NHPub, 'guilty' | 'onlyYou' | 'gone' | 'silences' | 'roundsCompleted'>): NHAwards {
  const seats = p.guilty.map((_, i) => i);
  const holders = (count: number, of: readonly number[], among: readonly Seat[]) => {
    const who = among.filter((i) => of[i] === count);
    return who.length ? { seats: who, count } : null;
  };
  const maxGuilty = Math.max(0, ...p.guilty);
  const maxOnly = Math.max(0, ...p.onlyYou);
  const present = seats.filter((i) => !p.gone[i] && p.silences[i]! * 2 <= p.roundsCompleted);
  const minGuilty = Math.min(...present.map((i) => p.guilty[i]!));
  return {
    guiltiest: maxGuilty > 0 ? holders(maxGuilty, p.guilty, seats) : null,
    saint: minGuilty < maxGuilty ? holders(minGuilty, p.guilty, present) : null,
    darkHorse: maxOnly > 0 ? holders(maxOnly, p.onlyYou, seats) : null,
  };
}

/** Nobody wins: the case file (results.ts) hands out the titles. */
const outcome = (p: NHPub): Outcome => ({ winners: [], title: 'Case closed', text: closingLine(p) });

/** The host skips an idle `seat`: the game moves on, nobody drinks for it. */
export function skip(s: NHState, seat: Seat, now: number): NHState | null {
  if (s.phase === 'over' || s.gone[seat]) return null;
  if (s.phase === 'answer' && s.mode === 'online') {
    if (s.answers[seat] !== null) return null;
    const answers = s.answers.slice();
    answers[seat] = false;
    const next = { ...s, answers, silent: s.silent.map((v, i) => v || i === seat) };
    return liveSeats(s).every((i) => answers[i] !== null) ? enterReveal(next, answers) : next;
  }
  if (seat !== s.reader) return null;
  if (s.phase === 'reveal') return moveOn(s, now);
  const reader = nextLiveSeat(s.n, seat, s.gone);
  return reader === null || reader === seat ? null : { ...s, reader };
}

export function summary(p: NHPub): ViewSummary {
  // During the reveal the stamps are still landing: the score follows with the next charge.
  const scores = p.guilty.map((v, i) => (p.answers?.[i] ? v - 1 : v));
  const drinks = p.drinks.slice();
  const none = () => Array<number>(p.n).fill(0);
  // Charges only ever cost sips.
  const counts = { shots: none(), finishes: none(), waters: p.waters.slice() };

  if (p.phase === 'over') {
    return { toAct: [], passTo: null, status: 'Case closed', scores, drinks, counts, outcome: outcome(p) };
  }

  const last = p.last === null || p.phase === 'reveal' ? '' : ` · last: ${p.last === 0 ? 'nobody' : `${p.last} guilty`}`;
  const status = `Charge ${p.round}${p.rounds === 'endless' ? '' : `/${p.rounds}`}${last}`;

  let toAct: Seat[];
  if (p.phase === 'answer' && p.mode === 'online') {
    toAct = Array.from({ length: p.n }, (_, i) => i).filter((i) => !p.gone[i] && !p.answered[i]);
  } else {
    toAct = p.gone[p.reader] ? [] : [p.reader];
  }

  // Only writing a charge is one player's turn. Answering is for everybody, "next" is housekeeping.
  return { toAct, passTo: null, status, scores, drinks, counts, quiet: p.phase !== 'write', outcome: null };
}

export const engine: GameEngine<NHState, NHAction, NHPub, NHPriv, NHSettings> = {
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
