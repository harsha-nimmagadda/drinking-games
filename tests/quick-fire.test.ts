import { describe, expect, it } from 'vitest';
import { TAGS, TOKENS, type Level, type NightRules, type Pace, type Tag } from '../src/drink';
import game from '../src/games/quick-fire';
import { CATEGORIES } from '../src/games/quick-fire/categories';
import {
  BOMB_SIPS,
  buzzSips,
  CLASH_GRACE_MS,
  CLASH_LIMIT_MS,
  FUSE_MS,
  REFLEX_LAG_MS,
  REFLEX_MIN_MS,
  REFLEX_TIMEOUT_MS,
  keptOf,
  losersOf,
  skip,
  apply,
  init,
  isBuzz,
  leave,
  MINI_IDS,
  parseAction,
  parseSettings,
  parseView,
  privateView,
  publicView,
  summary,
  tick,
  type MiniId,
  type QFAction,
  type QFSettings,
  type QFState,
} from '../src/games/quick-fire/engine';
import { CHALLENGES, ITEM_BY_ID, RHYME_WORDS } from '../src/games/quick-fire/rhymes';
import { makeRng } from '../src/games/rng';
import type { PlayerInfo, PlayMode } from '../src/games/types';
import { jsonSize } from '../src/games/util';
import { MatchRunner } from '../src/shell/runner';

const players = (n: number): PlayerInfo[] => Array.from({ length: n }, (_, i) => ({ seat: i, name: `P${i}`, kind: 'human' }));
const T0 = 1_000_000;

const mkSettings = (over: Partial<QFSettings> = {}, nightOver: Partial<NightRules> = {}): QFSettings => ({
  minis: [...MINI_IDS],
  rounds: 10,
  difficulty: 'normal',
  ...over,
  night: { level: 4, pace: 'normal', shots: true, nope: [], water: true, ...nightOver },
});

/** A turn action naming the current turn. */
function on(s: QFState, t: 'pass' | 'said' | 'ok' | 'oops' | 'fail', prev = false): QFAction {
  return t === 'oops' || t === 'fail' ? { t, turn: s.counter, prev } : { t, turn: s.counter };
}

function must(s: QFState, seat: number, a: QFAction, now = T0): QFState {
  const next = apply(s, seat, a, now);
  expect(next, `${JSON.stringify(a)} by ${seat} in ${s.phase}`).not.toBeNull();
  return next!;
}

/** Start a match whose first round is `mini`, then press Go at `now`. */
function startMini(mini: MiniId, n = 4, mode: PlayMode = 'online', over: Partial<QFSettings> = {}, seed = 1, now = T0): QFState {
  const s = init(players(n), mkSettings({ minis: [mini], ...over }), seed, now, mode);
  expect(s.mini).toBe(mini);
  expect(s.phase).toBe('intro');
  return must(s, s.holder, { t: 'go' }, now);
}

describe('quick-fire content sanity', () => {
  it('has >= 70 categories, >= 40 rhyme words, >= 30 challenges per level, unique ids, unique texts, honest tags', () => {
    const all = [...CATEGORIES, ...RHYME_WORDS, ...CHALLENGES];
    const ids = all.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const validTags = new Set<string>(TAGS.map((t) => t.id));
    for (const lvl of [1, 2, 3, 4] as Level[]) {
      expect(CATEGORIES.filter((p) => p.level === lvl).length).toBeGreaterThanOrEqual(70);
      expect(RHYME_WORDS.filter((p) => p.level === lvl).length).toBeGreaterThanOrEqual(40);
      expect(CHALLENGES.filter((p) => p.level === lvl).length).toBeGreaterThanOrEqual(30);
    }
    const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
    expect(new Set(CATEGORIES.map((p) => norm(p.text))).size).toBe(CATEGORIES.length);
    expect(new Set(RHYME_WORDS.map((p) => norm(p.text))).size).toBe(RHYME_WORDS.length);
    expect(new Set(CHALLENGES.map((p) => norm(p.text))).size).toBe(CHALLENGES.length);
    const known = new Set<string>(TOKENS);
    for (const p of all) {
      expect(p.text.trim().length).toBeGreaterThan(2);
      for (const t of p.tags ?? []) expect(validTags.has(t)).toBe(true);
      for (const m of p.text.matchAll(/\{([^}]+)\}/g)) expect(known.has(m[1]!)).toBe(true);
      if (p.level === 4) expect(p.tags?.length ?? 0).toBeGreaterThan(0);
    }
    expect(ITEM_BY_ID.size).toBe(RHYME_WORDS.length + CHALLENGES.length);
  });
});

describe('settings & mini selection', () => {
  it('parseSettings clamps and never leaves the mix empty', () => {
    expect(parseSettings(null).minis).toEqual(MINI_IDS);
    expect(parseSettings({ minis: [] }).minis).toEqual(MINI_IDS);
    expect(parseSettings({ minis: ['bogus'] }).minis).toEqual(MINI_IDS);
    expect(parseSettings({ minis: ['buzz', 'bomb', 'buzz'] }).minis).toEqual(['bomb', 'buzz']);
    expect(parseSettings({ rounds: 7, difficulty: 'x' })).toMatchObject({ rounds: 10, difficulty: 'normal' });
  });

  it('only picks selected minis over a whole match, and cycles through all of them', () => {
    for (const minis of [['buzz'], ['bomb', 'rhyme'], [...MINI_IDS]] as MiniId[][]) {
      let s = init(players(4), mkSettings({ minis, rounds: 20 }), 5, T0, 'pass');
      const seen = new Set<MiniId>();
      for (let i = 0; i < 20; i++) {
        expect(minis).toContain(s.mini);
        seen.add(s.mini);
        s = finishAny(s);
      }
      expect(s.phase).toBe('over');
      expect([...seen].sort()).toEqual([...minis].sort());
    }
  });
});

/** Play the current round to its result and acknowledge it. */
/** The first loser (or anybody, when nobody drinks) opens the next box. */
function next(s: QFState, now = T0): QFState {
  return must(s, losersOf(publicView(s))[0] ?? 0, { t: 'next' }, now);
}

function finishAny(s: QFState, now = T0): QFState {
  let cur = must(s, s.holder, { t: 'go' }, now);
  switch (cur.mini) {
    case 'bomb':
      cur = tick(cur, cur.explodesAt)!;
      break;
    case 'buzz':
      cur = must(cur, cur.holder, on(cur, 'oops'), now);
      break;
    case 'clash':
      cur = must(cur, cur.holder, on(cur, 'fail'), now);
      break;
    case 'reflex':
      if (cur.mode === 'pass') {
        cur = tick(cur, cur.goAt)!;
        cur = must(cur, 0, { t: 'loser', seat: 1 }, cur.goAt);
      } else {
        cur = tick(cur, cur.goAt)!;
        cur = tick(cur, cur.goAt + 10_000)!;
      }
      break;
    case 'rhyme':
      cur = must(cur, cur.holder, { t: 'loser', seat: 1 }, now);
      break;
  }
  expect(cur.phase).toBe('result');
  return next(cur, now);
}

describe('Hot Potato Bomb', () => {
  it('keeps the explosion time out of the public view and the private view', () => {
    const s = startMini('bomb');
    const json = JSON.stringify({ pub: publicView(s), priv: privateView() });
    expect(json).not.toContain(String(s.explodesAt));
    expect(json).not.toContain('explodesAt');
    expect(json).not.toContain('fuseMs":' + s.fuseMs); // only the result reveals it
    expect(publicView(s).result).toBeNull();
    // Fuse within the configured range.
    expect(s.fuseMs).toBeGreaterThanOrEqual(FUSE_MS.normal[0]);
    expect(s.fuseMs).toBeLessThanOrEqual(FUSE_MS.normal[1]);
    const hard = startMini('bomb', 4, 'online', { difficulty: 'hard' }, 3);
    expect(hard.fuseMs).toBeGreaterThanOrEqual(FUSE_MS.hard[0]);
    expect(hard.fuseMs).toBeLessThanOrEqual(FUSE_MS.hard[1]);
  });

  it('only the holder can pass online; any seat can in pass & play; passing goes round the table', () => {
    const s = startMini('bomb', 4, 'online');
    const holder = s.holder;
    const other = (holder + 2) % 4;
    expect(apply(s, other, on(s, 'pass'), T0)).toBeNull();
    const p1 = must(s, holder, on(s, 'pass'));
    expect(p1.holder).toBe((holder + 1) % 4);
    expect(p1.passes).toBe(1);
    expect(apply(p1, holder, on(p1, 'pass'), T0)).toBeNull(); // no longer the holder

    const ps = startMini('bomb', 4, 'pass');
    const q = must(ps, (ps.holder + 2) % 4, on(ps, 'pass'));
    expect(q.holder).toBe((ps.holder + 1) % 4);
  });

  it('does not explode early, explodes via tick, and the holder drinks 3 (scaled by pace)', () => {
    const s = startMini('bomb', 3, 'online', {}, 2);
    expect(tick(s, s.explodesAt - 1)).toBeNull();
    const passed = must(s, s.holder, on(s, 'pass'));
    const boom = tick(passed, passed.explodesAt)!;
    expect(boom.phase).toBe('result');
    expect(boom.result!.penalties).toEqual([{ seat: passed.holder, drink: { k: 'sip', n: BOMB_SIPS }, why: 'boom' }]);
    expect(boom.result!.fuseMs).toBe(s.fuseMs); // revealed now
    const done = next(boom);
    expect(done.drinks[passed.holder]).toBe(3);
    expect(summary(publicView(done)).drinks).toEqual(done.drinks);
    // heavy pace doubles it, water swap zeroes it
    const hv = startMini('bomb', 3, 'online', { }, 2);
    const heavy = init(players(3), mkSettings({ minis: ['bomb'] }, { pace: 'heavy' }), 2, T0, 'online');
    const hb = tick(must(heavy, heavy.holder, { t: 'go' }), T0 + 60_000)!;
    expect(next(hb).drinks[hb.holder]).toBe(6);
    const wet = next(must(hb, hb.holder, { t: 'water', on: true }));
    expect(wet.drinks[hb.holder]).toBe(0);
    expect(wet.waters[hb.holder]).toBe(1);
    expect(hv.phase).toBe('bomb');
  });

  it('illegal actions are rejected', () => {
    const s = init(players(3), mkSettings({ minis: ['bomb'] }), 1, T0, 'online');
    expect(apply(s, 0, on(s, 'pass'), T0)).toBeNull(); // intro
    expect(apply(s, 0, { t: 'next' }, T0)).toBeNull();
    expect(apply(s, 0, on(s, 'oops'), T0)).toBeNull();
    const b = must(s, s.holder, { t: 'go' });
    expect(apply(b, b.holder, { t: 'go' }, T0)).toBeNull();
    expect(apply(b, 0, { t: 'tap', ms: null }, T0)).toBeNull();
    expect(apply(b, 9, on(b, 'pass'), T0)).toBeNull();
    expect(apply(b, b.holder, { t: 'loser', seat: 0 }, T0)).toBeNull();
  });

  it('leave(): the bomb passes on when the holder leaves; the match ends if < 2 remain', () => {
    const s = startMini('bomb', 3, 'online');
    const h = s.holder;
    const l = leave(s, h, T0)!;
    expect(l.gone[h]).toBe(true);
    expect(l.holder).toBe((h + 1) % 3);
    expect(l.phase).toBe('bomb');
    const l2 = leave(l, (h + 1) % 3, T0)!;
    expect(l2.phase).toBe('over');
    expect(l2.endReason).toBe('left');
    // a gone player never holds it again
    let t = startMini('bomb', 4, 'pass');
    t = leave(t, (t.holder + 1) % 4, T0)!;
    const nxt = must(t, t.holder, on(t, 'pass'));
    expect(t.gone[nxt.holder]).toBe(false);
  });
});

describe('Buzz Count', () => {
  it('rule: multiples of N or numbers containing N', () => {
    const buzzes7 = Array.from({ length: 100 }, (_, i) => i + 1).filter((c) => isBuzz(c, 7));
    expect(buzzes7).toEqual([7, 14, 17, 21, 27, 28, 35, 37, 42, 47, 49, 56, 57, 63, 67, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 84, 87, 91, 97, 98]);
    expect(isBuzz(13, 3)).toBe(true);
    expect(isBuzz(12, 4)).toBe(true);
    expect(isBuzz(10, 9)).toBe(false);
    expect(isBuzz(19, 9)).toBe(true);
    expect(isBuzz(1, 7)).toBe(false);
  });

  it('penalty is count / 5 sips, min 1, max 5', () => {
    expect([1, 4, 5, 9, 10, 24, 25, 40, 99].map(buzzSips)).toEqual([1, 1, 1, 1, 2, 4, 5, 5, 5]);
  });

  it('N is 7 on normal and 3-9 on hard; counting goes round the table and mess-up drinks, then restarts', () => {
    let s = startMini('buzz', 3, 'online');
    expect(s.buzzN).toBe(7);
    expect(s.count).toBe(1);
    const first = s.holder;
    for (let i = 1; i <= 12; i++) {
      expect(s.count).toBe(i);
      expect(s.holder).toBe((first + i - 1) % 3);
      expect(apply(s, (s.holder + 1) % 3, on(s, 'said'), T0)).toBeNull(); // only the speaker (online)
      s = must(s, s.holder, on(s, 'said'));
    }
    expect(s.count).toBe(13);
    const flunker = s.holder;
    expect(apply(s, (flunker + 1) % 3, on(s, 'oops'), T0)).toBeNull(); // not for somebody else
    const over = must(s, flunker, on(s, 'oops'));
    expect(over.result!.penalties).toEqual([{ seat: flunker, drink: { k: 'sip', n: 2 }, why: 'buzz' }]);
    expect(over.result!.count).toBe(13);
    const nx = next(over);
    expect(nx.drinks[flunker]).toBe(2);
    expect(nx.phase).toBe('intro');
    const again = must(nx, nx.holder, { t: 'go' });
    expect(again.count).toBe(1); // restarts

    for (let seed = 1; seed < 30; seed++) {
      const h = startMini('buzz', 3, 'online', { difficulty: 'hard' }, seed);
      expect(h.buzzN).toBeGreaterThanOrEqual(3);
      expect(h.buzzN).toBeLessThanOrEqual(9);
    }
  });

  it('pass & play: any seat can confirm "said it"', () => {
    const s = startMini('buzz', 3, 'pass');
    expect(must(s, (s.holder + 1) % 3, on(s, 'said')).count).toBe(2);
  });

  it('leave(): the speaker leaving passes the turn without changing the count', () => {
    let s = startMini('buzz', 3, 'online');
    s = must(s, s.holder, on(s, 'said'));
    const l = leave(s, s.holder, T0)!;
    expect(l.count).toBe(2);
    expect(l.gone[s.holder]).toBe(true);
    expect(l.holder).not.toBe(s.holder);
  });
});

describe('Category Clash', () => {
  it('times out after 5 s (plus grace) and the speaker drinks 2; "ok" passes the turn and restarts the clock', () => {
    const s = startMini('clash', 3, 'online');
    expect(publicView(s).limitMs).toBe(CLASH_LIMIT_MS);
    expect(tick(s, T0 + CLASH_LIMIT_MS)).toBeNull();
    const a = must(s, s.holder, on(s, 'ok'), T0 + 3000);
    expect(a.holder).toBe((s.holder + 1) % 3);
    expect(a.counter).toBe(s.counter + 1);
    expect(tick(a, T0 + 3000 + CLASH_LIMIT_MS)).toBeNull();
    const t = tick(a, T0 + 3000 + CLASH_LIMIT_MS + CLASH_GRACE_MS)!;
    expect(t.result!.penalties).toEqual([{ seat: a.holder, drink: { k: 'sip', n: 2 }, why: 'time' }]);
    expect(apply(s, (s.holder + 1) % 3, on(s, 'ok'), T0)).toBeNull(); // online: only the speaker
  });

  it('a fail drinks 2 for the speaker, and only the speaker can call it', () => {
    const s = startMini('clash', 4, 'online');
    expect(apply(s, (s.holder + 1) % 4, on(s, 'fail'), T0)).toBeNull();
    const f = must(s, s.holder, on(s, 'fail'));
    expect(f.result!.penalties[0]).toMatchObject({ seat: s.holder, why: 'fail' });
    expect(next(f).drinks[s.holder]).toBe(2);
  });

  it('leave(): speaker leaving restarts the turn for the next player', () => {
    const s = startMini('clash', 3, 'online');
    const l = leave(s, s.holder, T0 + 4000)!;
    expect(l.holder).toBe((s.holder + 1) % 3);
    expect(tick(l, T0 + 4000 + CLASH_LIMIT_MS)).toBeNull();
  });
});

describe('Reflex', () => {
  it('online: nobody can tap-win before green; false start drinks 3; last tap drinks 2', () => {
    const s = startMini('reflex', 4, 'online');
    expect(publicView(s).stage).toBe('wait');
    expect(JSON.stringify(publicView(s))).not.toContain(String(s.goAt));
    expect(tick(s, s.goAt - 1)).toBeNull();
    // seat 3 jumps the gun
    const early = must(s, 3, { t: 'tap', ms: null }, s.goAt - 500);
    expect(publicView(early).falseStarts).toEqual([3]);
    expect(apply(early, 3, { t: 'tap', ms: null }, s.goAt - 400)).toBeNull(); // already out
    const green = tick(early, early.goAt)!;
    expect(publicView(green).stage).toBe('go');
    let g = must(green, 1, { t: 'tap', ms: 200 }, green.goAt + 200);
    g = must(g, 0, { t: 'tap', ms: 250 }, green.goAt + 250);
    expect(apply(g, 0, { t: 'tap', ms: 260 }, green.goAt + 260)).toBeNull(); // double tap
    expect(g.phase).toBe('reflex');
    g = must(g, 2, { t: 'tap', ms: 900 }, green.goAt + 900);
    expect(g.phase).toBe('result');
    const pens = g.result!.penalties;
    expect(pens).toContainEqual({ seat: 3, drink: { k: 'sip', n: 3 }, why: 'false' });
    expect(pens).toContainEqual({ seat: 2, drink: { k: 'sip', n: 2 }, why: 'last' });
    expect(pens).toHaveLength(2);
    expect(g.result!.taps.map((t) => t.seat)).toEqual([1, 0, 2]);
    expect(g.result!.taps[0]!.ms).toBe(200);
    const done = next(g);
    expect(done.drinks).toEqual([0, 0, 2, 3]);
  });

  it('a tap that lands after goAt but before the next tick still counts as a real tap', () => {
    const s = startMini('reflex', 2, 'online');
    const t = must(s, 0, { t: 'tap', ms: 100 }, s.goAt + 100);
    expect(t.falseStarts).toEqual([]);
    expect(t.tapped).toHaveLength(1);
    expect(t.stage).toBe('go');
  });

  it('players who never tap time out and drink instead of the last tapper', () => {
    const s = startMini('reflex', 4, 'online');
    let g = tick(s, s.goAt)!;
    g = must(g, 2, { t: 'tap', ms: 300 }, s.goAt + 300);
    g = must(g, 1, { t: 'tap', ms: 400 }, s.goAt + 400);
    expect(tick(g, s.goAt + REFLEX_TIMEOUT_MS + REFLEX_LAG_MS - 1)).toBeNull();
    const end = tick(g, s.goAt + REFLEX_TIMEOUT_MS + REFLEX_LAG_MS)!;
    expect(end.phase).toBe('result');
    const slow = end.result!.penalties.filter((p) => p.why === 'slow').map((p) => p.seat).sort();
    expect(slow).toEqual([0, 3]);
    expect(end.result!.penalties.some((p) => p.why === 'last')).toBe(false);
  });

  it('a lone tapper with everyone else false-starting is not "last"; all false = only false starts', () => {
    const s = startMini('reflex', 2, 'online');
    let g = must(s, 0, { t: 'tap', ms: null }, s.goAt - 100);
    g = must(g, 1, { t: 'tap', ms: null }, s.goAt - 50);
    expect(g.phase).toBe('result');
    expect(g.result!.penalties.map((p) => p.why)).toEqual(['false', 'false']);
    const s3 = startMini('reflex', 3, 'online');
    let h = must(s3, 0, { t: 'tap', ms: null }, s3.goAt - 100);
    h = must(h, 1, { t: 'tap', ms: null }, s3.goAt - 90);
    h = tick(h, s3.goAt)!;
    h = must(h, 2, { t: 'tap', ms: 100 }, s3.goAt + 100);
    expect(h.result!.penalties.map((p) => p.why).sort()).toEqual(['false', 'false']);
  });

  it('leave(): a missing player no longer blocks the round', () => {
    const s = startMini('reflex', 3, 'online');
    let g = tick(s, s.goAt)!;
    g = must(g, 0, { t: 'tap', ms: 100 }, s.goAt + 100);
    g = must(g, 1, { t: 'tap', ms: 200 }, s.goAt + 200);
    expect(g.phase).toBe('reflex');
    const l = leave(g, 2, s.goAt + 250)!;
    expect(l.phase).toBe('result');
    expect(l.result!.penalties).toEqual([{ seat: 1, drink: { k: 'sip', n: 2 }, why: 'last' }]);
  });

  it('one phone: wait, then green, then the table picks the loser (seatPicker)', () => {
    let s = startMini('reflex', 4, 'pass');
    expect(ITEM_BY_ID.get(s.itemId!)).toBeDefined(); // a physical challenge is shown
    expect(apply(s, 0, { t: 'tap', ms: 1 }, s.goAt + 1)).toBeNull(); // taps are online only
    expect(apply(s, 0, { t: 'loser', seat: 2 }, s.goAt - 1)).toBeNull(); // not green yet
    expect(tick(s, s.goAt - 1)).toBeNull();
    s = tick(s, s.goAt)!;
    expect(publicView(s).stage).toBe('go');
    expect(tick(s, s.goAt + 99_999)).toBeNull(); // never times out
    const r = must(s, 3, { t: 'loser', seat: 2 }, s.goAt + 1000);
    expect(r.result!.penalties).toEqual([{ seat: 2, drink: { k: 'sip', n: 2 }, why: 'last' }]);
    expect(apply(r, 0, { t: 'loser', seat: 1 }, T0)).toBeNull();
    expect(next(r).drinks[2]).toBe(2);
  });
});

describe('Rhyme Chain', () => {
  it('shows a word, and tapping the loser makes them drink 2; gone / bad seats are rejected', () => {
    const s = startMini('rhyme', 4, 'pass');
    expect(RHYME_WORDS.some((w) => w.id === s.itemId)).toBe(true);
    expect(apply(s, 0, { t: 'loser', seat: 9 }, T0)).toBeNull();
    const gone = leave(s, 3, T0)!;
    expect(apply(gone, 0, { t: 'loser', seat: 3 }, T0)).toBeNull();
    const r = must(s, 1, { t: 'loser', seat: 2 });
    expect(next(r).drinks).toEqual([0, 0, 2, 0]);
  });
});

describe('filters and views', () => {
  it('respects level and nope tags over 150 seeds with random rules', () => {
    const allTags = TAGS.map((t) => t.id);
    const paces: Pace[] = ['light', 'normal', 'heavy'];
    for (let seed = 1; seed <= 150; seed++) {
      const rng = makeRng(seed * 31);
      const n = 2 + rng.int(15);
      const maxLevel = (1 + rng.int(4)) as Level;
      const nope: Tag[] = allTags.filter(() => rng.int(3) === 0);
      const rules: NightRules = { level: maxLevel, pace: paces[rng.int(3)]!, shots: rng.int(2) === 0, nope, water: true };
      const mode: PlayMode = rng.int(2) === 0 ? 'pass' : 'online';
      let s = init(players(n), { night: rules, minis: [...MINI_IDS], rounds: 20, difficulty: 'normal' }, seed, T0, mode);
      for (let r = 0; r < 20; r++) {
        if (s.itemId) {
          const item = [...CATEGORIES, ...RHYME_WORDS, ...CHALLENGES].find((p) => p.id === s.itemId)!;
          expect(item.level).toBeLessThanOrEqual(maxLevel);
          for (const t of item.tags ?? []) expect(nope.includes(t)).toBe(false);
        }
        s = finishAny(s);
      }
      expect(s.phase).toBe('over');
    }
  });

  it('parseAction / parseView reject garbage and round-trip good data', () => {
    for (const bad of [null, 1, {}, { t: 'x' }, { t: 'loser' }, { t: 'loser', seat: 'a' }, { t: 'loser', seat: 99 }, { t: 'pass' }, { t: 'oops', turn: 1 }, { t: 'water' }, { t: 'tap' }, { t: 'tap', ms: -1 }, { t: 'tap', ms: 1e9 }]) {
      expect(parseAction(bad)).toBeNull();
    }
    expect(parseAction({ t: 'loser', seat: 3 })).toEqual({ t: 'loser', seat: 3 });
    expect(parseAction({ t: 'next', water: [1] })).toEqual({ t: 'next' });
    expect(parseAction({ t: 'tap', ms: null })).toEqual({ t: 'tap', ms: null });

    let s = startMini('reflex', 3, 'online');
    s = tick(s, s.goAt)!;
    s = must(s, 0, { t: 'tap', ms: 50 }, s.goAt + 50);
    const finished = tick(s, s.goAt + 5000)!;
    for (const st of [startMini('bomb'), startMini('rhyme'), startMini('buzz'), s, finished]) {
      const good = JSON.parse(JSON.stringify({ pub: publicView(st), priv: privateView() }));
      expect(parseView(good)).toEqual(good);
    }
    const good = JSON.parse(JSON.stringify({ pub: publicView(finished), priv: null }));
    const bad = (fn: (v: any) => void) => {
      const c = structuredClone(good);
      fn(c);
      expect(parseView(c)).toBeNull();
    };
    bad((v) => (v.priv = { x: 1 }));
    bad((v) => (v.pub.n = 1));
    bad((v) => (v.pub.phase = 'bogus'));
    bad((v) => (v.pub.mini = 'bogus'));
    bad((v) => (v.pub.itemId = 'nope'));
    bad((v) => (v.pub.drinks = [0]));
    bad((v) => (v.pub.result.penalties[0].seat = 99));
    bad((v) => (v.pub.result.penalties[0].drink = { k: 'x' }));
    bad((v) => (v.pub.holder = -1));
    bad((v) => (v.pub.prev = 7));
    bad((v) => (v.pub.water = [9]));
    bad((v) => (v.pub.waters = [0]));
    bad((v) => (v.pub.log[0].lost[0].why = 'x'));
    bad((v) => (v.pub.log[0].best = { seat: 0 }));
    expect(parseView(null)).toBeNull();
  });

  it('flags and size budget at 16 players', () => {
    expect(game.id).toBe('quick-fire');
    expect(game.order).toBe(90);
    expect(game.minPlayers).toBe(2);
    expect(game.maxPlayers).toBe(16);
    expect(game.passAndPlay).toBe(true);
    expect(game.hiddenInfo).toBe(false);
    let s = startMini('reflex', 16, 'online');
    s = tick(s, s.goAt)!;
    for (let i = 0; i < 15; i++) s = must(s, i, { t: 'tap', ms: 10 + i }, s.goAt + 10 + i);
    s = tick(s, s.goAt + 5000)!;
    expect(jsonSize(publicView(s))).toBeLessThanOrEqual(24 * 1024);
    expect(jsonSize(publicView(s))).toBeLessThan(4 * 1024);
  });
});

describe('quick-fire full matches (MatchRunner)', () => {
  for (const mode of ['pass', 'online'] as PlayMode[]) {
    for (const n of [2, 6, 16]) {
      it(`plays a full ${mode} match with ${n} players`, () => {
        let now = T0;
        const r = new MatchRunner(game, players(n), mkSettings({ rounds: 10 }), { manual: true, now: () => now, seed: n * 13, mode });
        let guard = 0;
        const seen = new Set<MiniId>();
        while (!r.over && guard++ < 3000) {
          const s = r.state as QFState;
          const pub = publicView(s);
          expect(parseView(JSON.parse(JSON.stringify(r.view(0))))).not.toBeNull();
          switch (pub.phase) {
            case 'intro':
              seen.add(pub.mini);
              expect(r.submit(pub.holder, { t: 'go' })).toBe(true);
              break;
            case 'bomb':
              if (guard % 3 === 0) {
                now = s.explodesAt;
                r.tick();
              } else {
                expect(r.submit(pub.holder, on(s, 'pass'))).toBe(true);
              }
              break;
            case 'buzz':
              if (pub.count > 6) expect(r.submit(pub.holder, on(s, 'oops'))).toBe(true);
              else expect(r.submit(pub.holder, on(s, 'said'))).toBe(true);
              break;
            case 'clash':
              if (guard % 2 === 0) {
                now += CLASH_LIMIT_MS + CLASH_GRACE_MS + 1;
                r.tick();
              } else {
                expect(r.submit(pub.holder, on(s, 'ok'))).toBe(true);
              }
              break;
            case 'reflex':
              now = s.goAt + 1;
              r.tick();
              if (mode === 'pass') {
                expect(r.submit(0, { t: 'loser', seat: n - 1 })).toBe(true);
              } else {
                for (let i = 0; i < n - 1 && !r.over; i++) {
                  if ((r.state as QFState).phase === 'reflex') r.submit(i, { t: 'tap', ms: 200 + i });
                }
                now += 10_000;
                r.tick();
              }
              break;
            case 'rhyme':
              expect(r.submit(pub.holder, { t: 'loser', seat: n - 1 })).toBe(true);
              break;
            case 'result':
              expect(r.submit(losersOf(pub)[0] ?? 0, { t: 'next' })).toBe(true);
              break;
          }
        }
        expect(r.over).toBe(true);
        expect(seen.size).toBeGreaterThanOrEqual(4);
        const sum = r.summary();
        expect(sum.outcome).not.toBeNull();
        expect(sum.drinks?.length).toBe(n);
        expect(sum.drinks?.some((d) => d > 0)).toBe(true);
        r.stop();
      });
    }
  }
});

describe('quick-fire polish fixes', () => {
  it('reflex is judged by reaction, not by arrival, within reason', () => {
    const s = startMini('reflex', 3, 'online');
    const at = s.goAt;
    // Seat 0 is quick on a slow line: its tap arrives last, with the best time.
    let g = must(s, 1, { t: 'tap', ms: 300 }, at + 340);
    g = must(g, 2, { t: 'tap', ms: 420 }, at + 460);
    g = must(g, 0, { t: 'tap', ms: 250 }, at + 900);
    expect(g.result!.taps).toEqual([{ seat: 0, ms: 250 }, { seat: 1, ms: 300 }, { seat: 2, ms: 420 }]);
    expect(g.result!.penalties).toEqual([{ seat: 2, drink: { k: 'sip', n: 2 }, why: 'last' }]);
    expect(publicView(g).log[0]).toEqual({ mini: 'reflex', lost: [{ seat: 2, why: 'last' }], best: { seat: 0, ms: 250 } });
    // Nobody is quicker than a person can be, nor older than the longest believable trip, nor in the future.
    const claim = (ms: number, when: number) => must(s, 0, { t: 'tap', ms }, at + when).tapped[0]!.ms;
    expect(claim(0, 200)).toBe(REFLEX_MIN_MS);
    expect(claim(200, 2500)).toBe(2500 - REFLEX_LAG_MS);
    expect(claim(9000, 500)).toBe(500);
  });

  it('a dead heat for last is shared, a dead heat all round is free', () => {
    const s = startMini('reflex', 3, 'online');
    const run = (ms: number[]) => ms.reduce((g, m, i) => must(g, i, { t: 'tap', ms: m }, s.goAt + 600), s).result!.penalties.map((p) => p.seat);
    expect(run([250, 400, 400])).toEqual([1, 2]);
    expect(run([400, 400, 400])).toEqual([]);
  });

  it('a tap from a phone still showing "wait" is a false start, even if the host is already green', () => {
    const s = startMini('reflex', 3, 'online');
    expect(must(s, 0, { t: 'tap', ms: null }, s.goAt + 60).falseStarts).toEqual([0]);
    expect(must(s, 0, { t: 'tap', ms: 200 }, s.goAt - 60).falseStarts).toEqual([0]);
  });

  it('a double tap never plays the next turn', () => {
    for (const [mini, t] of [['bomb', 'pass'], ['buzz', 'said'], ['clash', 'ok']] as const) {
      const s = startMini(mini, 3, 'pass');
      const once = must(s, s.holder, on(s, t));
      expect(apply(once, 0, on(s, t), T0)).toBeNull();
    }
  });

  it('the next player can call the one before them, for the right number', () => {
    let s = startMini('buzz', 3, 'online');
    expect(apply(s, s.holder, on(s, 'oops', true), T0)).toBeNull(); // nobody before the first
    for (let i = 0; i < 10; i++) s = must(s, s.holder, on(s, 'said'));
    const prev = s.prev!;
    const r = must(s, s.holder, on(s, 'oops', true));
    expect(r.result!.count).toBe(10);
    expect(r.result!.penalties).toEqual([{ seat: prev, drink: { k: 'sip', n: 2 }, why: 'buzz' }]);
    const left = leave(s, prev, T0)!;
    expect(apply(left, left.holder, on(left, 'oops', true), T0)).toBeNull();
    const c = startMini('clash', 3, 'online');
    const c2 = must(c, c.holder, on(c, 'ok'));
    expect(must(c2, c2.holder, on(c2, 'fail', true)).result!.penalties[0]!.seat).toBe(c.holder);
  });

  it('only the striker starts, and only the starter or the loser ends a rhyme', () => {
    const s = init(players(3), mkSettings({ minis: ['rhyme'] }), 4, T0, 'online');
    const [a, b, c] = [s.holder, (s.holder + 1) % 3, (s.holder + 2) % 3];
    expect(apply(s, b, { t: 'go' }, T0)).toBeNull();
    const r = must(s, a, { t: 'go' });
    expect(apply(r, b, { t: 'loser', seat: c }, T0)).toBeNull();
    expect(must(r, b, { t: 'loser', seat: b }).phase).toBe('result');
    expect(must(r, a, { t: 'loser', seat: c }).phase).toBe('result');
  });

  it('only losers pick water and go on; water counts apart', () => {
    const s = startMini('bomb', 3, 'online');
    const r = tick(s, s.explodesAt)!;
    const loser = s.holder;
    const other = (loser + 1) % 3;
    expect(apply(r, other, { t: 'water', on: true }, T0)).toBeNull();
    expect(apply(r, other, { t: 'next' }, T0)).toBeNull();
    const w = must(r, loser, { t: 'water', on: true });
    expect(apply(w, loser, { t: 'water', on: true }, T0)).toBeNull();
    const n = next(w);
    expect([n.drinks[loser], n.waters[loser], n.water]).toEqual([0, 1, []]);
  });

  it('the host can skip an idle player in every phase that waits for one', () => {
    for (const mini of ['bomb', 'buzz', 'clash', 'rhyme'] as MiniId[]) {
      const i = init(players(3), mkSettings({ minis: [mini] }), 6, T0, 'online');
      expect(skip(i, i.holder, T0)!.holder).toBe((i.holder + 1) % 3);
      const s = must(i, i.holder, { t: 'go' });
      expect(skip(s, (s.holder + 1) % 3, T0)).toBeNull();
      expect(skip(s, s.holder, T0)!.holder).toBe((s.holder + 1) % 3);
    }
    const b = startMini('bomb', 3, 'online');
    const r = tick(b, b.explodesAt)!;
    const n = skip(r, r.holder, T0)!;
    expect(n.round).toBe(2);
    expect(n.drinks).toEqual([0, 0, 0]);
  });

  it('can be ended early, and nobody is praised for drinking', () => {
    const s = finishAny(init(players(3), mkSettings({ minis: ['bomb'], rounds: 5 }), 3, T0, 'online'));
    const e = must(s, 0, { t: 'end' });
    const o = summary(publicView(e)).outcome!;
    expect(o.winners).toEqual([]);
    expect(o.text).toMatch(/kept 1 of 1 box unburnt/);
    expect(keptOf(publicView(e)).reduce((x, y) => x + y)).toBe(2);
    expect(summary(publicView(e)).scores).toBeUndefined();
    expect(parseView(JSON.parse(JSON.stringify({ pub: publicView(e), priv: null })))).not.toBeNull();
  });
});
