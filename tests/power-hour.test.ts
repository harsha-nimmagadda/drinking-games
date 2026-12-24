import { describe, expect, it } from 'vitest';
import { TAGS, TOKENS, type Level, type NightRules, type Pace, type Tag } from '../src/drink';
import game from '../src/games/power-hour';
import {
  apply,
  init,
  leave,
  milestone,
  parseAction,
  parseSettings,
  parseView,
  privateView,
  publicView,
  summary,
  survivors,
  tick,
  type PHAction,
  type PHSettings,
  type PHState,
} from '../src/games/power-hour/engine';
import { TWISTS, TWIST_BY_ID } from '../src/games/power-hour/twists';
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
      if (t.kind === 'free') expect(t.drink, t.id).toBeUndefined();
      else expect(t.drink, t.id).toBeDefined();
      if (t.drink) expect(t.text, t.id).toContain('{drink}');
      if (t.text.includes('{left}') || t.text.includes('{right}')) expect(t.min ?? 1).toBeGreaterThanOrEqual(3);
      if (t.level === 4) expect(t.tags?.length ?? 0, t.id).toBeGreaterThan(0);
    }
    expect(TWIST_BY_ID.get('w4-01')!.tags).toContain('kissing');
  });
});

describe('power-hour schedule', () => {
  it('advances exactly per interval and ends after N rounds', () => {
    for (const interval of [30, 45, 60, 90] as const) {
      let s = init(players(3), mk({ interval, rounds: 30 }), 1, T0);
      const I = interval * 1000;
      expect(s.round).toBe(1);
      expect(tick(s, T0 + I - 1)).toBeNull();
      for (let r = 2; r <= 30; r++) {
        s = tick(s, T0 + (r - 1) * I - 1) ?? s;
        expect(s.round).toBe(r - 1);
        s = tick(s, T0 + (r - 1) * I)!;
        expect(s.round).toBe(r);
        expect(s.limitMs).toBe(I);
      }
      expect(tick(s, T0 + 30 * I - 1)).toBeNull();
      const over = tick(s, T0 + 30 * I)!;
      expect(over.phase).toBe('over');
      expect(over.endReason).toBe('done');
      expect(over.sips).toEqual([30, 30, 30]);
      expect(tick(over, T0 + 99 * I)).toBeNull();
    }
  });

  it('catches up after a long gap, and never goes backwards', () => {
    const s = init(players(2), mk({ rounds: 60, twists: false }), 2, T0);
    const t = tick(s, T0 + 10 * 60_000 + 5_000)!;
    expect(t.round).toBe(11);
    expect(t.drinks).toEqual([11, 11]);
    expect(t.limitMs).toBe(55_000);
    expect(tick(t, T0 + 3 * 60_000)).toBeNull();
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
    expect(tick(s, T0 + 320_000 + 39_999)).toBeNull();
    const n = tick(s, T0 + 320_000 + 40_000)!;
    expect(n.round).toBe(2);
    expect(apply(n, 0, { t: 'resume' }, T0 + 400_000)).toBeNull();
  });

  it('twist schedule is deterministic per seed, about every 5th round, never round 1 or the last', () => {
    const a = init(players(4), mk({ rounds: 100 }), 77, T0);
    const b = init(players(4), mk({ rounds: 100 }), 77, T0);
    const c = init(players(4), mk({ rounds: 100 }), 78, T0);
    expect(a.plan).toEqual(b.plan);
    expect(a.plan).not.toEqual(c.plan);
    expect(a.plan.length).toBe(19);
    a.plan.forEach((p, i) => {
      expect(Math.abs(p.round - 5 * (i + 1))).toBeLessThanOrEqual(1);
      expect(p.round).toBeGreaterThan(1);
      expect(p.round).toBeLessThan(100);
    });
    expect(new Set(a.plan.map((p) => p.id)).size).toBe(a.plan.length);
    expect(init(players(4), mk({ twists: false }), 77, T0).plan).toEqual([]);

    // the twist appears exactly in its round and is gone the round after
    let s = init(players(4), mk(), 5, T0);
    const r = s.plan[0]!.round;
    s = tick(s, T0 + (r - 1) * 60_000)!;
    expect(s.twist?.id).toBe(s.plan[0]!.id);
    s = tick(s, T0 + r * 60_000)!;
    expect(s.twist).toBeNull();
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
});

describe('power-hour drinks', () => {
  it('counts a unit per round, scaled by pace', () => {
    const paces: [Pace, number][] = [['light', 1], ['normal', 1], ['heavy', 2]];
    for (const [pace, unit] of paces) {
      let s = init(players(3), mk({ twists: false }, { pace }), 4, T0);
      expect(s.unit).toBe(unit);
      expect(s.drinks).toEqual([unit, unit, unit]);
      s = tick(s, T0 + 4 * 60_000)!; // round 5
      expect(s.drinks).toEqual([5 * unit, 5 * unit, 5 * unit]);
      expect(summary(publicView(s)).drinks).toEqual(s.drinks);
    }
  });

  it('water mode stops a player\'s units, and can be switched off again', () => {
    let s = init(players(3), mk({ twists: false }), 4, T0);
    s = must(s, 1, { t: 'water', on: true });
    expect(apply(s, 1, { t: 'water', on: true }, T0)).toBeNull();
    s = tick(s, T0 + 2 * 60_000)!; // round 3
    expect(s.drinks).toEqual([3, 1, 3]);
    expect(s.sips).toEqual([3, 1, 3]);
    s = must(s, 1, { t: 'water', on: false });
    s = tick(s, T0 + 3 * 60_000)!;
    expect(s.drinks).toEqual([4, 2, 4]);
    expect(survivors(publicView(s))).toEqual([0, 2]);
  });

  it('twists: "all" adds to everyone not on water, "pick" taps once per seat and respects water', () => {
    const find = (kind: string) => {
      for (let seed = 1; seed < 400; seed++) {
        const s = init(players(4), mk({ rounds: 30 }, { level: 1 }), seed, T0);
        if (TWIST_BY_ID.get(s.plan[0]!.id)!.kind === kind) return { s, seed };
      }
      throw new Error('none');
    };
    const all = find('all').s;
    const r = all.plan[0]!.round;
    const base = tick(must(all, 2, { t: 'water', on: true }), T0 + (r - 2) * 60_000)!;
    const withTwist = tick(base, T0 + (r - 1) * 60_000)!;
    const u = withTwist.twist!.drink!;
    const extra = u.k === 'sip' ? u.n : 0;
    expect(withTwist.drinks[0]! - base.drinks[0]!).toBe(1 + extra);
    expect(withTwist.drinks[2]!).toBe(base.drinks[2]!); // on water: nothing at all
    expect(apply(withTwist, 0, { t: 'pick', seat: 0 }, T0)).toBeNull(); // not a pick twist

    const pickS = find('pick').s;
    const pr = pickS.plan[0]!.round;
    let p = tick(must(pickS, 3, { t: 'water', on: true }), T0 + (pr - 1) * 60_000)!;
    expect(p.twist!.kind).toBe('pick');
    const unitsOf = p.twist!.drink!.k === 'sip' ? (p.twist!.drink as { n: number }).n : 0;
    const before = p.drinks.slice();
    p = must(p, 1, { t: 'pick', seat: 0 });
    expect(p.drinks[0]).toBe(before[0]! + unitsOf);
    expect(apply(p, 1, { t: 'pick', seat: 0 }, T0)).toBeNull(); // already tapped
    p = must(p, 1, { t: 'pick', seat: 3 });
    expect(p.drinks[3]).toBe(before[3]); // on water
    expect(p.twist!.picked).toEqual([0, 3]);
    expect(apply(p, 1, { t: 'pick', seat: 9 }, T0)).toBeNull();
    const s = must(p, 0, { t: 'skip' });
    expect(s.twist).toBeNull();
  });
});

describe('power-hour permissions & robustness', () => {
  it('anyone may pause/resume/water; only the host (lowest live seat) skips or ends; illegal actions are null', () => {
    const s = init(players(3), mk(), 9, T0);
    expect(apply(s, 1, { t: 'end' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'skip' }, T0)).toBeNull(); // no twist right now
    expect(apply(s, 5, { t: 'pause' }, T0)).toBeNull();
    expect(apply(s, -1, { t: 'pause' }, T0)).toBeNull();
    expect(apply(s, 1, { t: 'resume' }, T0)).toBeNull(); // not paused
    expect(apply(s, 2, { t: 'pause' }, T0)).not.toBeNull();
    // host leaves: seat 1 becomes host
    const l = leave(s, 0, T0)!;
    expect(apply(l, 0, { t: 'pause' }, T0)).toBeNull();
    expect(apply(l, 2, { t: 'end' }, T0)).toBeNull();
    const ended = must(l, 1, { t: 'end' });
    expect(ended.phase).toBe('over');
    expect(ended.endReason).toBe('ended');
    expect(apply(ended, 1, { t: 'pause' }, T0)).toBeNull();
    expect(summary(publicView(ended)).outcome).not.toBeNull();
  });

  it('leave() keeps the game running for the rest and ends it when < 2 are left', () => {
    let s = init(players(3), mk({ twists: false }), 3, T0);
    s = leave(s, 2, T0)!;
    expect(leave(s, 2, T0)).toBeNull();
    s = tick(s, T0 + 60_000)!;
    expect(s.drinks).toEqual([2, 2, 1]);
    expect(summary(publicView(s)).toAct).toEqual([0, 1]);
    const e = leave(s, 1, T0 + 61_000)!;
    expect(e.phase).toBe('over');
    expect(e.endReason).toBe('left');
  });

  it('parseAction / parseView / parseSettings reject junk', () => {
    for (const bad of [null, 5, {}, { t: 'x' }, { t: 'water' }, { t: 'water', on: 'y' }, { t: 'pick', seat: 'a' }, { t: 'pick', seat: 16 }, { t: 'pick', seat: 1.5 }]) {
      expect(parseAction(bad)).toBeNull();
    }
    expect(parseAction({ t: 'pause', extra: 1 })).toEqual({ t: 'pause' });
    expect(parseAction({ t: 'water', on: true })).toEqual({ t: 'water', on: true });
    expect(parseAction({ t: 'pick', seat: 3 })).toEqual({ t: 'pick', seat: 3 });

    expect(parseSettings(null).interval).toBe(60);
    expect(parseSettings({ interval: 7, rounds: 5 })).toMatchObject({ interval: 60, rounds: 60 });
    expect(parseSettings({ interval: 90, rounds: 100, twists: false })).toMatchObject({ interval: 90, rounds: 100, twists: false });

    const s = tick(init(players(5), mk(), 11, T0), T0 + (init(players(5), mk(), 11, T0).plan[0]!.round - 1) * 60_000)!;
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
    bad((v) => (v.pub.twist.id = 'nope'));
    bad((v) => (v.pub.twist.kind = 'free'));
    bad((v) => (v.pub.twist.a = 9));
    bad((v) => (v.pub.twist.drink = { k: 'bogus' }));
    expect(parseView(null)).toBeNull();
    expect(parseView({ pub: 3 })).toBeNull();
  });

  it('milestones and flags', () => {
    expect(milestone(30, 60)).toBe('Halfway!');
    expect(milestone(60, 60)).toBe('Last round!');
    expect(milestone(50, 100)).toBe('Halfway!');
    expect(milestone(30, 100)).toBe('Thirty rounds in!');
    expect(milestone(7, 60)).toBeNull();
    expect(game.id).toBe('power-hour');
    expect(game.order).toBe(80);
    expect([game.minPlayers, game.maxPlayers, game.passAndPlay, game.hiddenInfo]).toEqual([2, 16, true, false]);
    expect(game.settings.summary(game.settings.defaults)).toContain('60 rounds');
  });

  it('stays inside the size budgets at 16 players', () => {
    const s0 = init(players(16), mk({ rounds: 100 }), 5, T0);
    let s = tick(s0, T0 + (s0.plan[0]!.round - 1) * 60_000)!;
    for (let i = 0; i < 16; i++) if (s.twist?.kind === 'pick') s = apply(s, 0, { t: 'pick', seat: i }, T0) ?? s;
    s = { ...s, drinks: s.drinks.map(() => 100_000) };
    expect(jsonSize(publicView(s))).toBeLessThanOrEqual(24 * 1024);
    expect(jsonSize(publicView(s))).toBeLessThan(2500);
    expect(jsonSize({ t: 'pick', seat: 15 })).toBeLessThan(4096);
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
          if (pub.pub.twist.kind === 'pick' && pub.pub.twist.picked.length === 0) expect(r.submit(n - 1, { t: 'pick', seat: 0 })).toBe(true);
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
      expect(sum.drinks![0]!).toBeGreaterThanOrEqual(60);
      expect(pub.sips[0]).toBe(60);
      if (n === 2) {
        expect(pub.sips[1]).toBeLessThan(15);
        expect(survivors(pub)).toEqual([0]);
      } else {
        expect(survivors(pub).length).toBe(16);
      }
      expect(sum.outcome!.winners).toEqual([]);
      expect(sum.outcome!.title).toBe('Power hour complete!');
      r.stop();
    });
  }
});
