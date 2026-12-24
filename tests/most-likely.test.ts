import { describe, expect, it } from 'vitest';
import { TAGS, TOKENS, type Level, type NightRules } from '../src/drink';
import game from '../src/games/most-likely';
import {
  apply,
  countMs,
  init,
  LINGER_MS,
  MAX_AWARDS,
  leave,
  parseAction,
  parseView,
  privateView,
  publicView,
  READ_MS,
  RECAST_MS,
  scheduledLevel,
  skip,
  stars,
  summary,
  tick,
  type MLAction,
  type MLSettings,
  type MLState,
} from '../src/games/most-likely/engine';
import { ALL_PROMPTS, PROMPT_BY_ID } from '../src/games/most-likely/prompts';
import type { PlayerInfo } from '../src/games/types';
import { jsonSize } from '../src/games/util';
import { MatchRunner } from '../src/shell/runner';

const players = (n: number): PlayerInfo[] => Array.from({ length: n }, (_, i) => ({ seat: i, name: `P${i}`, kind: 'human' }));
const T0 = 1_000_000;

const mkSettings = (over: Partial<MLSettings> = {}, nightOver: Partial<NightRules> = {}): MLSettings => ({
  rounds: 10,
  ramp: true,
  voteTimerSec: 30,
  ...over,
  night: { level: 4, pace: 'normal', shots: true, nope: [], water: true, ...nightOver },
});

function must(s: MLState, seat: number, a: MLAction, now = T0): MLState {
  const next = apply(s, seat, a, now);
  expect(next, `${JSON.stringify(a)} by ${seat} in ${s.phase}`).not.toBeNull();
  return next!;
}

/** Everyone (online) votes per `targets[seat]`. */
function voteAll(s: MLState, targets: number[]): MLState {
  for (let i = 0; i < targets.length; i++) s = must(s, i, { t: 'vote', target: targets[i]! });
  return s;
}

/** From the last vote to the point where the table may move on. */
function toReady(s: MLState, now = T0): MLState {
  if (s.stage === 'sealed') s = must(s, 0, { t: 'open' }, now);
  for (let i = 0; i < 3 && s.stage !== 'ready'; i++) s = tick(s, s.stageUntil)!;
  expect(s.stage).toBe('ready');
  return s;
}

/** Reveal, everybody drinks, next category. */
const nextRound = (s: MLState): MLState => must(toReady(s), s.gone.indexOf(false), { t: 'next' });

describe('most-likely content sanity', () => {
  it('has unique ids, >= 125 prompts per level, known tags and tokens', () => {
    const ids = ALL_PROMPTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ALL_PROMPTS.length).toBeGreaterThanOrEqual(500);
    for (const lvl of [1, 2, 3, 4] as Level[]) {
      expect(ALL_PROMPTS.filter((p) => p.level === lvl).length).toBeGreaterThanOrEqual(125);
    }
    const validTags = new Set<string>(TAGS.map((t) => t.id));
    const knownTokens = new Set<string>(TOKENS);
    for (const p of ALL_PROMPTS) {
      expect(p.text.trim().length).toBeGreaterThan(5);
      expect(p.text.trim().endsWith('?')).toBe(true);
      for (const tag of p.tags ?? []) expect(validTags.has(tag)).toBe(true);
      for (const m of p.text.matchAll(/\{([^}]+)\}/g)) expect(knownTokens.has(m[1]!)).toBe(true);
    }
    expect(PROMPT_BY_ID.size).toBe(ids.length);
  });

  it('has no duplicate prompts after lowercasing and stripping punctuation', () => {
    const norm = (text: string) =>
      text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, '')
        .replace(/\s+/g, ' ')
        .trim();
    const seen = new Map<string, string>();
    for (const p of ALL_PROMPTS) {
      const key = norm(p.text);
      expect(seen.has(key), `duplicate prompt text: ${p.id} vs ${seen.get(key)}`).toBe(false);
      seen.set(key, p.id);
    }
  });
});

describe('most-likely rules', () => {
  it('votes are secret during voting: views never contain another seat\'s vote', () => {
    let s = init(players(4), mkSettings(), 1, T0);
    s = must(s, 0, { t: 'vote', target: 2 });
    s = must(s, 1, { t: 'vote', target: 3 });
    const pubJson = JSON.stringify(publicView(s));
    expect(publicView(s).reveal).toBeNull();
    expect(publicView(s).voted).toEqual([true, true, false, false]);
    expect(pubJson).not.toContain('"votes"');
    expect(privateView(s, 0)).toEqual({ vote: 2, lost: false });
    expect(privateView(s, 1)).toEqual({ vote: 3, lost: false });
    expect(privateView(s, 2)).toBeNull();
    expect(apply(s, 0, { t: 'vote', target: 1 }, T0)).toBeNull();
  });

  it('pass & play: passTo walks the seats in order and the view is shared afterwards', () => {
    let s = init(players(4), mkSettings(), 2, T0, 'pass');
    const seen: (number | null)[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push(summary(publicView(s)).passTo ?? null);
      expect(apply(s, (i + 1) % 4, { t: 'vote', target: 0 }, T0)).toBeNull();
      s = must(s, i, { t: 'vote', target: (i + 1) % 4 });
    }
    expect(seen).toEqual([0, 1, 2, 3]);
    expect(s.phase).toBe('reveal');
    expect(summary(publicView(s)).passTo).toBeNull();
    expect(publicView(s).limitMs).toBe(0);
  });

  it('most votes drinks that many sips; ties: all tied drink', () => {
    let s = init(players(4), mkSettings(), 3, T0);
    s = voteAll(s, [1, 0, 1, 0]);
    const r = s.reveal!;
    expect(r.topSeats).toEqual([0, 1]);
    expect(r.unanimous).toBe(false);
    expect(r.drinkers.map((d) => [d.seat, d.units])).toEqual([[0, 2], [1, 2]]);
    s = nextRound(s);
    expect(s.drinks).toEqual([2, 2, 0, 0]);
    expect(s.scores).toEqual([2, 2, 0, 0]);
  });

  it('unanimous: shot when shots on, 5 sips when off', () => {
    let s = init(players(4), mkSettings(), 4, T0);
    s = voteAll(s, [1, 1, 1, 1]);
    expect(s.reveal!.unanimous).toBe(true);
    expect(s.reveal!.drinkers).toHaveLength(1);
    const d = s.reveal!.drinkers[0]!;
    expect(d.seat).toBe(1);
    expect(d.base).toEqual({ k: 'shot' });
    expect(d.tax).not.toBeNull();
    expect(d.units).toBe(4 + 1);

    let t = init(players(3), mkSettings({}, { shots: false }), 4, T0);
    t = voteAll(t, [2, 2, 2]);
    expect(t.reveal!.unanimous).toBe(true);
    expect(t.reveal!.drinkers.find((x) => x.seat === 2)!.base).toEqual({ k: 'sip', n: 5 });
  });

  it('self-vote tax: +1 sip on the self voter, even when not top', () => {
    let s = init(players(4), mkSettings(), 5, T0);
    s = voteAll(s, [0, 2, 3, 2]);
    const r = s.reveal!;
    expect(r.selfVoters).toEqual([0]);
    expect(r.topSeats).toEqual([2]);
    expect(r.counts).toEqual([1, 0, 2, 1]);
    const d0 = r.drinkers.find((d) => d.seat === 0)!;
    expect(d0.base).toBeNull();
    expect(d0.units).toBe(1);
    expect(r.drinkers.find((d) => d.seat === 2)!.units).toBe(2);
    s = nextRound(s);
    expect(s.drinks).toEqual([1, 0, 2, 0]);
  });

  it('only a drinker can swap to water, once the envelope is open; it counts as water and no units', () => {
    let s = init(players(3), mkSettings(), 6, T0);
    s = voteAll(s, [1, 1, 0]);
    expect(apply(s, 1, { t: 'water', on: true }, T0)).toBeNull();
    s = toReady(s);
    expect(apply(s, 0, { t: 'water', on: true }, T0)).toBeNull();
    s = must(s, 1, { t: 'water', on: true });
    expect(apply(s, 1, { t: 'water', on: true }, T0)).toBeNull();
    expect(publicView(s).water).toEqual([false, true, false]);
    s = must(s, 0, { t: 'next' });
    expect(s.drinks).toEqual([0, 0, 0]);
    expect(summary(publicView(s)).counts).toEqual({ shots: [0, 0, 0], finishes: [0, 0, 0], waters: [0, 1, 0] });
    expect(s.water).toEqual([false, false, false]);
  });

  it('counts shots for the tally', () => {
    let s = init(players(3), mkSettings(), 6, T0);
    s = nextRound(voteAll(s, [1, 1, 1]));
    expect(summary(publicView(s)).counts?.shots).toEqual([0, 1, 0]);
    expect(s.drinks[1]).toBe(5);
  });

  it('hot take every 5th round and the ramp goes up to the max level', () => {
    let s = init(players(3), mkSettings({ rounds: 20 }), 7, T0);
    const hot: boolean[] = [];
    for (let r = 1; r <= 10; r++) {
      hot.push(s.hotTake);
      s = nextRound(voteAll(s, [1, 1, 0]));
    }
    expect(hot).toEqual([false, false, false, false, true, false, false, false, false, true]);
    expect(scheduledLevel(1, 20, 4, true)).toBe(1);
    expect(scheduledLevel(20, 20, 4, true)).toBe(4);
    expect(scheduledLevel(1, 20, 4, false)).toBe(4);
  });

  it('timer tick ends voting with the votes so far; no tick in pass mode', () => {
    let s = init(players(4), mkSettings({ voteTimerSec: 20 }), 8, T0);
    expect(publicView(s).limitMs).toBe(20_000);
    s = must(s, 0, { t: 'vote', target: 1 });
    s = must(s, 1, { t: 'vote', target: 1 });
    expect(tick(s, T0 + 19_999)).toBeNull();
    const t = tick(s, T0 + 20_000)!;
    expect(t.phase).toBe('reveal');
    expect(t.reveal!.counts).toEqual([0, 2, 0, 0]);
    expect(t.reveal!.unanimous).toBe(false);
    const p = init(players(4), mkSettings(), 8, T0, 'pass');
    expect(tick(p, T0 + 999_999)).toBeNull();
  });

  it('no votes at all: nobody drinks', () => {
    const s = init(players(3), mkSettings(), 9, T0);
    const t = tick(s, T0 + 30_000)!;
    expect(t.reveal!.drinkers).toEqual([]);
    expect(t.reveal!.topSeats).toEqual([]);
  });

  it('illegal actions are rejected', () => {
    const s = init(players(3), mkSettings(), 10, T0);
    expect(apply(s, 0, { t: 'next' }, T0)).toBeNull();
    expect(apply(s, 5, { t: 'vote', target: 0 }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'vote', target: 3 }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'vote', target: -1 }, T0)).toBeNull();
    const r = voteAll(s, [1, 1, 1]);
    expect(apply(r, 0, { t: 'vote', target: 1 }, T0)).toBeNull();
    const e = must(r, 0, { t: 'end' });
    expect(e.phase).toBe('over');
    expect(apply(e, 0, { t: 'next' }, T0)).toBeNull();
    expect(apply(e, 0, { t: 'end' }, T0)).toBeNull();
  });

  it('the scores in the player strip wait for the open envelope', () => {
    for (const mode of ['online', 'pass'] as const) {
      let s = init(players(3), mkSettings(), 11, T0, mode);
      s = voteAll(s, [1, 1, 1]);
      if (mode === 'pass') {
        expect(s.stage).toBe('sealed');
        expect(publicView(s).reveal).toBeNull();
        s = must(s, 2, { t: 'open' });
      }
      expect(s.stage).toBe('counting');
      expect(summary(publicView(s)).scores).toEqual([0, 0, 0]);
      expect(tick(s, T0 + countMs(3) - 1)).toBeNull();
      s = tick(s, T0 + countMs(3))!;
      expect(summary(publicView(s)).scores).toEqual([0, 3, 0]);
      expect(publicView(s).final).toBeNull();
    }
  });

  it('online nobody can cut the reveal short; the host clock decides', () => {
    let s = voteAll(init(players(3), mkSettings(), 11, T0), [1, 1, 0]);
    const open = T0 + countMs(3);
    for (let seat = 0; seat < 3; seat++) {
      expect(apply(s, seat, { t: 'open' }, open + 99_999)).toBeNull();
      expect(apply(s, seat, { t: 'next' }, open + 99_999)).toBeNull();
    }
    s = tick(s, open)!;
    expect(apply(s, 0, { t: 'next' }, open)).toBeNull();
    expect(tick(s, open + READ_MS - 1)).toBeNull();
    s = tick(s, open + READ_MS)!;
    expect(apply(s, 0, { t: 'next' }, open + READ_MS)?.round).toBe(2);
  });

  it('one phone: the table may skip to the envelope, and moves on when it likes', () => {
    let s = voteAll(init(players(3), mkSettings(), 11, T0, 'pass'), [1, 1, 0]);
    expect(apply(s, 0, { t: 'next' }, T0)).toBeNull();
    s = must(s, 0, { t: 'open' });
    expect(apply(s, 0, { t: 'next' }, T0)).toBeNull();
    s = must(s, 0, { t: 'open' });
    expect(s.stage).toBe('ready');
    expect(apply(s, 0, { t: 'open' }, T0)).toBeNull();
    expect(must(s, 0, { t: 'next' }).round).toBe(2);
  });

  it('one phone: voters see their sealed ballot before the curtain', () => {
    let s = init(players(3), mkSettings(), 11, T0, 'pass');
    s = must(s, 0, { t: 'vote', target: 1 });
    expect(summary(publicView(s))).toMatchObject({ passTo: 1, lingerMs: LINGER_MS, quiet: true });
    expect(LINGER_MS).toBeGreaterThanOrEqual(1000);
  });

  it('a player leaves mid-vote: ballots for them are void, and only their owners know', () => {
    let s = init(players(4), mkSettings({ voteTimerSec: 20 }), 11, T0);
    s = voteAll(s, [3, 2, 2]);
    const after = (t: MLState, now = T0 + 19_000) => leave(t, 3, now)!;
    const l = after(s);
    expect(l.phase).toBe('vote');
    expect(l.promptId).toBe(s.promptId);
    const pub = publicView(l);
    expect(pub.recast).toBe(3);
    expect(pub.voted).toEqual([false, false, false, false]);
    expect(pub.limitMs).toBe(RECAST_MS);
    expect(pub.timer).toBe(publicView(s).timer! + 1);
    expect(privateView(l, 0)).toEqual({ vote: null, lost: true });
    expect(privateView(l, 1)).toEqual({ vote: 2, lost: false });
    // The public view is the same whoever they had voted for.
    const other = after(voteAll(init(players(4), mkSettings({ voteTimerSec: 20 }), 11, T0), [1, 2, 2]));
    expect(publicView(other)).toEqual(pub);
    // Kept ballots count without another tap; a new one replaces the void one.
    const again = must(l, 0, { t: 'vote', target: 2 });
    expect(privateView(again, 0)).toEqual({ vote: 2, lost: false });
    const done = tick(again, T0 + 19_000 + RECAST_MS)!;
    expect(done.reveal!.counts).toEqual([0, 0, 3, 0]);
    expect(done.reveal!.unanimous).toBe(true);
    // Nobody reacts: the void ballot is a blank.
    expect(tick(l, T0 + 19_000 + RECAST_MS)!.reveal!.counts).toEqual([0, 0, 2, 0]);
    // Everybody seals again: no need to wait.
    expect(voteAll(l, [1, 2, 2]).phase).toBe('reveal');
  });

  it('a second player leaves while ballots are open again', () => {
    let s = voteAll(init(players(5), mkSettings(), 11, T0), [4, 3, 3, 2]);
    s = leave(s, 4, T0)!;
    s = leave(s, 3, T0 + 1000)!;
    expect(publicView(s).recast).toBe(3);
    expect([0, 1, 2].map((i) => privateView(s, i))).toEqual(Array(3).fill({ vote: null, lost: true }));
  });

  it('leaving before anybody voted changes nothing else; a gone seat gets no votes', () => {
    let t = init(players(4), mkSettings(), 11, T0);
    t = leave(t, 0, T0)!;
    expect(t.recast).toBeNull();
    expect(t.phase).toBe('vote');
    expect(apply(t, 1, { t: 'vote', target: 0 }, T0)).toBeNull();

    let p = init(players(3), mkSettings(), 12, T0, 'pass');
    p = leave(p, 0, T0)!;
    expect(p.passSeat).toBe(1);
    const e = leave(p, 1, T0)!;
    expect(e.phase).toBe('over');
    expect(e.endReason).toBe('left');
  });

  it('a drinker who left is not counted as drinking', () => {
    let s = voteAll(init(players(4), mkSettings(), 11, T0), [3, 3, 3, 0]);
    s = leave(toReady(s), 3, T0)!;
    s = must(s, 0, { t: 'next' });
    expect(s.drinks).toEqual([0, 0, 0, 0]);
  });

  it('skip: steps through the reveal without pouring, and stops at the Next button', () => {
    let s = voteAll(init(players(3), mkSettings(), 4, T0, 'online'), [1, 1, 2]);
    const seen: (string | null)[] = [s.stage];
    for (let next = skip(s, 0, T0); next; next = skip(s, 0, T0)) {
      s = next;
      seen.push(s.stage);
      expect(summary(publicView(s)).toAct).toEqual([0, 1, 2]);
      expect(s.drinks).toEqual([0, 0, 0]);
    }
    expect(seen).toEqual(['counting', 'opened', 'ready']);
    expect(s.scores).toEqual([0, 2, 1]);
  });

  it('skip: an idle player is a blank vote', () => {
    let s = init(players(3), mkSettings(), 11, T0);
    s = must(s, 0, { t: 'vote', target: 1 });
    s = must(s, 1, { t: 'vote', target: 1 });
    expect(skip(s, 0, T0)).toBeNull();
    s = skip(s, 2, T0)!;
    expect(s.stage).toBe('counting');
    expect(s.reveal!.counts).toEqual([0, 2, 0]);
  });

  it('turn it up / calm down: moves the level within tonight\'s maximum and stays for the next categories', () => {
    let s = init(players(3), mkSettings({ rounds: 'endless' }, { level: 3 }), 11, T0);
    expect(s.level).toBe(1);
    expect(apply(s, 0, { t: 'level', delta: -1 }, T0)).toBeNull();
    const id = s.promptId;
    s = must(s, 1, { t: 'level', delta: 1 });
    s = must(s, 2, { t: 'level', delta: 1 });
    expect(s.level).toBe(3);
    expect(s.promptId).toBe(id);
    expect(apply(s, 0, { t: 'level', delta: 1 }, T0)).toBeNull();
    s = nextRound(voteAll(s, [1, 1, 0]));
    expect(s.level).toBe(3);
    expect(s.promptLevel).toBe(3);
    s = must(s, 0, { t: 'level', delta: -1 });
    s = nextRound(voteAll(s, [1, 1, 0]));
    expect(s.promptLevel).toBe(2);
  });

  it('endless recycles the deck, oldest categories first', () => {
    let s = init(players(3), mkSettings({ rounds: 'endless', ramp: false }, { level: 1 }), 21, T0);
    const deck = ALL_PROMPTS.filter((p) => p.level === 1).length;
    const seen: string[] = [];
    for (let r = 0; r < deck * 2 + 10; r++) {
      expect(s.phase).toBe('vote');
      seen.push(s.promptId!);
      s = nextRound(voteAll(s, [1, 1, 0]));
    }
    expect(new Set(seen.slice(0, deck)).size).toBe(deck);
    for (let i = deck; i < seen.length; i++) {
      const gap = i - seen.lastIndexOf(seen[i]!, i - 1);
      expect(gap).toBeGreaterThan(deck / 2 - 1);
    }
    expect(s.usedIds.length).toBeLessThanOrEqual(deck);
    expect(s.final.awards.length).toBe(MAX_AWARDS);
    expect(s.final.won[1]).toBe(deck * 2 + 10);
  });

  it('stars of the night: most votes, never somebody who left', () => {
    const gone = [false, false, false, false];
    expect(stars({ n: 4, scores: [5, 2, 0, 5], gone })).toEqual([0, 3]);
    expect(stars({ n: 4, scores: [5, 2, 0, 5], gone: [true, false, false, true] })).toEqual([1]);
    expect(stars({ n: 4, scores: [0, 0, 0, 0], gone })).toEqual([]);
  });

  it('the ending names the star, says why it ended and has no winner', () => {
    let s = init(players(3), mkSettings(), 11, T0);
    s = nextRound(voteAll(s, [1, 1, 0]));
    expect(publicView(s).final).toBeNull();
    s = voteAll(s, [2, 1, 0]);
    s = must(s, 0, { t: 'end' }); // during the count: what was cast still counts
    const pub = publicView(s);
    expect(pub.scores).toEqual([2, 3, 1]);
    expect(pub.final!.awards.map((a) => [a.round, a.seats, a.votes, a.cast])).toEqual([[1, [1], 2, 3], [2, [0, 1, 2], 1, 3]]);
    expect(pub.final!.selfs).toEqual([0, 2, 0]);
    expect(pub.final!.jury).toEqual([2, 2, 1]);
    const o = summary(pub).outcome!;
    expect(o.winners).toEqual([]);
    expect(o.title).toBe('Star of the night: {seat:1}');
    expect(o.text).toBe('The show was ended early, after 2 awards. Most votes: 3.');
    expect(parseView(JSON.parse(JSON.stringify({ pub, priv: null })))?.pub).toEqual(pub);
  });

  it('filters: level and nope tags are never violated over many seeds', () => {
    const nope = ['sexual', 'kissing', 'phone'] as const;
    for (let seed = 1; seed <= 40; seed++) {
      const level = ((seed % 4) + 1) as Level;
      let s = init(players(4), mkSettings({ rounds: 20, ramp: seed % 2 === 0 }, { level, nope: [...nope] }), seed, T0);
      for (let r = 0; r < 12; r++) {
        const p = PROMPT_BY_ID.get(s.promptId!)!;
        expect(p.level).toBeLessThanOrEqual(level);
        for (const t of p.tags ?? []) expect((nope as readonly string[]).includes(t)).toBe(false);
        s = nextRound(voteAll(s, [1, 1, 0, 0]));
      }
    }
  });

  it('rounds end the game; endless keeps going', () => {
    let s = init(players(3), mkSettings({ rounds: 10 }), 13, T0);
    for (let r = 1; r <= 10; r++) {
      s = nextRound(voteAll(s, [1, 1, 1]));
    }
    expect(s.phase).toBe('over');
    expect(s.endReason).toBe('rounds');
    let e = init(players(3), mkSettings({ rounds: 'endless' }), 13, T0);
    for (let r = 1; r <= 40; r++) {
      e = nextRound(voteAll(e, [1, 1, 0]));
    }
    expect(e.phase).toBe('vote');
    expect(e.round).toBe(41);
  });
});

describe('most-likely parse', () => {
  it('parseAction accepts valid and rejects junk', () => {
    expect(parseAction({ t: 'vote', target: 3 })).toEqual({ t: 'vote', target: 3 });
    expect(parseAction({ t: 'vote', target: 99 })).toBeNull();
    expect(parseAction({ t: 'vote', target: '1' })).toBeNull();
    expect(parseAction({ t: 'vote' })).toBeNull();
    expect(parseAction({ t: 'next' })).toEqual({ t: 'next' });
    expect(parseAction({ t: 'open', x: 1 })).toEqual({ t: 'open' });
    expect(parseAction({ t: 'water', on: true })).toEqual({ t: 'water', on: true });
    expect(parseAction({ t: 'water', on: 1 })).toBeNull();
    expect(parseAction({ t: 'level', delta: -1 })).toEqual({ t: 'level', delta: -1 });
    expect(parseAction({ t: 'level', delta: 2 })).toBeNull();
    expect(parseAction({ t: 'end' })).toEqual({ t: 'end' });
    expect(parseAction({ t: 'zzz' })).toBeNull();
    expect(parseAction(null)).toBeNull();
    expect(parseAction('vote')).toBeNull();
  });

  it('parseView round-trips real views and rejects garbage', () => {
    let s = init(players(5), mkSettings(), 14, T0);
    s = must(s, 0, { t: 'vote', target: 1 });
    const v1 = JSON.parse(JSON.stringify({ pub: publicView(s), priv: privateView(s, 0) }));
    expect(parseView(v1)).toEqual(v1);
    s = voteAll(init(players(5), mkSettings(), 14, T0), [1, 1, 2, 2, 0]);
    const v2 = JSON.parse(JSON.stringify({ pub: publicView(s), priv: null }));
    expect(parseView(v2)?.pub.reveal).not.toBeNull();
    expect(parseView(null)).toBeNull();
    expect(parseView({})).toBeNull();
    expect(parseView({ pub: { ...v2.pub, n: 99 } })).toBeNull();
    expect(parseView({ pub: { ...v2.pub, phase: 'zzz' } })).toBeNull();
    expect(parseView({ pub: { ...v2.pub, promptId: 'nope' } })).toBeNull();
    expect(parseView({ pub: { ...v2.pub, reveal: { counts: [1] } } })).toBeNull();
    expect(parseView({ pub: v1.pub, priv: { vote: 77, lost: false } })).toBeNull();
    expect(parseView({ pub: { ...v1.pub, reveal: v2.pub.reveal } })).toBeNull();
    expect(parseView({ pub: { ...v2.pub, stage: null } })).toBeNull();
    expect(parseView({ pub: { ...v1.pub, final: {} } })).toBeNull();
  });

  it('settings parse clamps junk and keeps defaults', () => {
    const p = game.settings.parse({ rounds: 7, ramp: 'x', voteTimerSec: 5, night: 'zz' });
    expect(p.rounds).toBe(15);
    expect(p.ramp).toBe(true);
    expect(p.voteTimerSec).toBe(30);
    expect(game.settings.parse({ rounds: 'endless', voteTimerSec: 60 }).rounds).toBe('endless');
  });
});

describe('most-likely flags, budget and full matches', () => {
  it('flags and size budget at 16 players', () => {
    expect(game.id).toBe('most-likely');
    expect(game.order).toBe(30);
    expect(game.minPlayers).toBe(3);
    expect(game.maxPlayers).toBe(16);
    expect(game.passAndPlay).toBe(true);
    expect(game.hiddenInfo).toBe(true);
    let s = init(players(16), mkSettings(), 99, T0);
    expect(jsonSize(privateView(must(s, 0, { t: 'vote', target: 1 }), 0)!)).toBeLessThanOrEqual(4 * 1024);
    s = voteAll(s, Array.from({ length: 16 }, (_, i) => (i * 7) % 16));
    expect(jsonSize(publicView(s))).toBeLessThanOrEqual(24 * 1024);
    // The longest programme: a 16-way tie in every category of a very long show.
    let e = init(players(16), mkSettings({ rounds: 'endless' }), 99, T0);
    for (let r = 0; r < MAX_AWARDS + 5; r++) e = nextRound(voteAll(e, Array.from({ length: 16 }, (_, i) => (i + 1) % 16)));
    expect(jsonSize(publicView(must(e, 0, { t: 'end' })))).toBeLessThanOrEqual(24 * 1024);
  });

  for (const n of [3, 6, 16]) {
    for (const mode of ['pass', 'online'] as const) {
      it(`plays a full ${mode} match with ${n} players`, () => {
        let now = T0;
        const r = new MatchRunner(game, players(n), mkSettings({ rounds: 10 }), { manual: true, now: () => now, seed: n * 13, mode });
        let guard = 0;
        while (!r.over && guard++ < 1000) {
          const pub = publicView(r.state as MLState);
          expect(parseView(JSON.parse(JSON.stringify(r.view(0))))).not.toBeNull();
          if (pub.phase === 'vote') {
            const seats = pub.passTo !== null ? [pub.passTo] : pub.voted.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
            for (const seat of seats) {
              expect(r.submit(seat, { t: 'vote', target: (seat * 3 + Number(guard)) % n })).toBe(true);
            }
          } else if (pub.stage === 'sealed') {
            expect(r.submit(0, { t: 'open' })).toBe(true);
          } else if (pub.stage === 'ready') {
            expect(r.submit(0, { t: 'next' })).toBe(true);
          } else {
            now += 1000;
            r.tick();
          }
        }
        expect(r.over).toBe(true);
        const sum = r.summary();
        expect(sum.outcome).not.toBeNull();
        expect(sum.drinks?.length).toBe(n);
        expect(sum.drinks?.some((d) => d > 0)).toBe(true);
        expect((sum.scores ?? []).reduce((a: number, b) => a + Number(b), 0)).toBe(n * 10);
        r.stop();
      });
    }
  }
});
