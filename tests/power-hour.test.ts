import { describe, expect, it } from 'vitest';
import { drinkUnits, TAGS, TOKENS, type Level, type NightRules, type Pace, type Tag } from '../src/drink';
import game from '../src/games/power-hour';
import {
  apply,
  drawTwist,
  init,
  isWaterRound,
  leave,
  milestone,
  parseAction,
  parseSettings,
  parseView,
  played,
  privateView,
  publicView,
  summary,
  SWITCH_MS,
  tick,
  type PHAction,
  type PHSettings,
  type PHState,
} from '../src/games/power-hour/engine';
import { creditsOf } from '../src/games/power-hour/text';
import { TWISTS, TWIST_BY_ID, type TwistKind } from '../src/games/power-hour/twists';
import { makeRng } from '../src/games/rng';
import type { PlayerInfo } from '../src/games/types';
import { jsonSize } from '../src/games/util';
import { MatchRunner } from '../src/shell/runner';

const players = (n: number): PlayerInfo[] => Array.from({ length: n }, (_, i) => ({ seat: i, name: `P${i}`, kind: 'human' }));
const T0 = 1_000_000;

const mk = (over: Partial<PHSettings> = {}, nightOver: Partial<NightRules> = {}): PHSettings => ({
  interval: 60,
  rounds: 60,
  twists: true,
  ...over,
  night: { level: 4, pace: 'normal', shots: true, nope: [], water: true, ...nightOver },
});

function must(s: PHState, seat: number, a: PHAction, now = T0): PHState {
  const next = apply(s, seat, a, now);
  expect(next, `${JSON.stringify(a)} by ${seat}`).not.toBeNull();
  return next!;
}

describe('power-hour twist content', () => {
  it('has >= 45 original twists per level, unique ids, known tokens and tags, drinks only where used', () => {
    expect(new Set(TWISTS.map((t) => t.id)).size).toBe(TWISTS.length);
    for (const lvl of [1, 2, 3, 4] as Level[]) expect(TWISTS.filter((t) => t.level === lvl).length).toBeGreaterThanOrEqual(45);
    const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
    expect(new Set(TWISTS.map((t) => norm(t.text))).size).toBe(TWISTS.length);
    const validTags = new Set<string>(TAGS.map((t) => t.id));
    const tokens = new Set<string>(TOKENS);
    for (const t of TWISTS) {
      expect(t.text.trim().length).toBeGreaterThan(10);
      for (const tag of t.tags ?? []) expect(validTags.has(tag)).toBe(true);
      for (const m of t.text.matchAll(/\{([^}]+)\}/g)) expect(tokens.has(m[1]!), `${t.id} ${m[1]}`).toBe(true);
      if (t.kind === 'free') {
        expect(t.drink, t.id).toBeUndefined();
        expect(t.text, t.id).not.toContain('{drink}'); // a drink nobody could be tapped for
      }
      else expect(t.drink, t.id).toBeDefined();
      if (t.drink) expect(t.text, t.id).toContain('{drink}');
      if (t.text.includes('{left}') || t.text.includes('{right}')) expect(t.min ?? 1).toBeGreaterThanOrEqual(3);
      if (t.level === 4) expect(t.tags?.length ?? 0, t.id).toBeGreaterThan(0);
    }
    expect(TWIST_BY_ID.get('w4-01')!.tags).toContain('kissing');
  });
});

/** Follow the clock chime by chime, as a host that never sleeps does. */
function to(s: PHState, round: number): PHState {
  while (s.round < round) s = tick(s, s.startedAt + s.pausedTotal + s.round * s.intervalMs)!;
  return s;
}
/** When round `r` starts on the wall clock. */
const at = (s: PHState, r: number, into = 0) => s.startedAt + s.pausedTotal + (r - 1) * s.intervalMs + into;

describe('power-hour schedule', () => {
  it('advances exactly per interval and ends after N rounds', () => {
    for (const interval of [30, 45, 60, 90] as const) {
      let s = init(players(3), mk({ interval, rounds: 30 }), 1, T0);
      const I = interval * 1000;
      expect(s.round).toBe(1);
      for (let r = 2; r <= 30; r++) {
        s = tick(s, T0 + (r - 1) * I - 1) ?? s;
        expect(s.round).toBe(r - 1);
        s = tick(s, T0 + (r - 1) * I)!;
        expect(s.round).toBe(r);
        expect(s.limitMs).toBe(I);
      }
      expect((tick(s, T0 + 30 * I - 1) ?? s).phase).toBe('run');
      const over = tick(s, T0 + 30 * I)!;
      expect(over.phase).toBe('over');
      expect(over.endReason).toBe('done');
      expect(over.missed).toEqual([]);
      expect(tick(over, T0 + 99 * I)).toBeNull();
    }
  });

  it('catches up after a long sleep: right round, one open chime, and nobody is charged for chimes nobody heard', () => {
    const s = init(players(2), mk({ rounds: 60, twists: false }), 2, T0);
    const t = tick(s, T0 + 10 * 60_000 + 5_000)!;
    expect(t.round).toBe(11);
    expect(t.missed).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(t.limitMs).toBe(55_000);
    expect(t.counter).toBe(s.counter + 1);
    expect(tick(t, T0 + 3 * 60_000)).toBeNull(); // never backwards
    const end = must(t, 0, { t: 'end' }, T0 + 10 * 60_000 + 6_000);
    expect(end.drinks).toEqual([2, 2]); // rounds 1 and 11
    expect(played(publicView(end))).toBe(2);

    const slept = tick(s, T0 + 3 * 3_600_000)!;
    expect(slept.phase).toBe('over');
    expect(slept.round).toBe(60);
    expect(slept.missed.length).toBe(59);
    expect(slept.drinks).toEqual([1, 1]);
    expect(parseView(JSON.parse(JSON.stringify({ pub: publicView(slept), priv: null })))).not.toBeNull();
  });

  it('sends the clock again every ten seconds, but leaves the last seconds alone', () => {
    let s = init(players(2), mk({ interval: 30, twists: false }), 2, T0);
    const sent: number[] = [];
    for (let ms = 200; ms < 30_000; ms += 200) {
      const n = tick(s, T0 + ms);
      if (!n) continue;
      expect(n.round).toBe(1);
      expect(n.limitMs).toBe(30_000 - ms);
      sent.push(ms);
      s = n;
    }
    expect(sent).toEqual([10_000, 20_000]);
  });

  it('pause / resume shifts the schedule', () => {
    let s = init(players(3), mk(), 3, T0);
    s = must(s, 1, { t: 'pause' }, T0 + 20_000);
    expect(s.limitMs).toBe(40_000);
    expect(tick(s, T0 + 999_999)).toBeNull();
    expect(apply(s, 0, { t: 'pause' }, T0 + 21_000)).toBeNull();
    const counter = s.counter;
    s = must(s, 2, { t: 'resume' }, T0 + 320_000); // paused 300 s
    expect(s.counter).toBeGreaterThan(counter);
    expect(s.limitMs).toBe(40_000);
    expect(tick(s, T0 + 320_000 + 39_999)?.round ?? 1).toBe(1);
    const n = tick(s, T0 + 320_000 + 40_000)!;
    expect(n.round).toBe(2);
    expect(apply(n, 0, { t: 'resume' }, T0 + 400_000)).toBeNull();
  });

  it('twist schedule is deterministic per seed, about every 5th round, never round 1, a water round or the last', () => {
    const a = init(players(4), mk({ rounds: 100 }), 77, T0);
    const b = init(players(4), mk({ rounds: 100 }), 77, T0);
    const c = init(players(4), mk({ rounds: 100 }), 78, T0);
    expect(a.plan).toEqual(b.plan);
    expect(a.plan).not.toEqual(c.plan);
    expect(a.plan.length).toBe(19);
    a.plan.forEach((p, i) => expect(Math.abs(p.round - 5 * (i + 1))).toBeLessThanOrEqual(1));
    for (let seed = 1; seed < 80; seed++) {
      for (const p of init(players(4), mk({ rounds: 100 }), seed, T0).plan) {
        expect(p.round).toBeGreaterThan(1);
        expect(p.round).toBeLessThan(100);
        expect(isWaterRound(p.round)).toBe(false);
      }
    }
    expect(new Set(a.plan.map((p) => p.id)).size).toBe(a.plan.length);
    expect(init(players(4), mk({ twists: false }), 77, T0).plan).toEqual([]);

    let s = init(players(4), mk(), 5, T0);
    const r = s.plan[0]!.round;
    s = to(s, r);
    expect(s.twist?.id).toBe(s.plan[0]!.id);
    expect(to(s, r + 1).twist).toBeNull();
  });

  it('respects level, nope tags and player count over many seeds', () => {
    const allTags = TAGS.map((t) => t.id);
    const paces: Pace[] = ['light', 'normal', 'heavy'];
    for (let seed = 1; seed <= 150; seed++) {
      const rng = makeRng(seed * 31);
      const n = 2 + rng.int(15);
      const nope: Tag[] = allTags.filter(() => rng.int(3) === 0);
      const night: NightRules = { level: (1 + rng.int(4)) as Level, pace: paces[rng.int(3)]!, shots: rng.int(2) === 0, nope, water: true };
      const s = init(players(n), { interval: 60, rounds: 100, twists: true, night }, seed, T0);
      for (const p of s.plan) {
        const t = TWIST_BY_ID.get(p.id)!;
        expect(t.level).toBeLessThanOrEqual(night.level);
        expect(t.min ?? 1).toBeLessThanOrEqual(n);
        for (const tag of t.tags ?? []) expect(nope.includes(tag)).toBe(false);
      }
    }
  });

  it('would rather draw no twist than one from the No-list, and repeats an allowed card before that', () => {
    const rules = mk({}, { nope: ['kissing'] }).night;
    const kiss = TWISTS.filter((t) => t.tags?.includes('kissing'));
    const fine = TWISTS.find((t) => !t.tags)!;
    expect(drawTwist(makeRng(1), rules, 4, new Set(), 4, 1, kiss)).toBeNull();
    expect(drawTwist(makeRng(1), rules, 4, new Set([fine.id]), 4, 4, [...kiss, fine])).toBe(fine.id);
  });

  it('swaps a card that needs more players than are left', () => {
    const three = TWISTS.find((t) => (t.min ?? 1) === 3 && t.level === 1)!;
    let s = init(players(3), mk({}, { level: 1 }), 5, T0);
    const r = s.plan[0]!.round;
    s = { ...s, plan: [{ round: r, id: three.id }] };
    expect(to(s, r).twist!.id).toBe(three.id);
    const t = to(leave(s, 1, T0)!, r).twist!;
    expect(t.id).not.toBe(three.id);
    expect([t.a, t.b].sort()).toEqual([0, 2]);
  });
});

/** A match standing at a twist of this kind in round 5. */
function atTwist(kind: TwistKind, n = 4, over: Partial<NightRules> = {}, drink: 'sip' | 'shot' = 'sip'): PHState {
  const card = TWISTS.find((t) => t.kind === kind && (kind === 'free' || t.drink!.k === drink))!;
  const s = init(players(n), mk({}, over), 3, T0);
  return to({ ...s, plan: [{ round: 5, id: card.id }] }, 5);
}

describe('power-hour drinks', () => {
  it('is one sip a round at every pace, and water for everyone every tenth round', () => {
    for (const pace of ['light', 'normal', 'heavy'] as Pace[]) {
      let s = init(players(3), mk({ twists: false, rounds: 100 }, { pace }), 4, T0);
      s = to(s, 5);
      expect(s.drinks).toEqual([4, 4, 4]); // round 5 is still open
      s = to(s, 10);
      expect(s.wet).toEqual([true, true, true]);
      s = to(s, 11);
      expect(s.wet).toEqual([false, false, false]);
      s = tick(to(s, 100), at(s, 101))!;
      expect(s.phase).toBe('over');
      expect(s.drinks).toEqual([90, 90, 90]);
      expect(s.waters).toEqual([10, 10, 10]);
      expect(s.dry).toEqual([0, 0, 0]);
      expect(summary(publicView(s))).toMatchObject({ drinks: [90, 90, 90], counts: { shots: [0, 0, 0], waters: [10, 10, 10] } });
    }
  });

  it('water is your own choice: at once just after the chime, from the next round later on', () => {
    let s = to(init(players(3), mk({ twists: false }), 4, T0), 3);
    const early = must(s, 1, { t: 'water', on: true }, at(s, 3, SWITCH_MS - 1));
    expect(early.wet).toEqual([false, true, false]);
    expect(apply(early, 1, { t: 'water', on: true }, at(s, 3, SWITCH_MS))).toBeNull();
    expect(must(early, 1, { t: 'water', on: false }, at(s, 3, SWITCH_MS - 1)).wet[1]).toBe(false); // a slip of the thumb
    expect(to(early, 4).drinks).toEqual([3, 2, 3]);
    expect(to(early, 4).waters).toEqual([0, 1, 0]);

    s = must(s, 1, { t: 'water', on: true }, at(s, 3, SWITCH_MS)); // the sip is long gone
    expect(s.wet[1]).toBe(false);
    s = to(s, 5);
    expect(s.drinks).toEqual([4, 3, 4]);
    s = must(s, 1, { t: 'water', on: false }, at(s, 5, 40_000));
    s = to(s, 7);
    expect(s.drinks).toEqual([6, 4, 6]);
    expect(s.dry).toEqual([0, 2, 0]);
    // On a water round the switch is for the next round only.
    s = must(to(s, 10), 0, { t: 'water', on: true }, at(s, 10, 100));
    s = must(s, 0, { t: 'water', on: false }, at(s, 10, 200));
    expect(s.wet).toEqual([true, true, true]);
  });

  it('an "everyone" twist hits everyone not on water, and a skipped one nobody', () => {
    let s = atTwist('all');
    const n = drinkUnits(s.twist!.drink!);
    s = must(s, 2, { t: 'water', on: true }, at(s, 5, 100));
    const before = s.drinks[0]!;
    const next = to(s, 6);
    expect(next.drinks).toEqual([before + 1 + n, before + 1 + n, before, before + 1 + n]);
    expect(next.waters[2]).toBe(2); // the round and the twist
    expect(next.twists).toBe(1);
    expect(apply(s, 1, { t: 'skip' }, T0)).toBeNull();
    const skipped = to(must(s, 0, { t: 'skip' }), 6);
    expect(skipped.drinks).toEqual([before + 1, before + 1, before, before + 1]);
    expect(skipped.twists).toBe(0);
    const shots = to(atTwist('all', 4, {}, 'shot'), 6);
    expect(summary(publicView(shots)).counts!.shots).toEqual([1, 1, 1, 1]);
  });

  it('a "tap them" twist can be undone, and only you or the host may tap you', () => {
    let s = atTwist('pick');
    const n = drinkUnits(s.twist!.drink!);
    const pick = (seat: number, on: boolean): PHAction => ({ t: 'pick', seat, on });
    expect(apply(s, 1, pick(2, true), T0)).toBeNull();
    s = must(s, 1, pick(1, true));
    expect(apply(s, 1, pick(1, true), T0)).toBeNull();
    s = must(s, 0, pick(2, true));
    s = must(s, 0, pick(3, true));
    expect(apply(s, 1, pick(3, false), T0)).toBeNull();
    s = must(s, 0, pick(2, false));
    expect(s.twist!.picked).toEqual([1, 3]);
    expect(publicView(s).drinks).toEqual([4, 4, 4, 4]); // nothing reaches the tally yet
    s = must(s, 3, { t: 'water', on: true }, at(s, 5, 30_000));
    const next = to(s, 6);
    expect(next.drinks).toEqual([5, 5 + n, 5, 5]);
    expect(next.waters).toEqual([0, 0, 0, 1]);
    expect(next.caught).toEqual([0, 1, 0, 1]);
    expect(apply(s, 0, pick(9, true), T0)).toBeNull();
    expect(apply(atTwist('all'), 0, pick(0, true), T0)).toBeNull();
    expect(apply(atTwist('free'), 0, pick(0, true), T0)).toBeNull();
  });

  it('ending early still counts the round and the twist in progress', () => {
    let s = atTwist('pick');
    s = must(must(s, 0, { t: 'pick', seat: 1, on: true }), 0, { t: 'end' });
    expect(s.drinks[0]).toBe(5);
    expect(s.drinks[1]).toBeGreaterThan(5);
  });
});

describe('power-hour permissions & robustness', () => {
  it('anyone may pause and resume; only the host (lowest live seat) skips or ends; illegal actions are null', () => {
    const s = init(players(3), mk(), 9, T0);
    expect(apply(s, 1, { t: 'end' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'skip' }, T0)).toBeNull(); // no twist right now
    expect(apply(s, 5, { t: 'pause' }, T0)).toBeNull();
    expect(apply(s, -1, { t: 'pause' }, T0)).toBeNull();
    expect(apply(s, 1, { t: 'resume' }, T0)).toBeNull(); // not paused
    expect(apply(s, 2, { t: 'pause' }, T0)).not.toBeNull();
    const l = leave(s, 0, T0)!;
    expect(apply(l, 0, { t: 'pause' }, T0)).toBeNull();
    expect(apply(l, 2, { t: 'end' }, T0)).toBeNull();
    const ended = must(l, 1, { t: 'end' });
    expect(ended.phase).toBe('over');
    expect(ended.endReason).toBe('ended');
    expect(apply(ended, 1, { t: 'pause' }, T0)).toBeNull();
    // Also while paused.
    expect(must(must(s, 2, { t: 'pause' }), 0, { t: 'end' }).phase).toBe('over');
  });

  it('leave() counts their last round, keeps the clock running for the rest, and ends it when < 2 are left', () => {
    let s = to(init(players(3), mk({ twists: false }), 3, T0), 2);
    s = leave(s, 2, T0)!;
    expect(s.drinks).toEqual([1, 1, 2]);
    expect(leave(s, 2, T0)).toBeNull();
    s = to(s, 4);
    expect(s.drinks).toEqual([3, 3, 2]);
    expect(summary(publicView(s)).toAct).toEqual([0, 1]);
    const e = leave(s, 1, T0 + 61_000)!;
    expect(e.phase).toBe('over');
    expect(e.endReason).toBe('left');
    expect(e.drinks).toEqual([4, 4, 2]);
  });

  it('somebody else steps in when a player named on the twist leaves', () => {
    let s = atTwist('pick');
    const { a, b } = s.twist!;
    s = must(s, a, { t: 'pick', seat: a, on: true });
    s = leave(s, a, T0)!;
    expect(s.twist!.a).not.toBe(a);
    expect(s.twist!.a).not.toBe(b);
    expect(s.gone[s.twist!.a]).toBe(false);
    expect(s.twist!.picked).toEqual([]);
    expect(s.caught[a]).toBe(1);
  });

  it('nobody wins, and the ending never names who drank most', () => {
    for (const end of ['done', 'ended', 'left'] as const) {
      let s = must(to(init(players(2), mk({ rounds: 30, twists: false }), 3, T0), 7), 1, { t: 'water', on: true });
      if (end === 'done') s = tick(to(s, 30), at(s, 31))!;
      else if (end === 'ended') s = must(s, 0, { t: 'end' });
      else s = leave(s, 1, T0)!;
      const sum = summary(publicView(s));
      expect(sum.scores).toBeUndefined();
      expect(sum.outcome!.winners).toEqual([]);
      expect(`${sum.outcome!.title} ${sum.outcome!.text}`).not.toMatch(/seat|sip|drink|thirst/i);
    }
  });

  it('closing titles go to everyone and never praise drinking most', () => {
    const s = init(players(5), mk(), 3, T0);
    const p = { ...publicView(s), phase: 'over' as const, round: 60, drinks: [99, 1, 1, 1, 1], dry: [0, 20, 0, 0, 0], called: [0, 0, 6, 0, 0], caught: [0, 0, 0, 5, 0], gone: [false, false, false, false, true] };
    const roles = creditsOf(p);
    expect(roles.map((r) => r.seat).sort()).toEqual([0, 1, 2, 3, 4]);
    expect(roles.find((r) => r.seat === 0)).toMatchObject({ title: 'Drums', why: '' }); // the 99 sips earn nothing
    expect(roles.find((r) => r.seat === 1)!.title).toBe('The Cool Head');
    expect(roles[4]!.seat).toBe(4);
  });

  it('parseAction / parseView / parseSettings reject junk', () => {
    for (const bad of [null, 5, {}, { t: 'x' }, { t: 'water' }, { t: 'water', on: 'y' }, { t: 'pick', seat: 3 }, { t: 'pick', seat: 'a', on: true }, { t: 'pick', seat: 16, on: true }, { t: 'pick', seat: 1.5, on: true }]) {
      expect(parseAction(bad)).toBeNull();
    }
    expect(parseAction({ t: 'pause', extra: 1 })).toEqual({ t: 'pause' });
    expect(parseAction({ t: 'water', on: true })).toEqual({ t: 'water', on: true });
    expect(parseAction({ t: 'pick', seat: 3, on: false })).toEqual({ t: 'pick', seat: 3, on: false });

    expect(parseSettings(null).interval).toBe(60);
    expect(parseSettings({ interval: 7, rounds: 5 })).toMatchObject({ interval: 60, rounds: 60 });
    expect(parseSettings({ interval: 90, rounds: 100, twists: false })).toMatchObject({ interval: 90, rounds: 100, twists: false });

    const s = atTwist('pick', 5);
    expect(s.twist).not.toBeNull();
    const good = JSON.parse(JSON.stringify({ pub: publicView(s), priv: privateView() }));
    expect(parseView(good)).toEqual(good);
    const bad = (fn: (v: any) => void) => {
      const c = structuredClone(good);
      fn(c);
      expect(parseView(c)).toBeNull();
    };
    bad((v) => (v.priv = { x: 1 }));
    bad((v) => (v.pub.n = 1));
    bad((v) => (v.pub.round = 0));
    bad((v) => (v.pub.round = 61));
    bad((v) => (v.pub.total = 45));
    bad((v) => (v.pub.limitMs = 999_999));
    bad((v) => (v.pub.phase = 'x'));
    bad((v) => (v.pub.drinks = [1]));
    bad((v) => (v.pub.water = [1, 2, 3, 4, 5]));
    bad((v) => delete v.pub.wet);
    bad((v) => (v.pub.missed = [61]));
    bad((v) => (v.pub.shots = null));
    bad((v) => (v.pub.twist.id = 'nope'));
    bad((v) => (v.pub.twist.kind = 'free'));
    bad((v) => (v.pub.twist.a = 9));
    bad((v) => (v.pub.twist.drink = { k: 'bogus' }));
    expect(parseView(null)).toBeNull();
    expect(parseView({ pub: 3 })).toBeNull();
  });

  it('milestones and flags', () => {
    expect(milestone(30, 60)).toBe('Halfway');
    expect(milestone(60, 60)).toBe('Last round');
    expect(milestone(50, 100)).toBe('Halfway');
    expect(milestone(7, 60)).toBeNull();
    expect(game.id).toBe('power-hour');
    expect(game.order).toBe(80);
    expect([game.minPlayers, game.maxPlayers, game.passAndPlay, game.hiddenInfo]).toEqual([2, 16, true, false]);
    expect(game.settings.summary(game.settings.defaults)).toContain('60 rounds');
  });

  it('stays inside the size budgets at 16 players', () => {
    let s = atTwist('pick', 16);
    for (let i = 0; i < 16; i++) s = must(s, 0, { t: 'pick', seat: i, on: true });
    s = { ...s, drinks: s.drinks.map(() => 100_000), missed: Array.from({ length: 60 }, (_, i) => i + 1) };
    expect(jsonSize(publicView(s))).toBeLessThanOrEqual(24 * 1024);
    expect(jsonSize(publicView(s))).toBeLessThan(3000);
    expect(jsonSize({ t: 'pick', seat: 15, on: true })).toBeLessThan(4096);
  });
});

describe('power-hour full simulated hours (MatchRunner)', () => {
  for (const n of [2, 16]) {
    it(`plays a full hour with ${n} players`, () => {
      let now = T0;
      const r = new MatchRunner(game, players(n), mk(), { manual: true, now: () => now, seed: n * 13 });
      let last = 1;
      let sawTwist = 0;
      let pausedOnce = false;
      for (let step = 0; step < 60 * 60 + 10 && !r.over; step++) {
        now += 1000;
        r.tick();
        const pub = JSON.parse(JSON.stringify(r.view(null))) as { pub: { round: number; twist: { kind: string; picked: number[] } | null } };
        expect(parseView(pub)).not.toBeNull();
        expect(pub.pub.round).toBeGreaterThanOrEqual(last);
        expect(pub.pub.round - last).toBeLessThanOrEqual(1);
        last = pub.pub.round;
        if (pub.pub.twist) {
          sawTwist++;
          if (pub.pub.twist.kind === 'pick' && pub.pub.twist.picked.length === 0) expect(r.submit(0, { t: 'pick', seat: 0, on: true })).toBe(true);
        }
        if (!pausedOnce && last === 20) {
          pausedOnce = true;
          expect(r.submit(n - 1, { t: 'pause' })).toBe(true);
          now += 5 * 60_000; // a five minute break
          r.tick();
          expect(r.submit(n - 1, { t: 'resume' })).toBe(true);
        }
        if (last === 10 && n === 2) r.submit(1, { t: 'water', on: true });
      }
      expect(r.over).toBe(true);
      const sum = r.summary();
      expect(sum.outcome).not.toBeNull();
      expect(sawTwist).toBeGreaterThan(0);
      const pub = publicView(r.state as PHState);
      expect(pub.round).toBe(60);
      expect(pub.missed).toEqual([]);
      expect(sum.drinks![0]!).toBeGreaterThanOrEqual(54);
      expect(pub.waters[0]).toBe(6);
      if (n === 2) {
        expect(pub.dry[1]).toBeGreaterThan(40);
        expect(sum.drinks![1]!).toBeLessThan(sum.drinks![0]!);
      }
      expect(sum.outcome!.winners).toEqual([]);
      expect(sum.outcome!.title).toBe("That's the whole record");
      r.stop();
    });
  }
});
