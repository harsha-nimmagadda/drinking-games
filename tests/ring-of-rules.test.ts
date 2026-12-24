import { describe, expect, it } from 'vitest';
import { drinkUnits, TAGS, TOKENS, type Level, type NightRules, type Tag } from '../src/drink';
import game from '../src/games/ring-of-rules';
import {
  apply,
  init,
  leave,
  mateGroup,
  parseAction,
  parseView,
  privateView,
  publicView,
  skip,
  summary,
  waitSeat,
  type RorAction,
  type RorSettings,
  type RorState,
} from '../src/games/ring-of-rules/engine';
import { ALL_RULES, CLASSIC_RULES, chooseRule, RULE_BY_ID, WILD_RULES } from '../src/games/ring-of-rules/rules';
import { makeRng } from '../src/games/rng';
import type { PlayerInfo } from '../src/games/types';
import { jsonSize } from '../src/games/util';
import { MatchRunner } from '../src/shell/runner';

const players = (n: number): PlayerInfo[] => Array.from({ length: n }, (_, i) => ({ seat: i, name: `P${i}`, kind: 'human' }));
const T0 = 1_000_000;
/** A new match with seat 0 up first (the real starter is random). */
const start = (n: number, set: RorSettings, seed: number): RorState => ({ ...init(players(n), set, seed, T0), actor: 0 });

const mkSettings = (over: Partial<RorSettings> = {}, nightOver: Partial<NightRules> = {}): RorSettings => ({
  preset: 'classic',
  deck: 52,
  ...over,
  night: { level: 2, pace: 'normal', shots: true, nope: [], water: true, ...nightOver },
});

function must(s: RorState, seat: number, a: RorAction): RorState {
  const next = apply(s, seat, a, T0);
  expect(next, `${JSON.stringify(a)} by ${seat} in ${s.phase}`).not.toBeNull();
  return next!;
}

/** Put a specific rank on top of the deck. */
function rig(s: RorState, rank: number): RorState {
  const idx = s.deck.findIndex((c) => c.r === rank);
  const deck = s.deck.slice();
  const c = idx >= 0 ? deck.splice(idx, 1)[0]! : { r: rank as 1, s: 'S' as const };
  return { ...s, deck: [c, ...deck] };
}

/** Draw rank `rank` as the current actor. */
const drawRank = (s: RorState, rank: number) => must(rig(s, rank), s.actor, { t: 'draw' });
const cheers = (s: RorState, water: number[] = []) => {
  for (const seat of water) s = must(s, seat, { t: 'water', seat, on: true });
  return must(s, waitSeat(s), { t: 'cheers' });
};

/** Resolve whatever is open so the next player can draw. */
function finishTurn(s: RorState): RorState {
  if (s.phase === 'rule') {
    const kind = RULE_BY_ID.get(s.rule!.id)!.kind;
    if (kind === 'target') s = must(s, s.actor, { t: 'pick', seat: (s.actor + 1) % s.n });
    else if (kind === 'loser') s = must(s, s.actor, { t: 'pick', seat: s.n - 1 });
    else if (kind === 'mate') s = must(s, s.actor, { t: 'skip' });
    else if (kind === 'rule') s = must(s, s.actor, { t: 'rule', text: 'no pointing' });
    else if (kind === 'dare') s = must(s, s.actor, { t: 'done' });
    else s = must(s, s.actor, { t: 'ack' });
  }
  if (s.phase === 'drink') s = cheers(s);
  return s;
}

describe('ring-of-rules content', () => {
  it('has unique ids, a rule for every rank in both presets, known tokens and honest tags', () => {
    const ids = ALL_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    const tags = new Set<string>(TAGS.map((t) => t.id));
    const tokens = new Set<string>(TOKENS);
    for (const preset of ['classic', 'wild'] as const) {
      for (let rank = 1; rank <= 13; rank++) {
        expect(ALL_RULES.some((r) => r.preset === preset && r.rank === rank && r.level === 1), `${preset} ${rank}`).toBe(true);
      }
    }
    expect(WILD_RULES.length).toBeGreaterThanOrEqual(30);
    for (let rank = 1; rank <= 13; rank++) {
      expect(WILD_RULES.filter((r) => r.rank === rank).length, `wild rank ${rank}`).toBeGreaterThanOrEqual(2);
    }
    const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
    expect(new Set(CLASSIC_RULES.map((r) => norm(r.text))).size).toBe(CLASSIC_RULES.length);
    expect(new Set(WILD_RULES.map((r) => norm(r.text))).size).toBe(WILD_RULES.length);
    for (const r of ALL_RULES) {
      for (const t of r.tags ?? []) expect(tags.has(t)).toBe(true);
      for (const m of r.text.matchAll(/\{([^}]+)\}/g)) expect(tokens.has(m[1]!)).toBe(true);
      if (r.kind === 'loser' || r.kind === 'target' || r.kind === 'dare' || r.kind === 'self' || r.kind === 'cascade') expect(r.drink).toBeTruthy();
      if (r.kind === 'dare' && r.level >= 4) expect(r.tags?.length).toBeGreaterThan(0);
    }
    expect(RULE_BY_ID.get('c13')!.kind).toBe('pour');
  });
});

describe('ring-of-rules deck', () => {
  it('is deterministic per seed and plays 52 draws then ends', () => {
    const a = init(players(3), mkSettings(), 7, T0);
    const b = init(players(3), mkSettings(), 7, T0);
    const c = init(players(3), mkSettings(), 8, T0);
    expect(a.deck).toEqual(b.deck);
    expect(a.deck).not.toEqual(c.deck);
    expect(new Set(a.deck.map((x) => `${x.r}${x.s}`)).size).toBe(52);

    // No kings are drawn so the cup is never finished: remove them first.
    const deck = a.deck.filter((x) => x.r !== 13).slice(0, 40);
    let s: RorState = { ...a, actor: 0, deck, slots: deck.map((_, i) => i) };
    let draws = 0;
    const seen: number[] = [];
    while (s.phase !== 'over' && draws < 100) {
      expect(s.phase).toBe('draw');
      seen.push(s.actor);
      s = finishTurn(must(s, s.actor, { t: 'draw' }));
      draws++;
    }
    expect(draws).toBe(40);
    expect(s.phase).toBe('over');
    expect(s.endReason).toBe('deck');
    expect(seen.slice(0, 4)).toEqual([0, 1, 2, 0]);

    const full = init(players(2), mkSettings(), 3, T0);
    expect(full.deck.length).toBe(52);
    const quick = init(players(2), mkSettings({ deck: 26 }), 3, T0);
    expect(quick.deck.length).toBe(26);
    expect(quick.deck.filter((x) => x.r === 13).length).toBe(4);
  });

  it('a full 52-card game with all four kings ends on the 4th king, not the deck', () => {
    let s = init(players(4), mkSettings(), 11, T0);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 100) s = finishTurn(must(s, s.actor, { t: 'draw' }));
    expect(s.phase).toBe('over');
    expect(s.endReason).toBe('cup');
    expect(s.kings).toBe(4);
    expect(s.cup!.drank).toContain(s.cup!.drawer);
    expect(s.deck.length).toBeLessThan(52);
  });
});

describe('ring-of-rules rules', () => {
  const fresh = (n = 4, over: Partial<RorSettings> = {}, night: Partial<NightRules> = {}) => start(n, mkSettings(over, night), 5);

  it('4th king makes the drawer finish the cup and ends the game', () => {
    let s = fresh(3);
    for (let k = 1; k <= 3; k++) {
      s = drawRank(s, 13);
      expect(s.kings).toBe(k);
      expect(s.phase).toBe('rule');
      s = must(s, s.actor, { t: 'ack' });
    }
    const drawer = s.actor;
    s = drawRank(s, 13);
    expect(s.kings).toBe(4);
    expect(s.phase).toBe('drink');
    expect(s.pending!.drink).toEqual({ k: 'finish' });
    expect(s.pending!.finish).toBe(true);
    s = cheers(s);
    expect(s.phase).toBe('over');
    expect(s.endReason).toBe('cup');
    expect(s.cup).toEqual({ drawer, drank: [drawer] });
    expect(summary(publicView(s)).counts!.finishes![drawer]).toBe(1);
    expect(s.drinks[drawer]).toBe(drinkUnits({ k: 'finish' }));
    const out = summary(publicView(s)).outcome!;
    expect(out.winners).toEqual([]); // nobody wins for drinking most
    expect(out.text).toContain(`{seat:${drawer}}`);
  });

  it('Ace cascades from the drawer through everyone; 3 is me; 2 is you (not yourself)', () => {
    let s = fresh(4);
    s = must(s, 0, { t: 'draw' }); // seat 0 draws something real first
    s = finishTurn(s);
    expect(s.actor).toBe(1);
    s = drawRank(s, 1);
    expect(s.pending!.seats).toEqual([1, 2, 3, 0]);
    s = cheers(s, [2]);
    const before = s.drinks.slice();
    expect(before[2]).toBe(0); // swapped to water
    expect(before[1]).toBe(2);

    s = drawRank(s, 3);
    const me = s.actor;
    expect(s.pending!.seats).toEqual([me]);
    s = cheers(s);
    expect(s.drinks[me]! - before[me]!).toBe(3);

    s = drawRank(s, 2);
    expect(apply(s, s.actor, { t: 'pick', seat: s.actor }, T0)).toBeNull();
    const victim = (s.actor + 2) % 4;
    s = must(s, s.actor, { t: 'pick', seat: victim });
    expect(s.pending!.seats).toEqual([victim]);
    const d0 = s.drinks[victim]!;
    s = cheers(s);
    expect(s.drinks[victim]! - d0).toBe(2);
  });

  it('water swaps count 0 units and only for pending drinkers', () => {
    let s = drawRank(fresh(3), 3);
    const me = s.actor;
    expect(apply(s, me, { t: 'water', seat: 2, on: true }, T0)).toBeNull(); // not drinking
    expect(apply(s, 2, { t: 'water', seat: me, on: true }, T0)).toBeNull(); // only the drinker, the drawer or the host
    s = cheers(s, [me]);
    expect(s.drinks[me]).toBe(0);
    expect(summary(publicView(s)).counts!.waters![me]).toBe(1);
    expect(s.last).toMatchObject({ drank: [], water: [me] });
  });

  it('floor / sky / categories: loser is picked from live seats only, mates drink with them', () => {
    let s = fresh(4);
    s = drawRank(s, 8); // mate rule
    expect(s.phase).toBe('rule');
    expect(apply(s, s.actor, { t: 'pick', seat: s.actor }, T0)).toBeNull(); // not yourself
    s = must(s, s.actor, { t: 'pick', seat: 2 });
    expect(s.mates).toEqual([[0, 2]]);
    expect(s.actor).toBe(1);
    s = drawRank(s, 8);
    s = must(s, 1, { t: 'pick', seat: 3 });
    s = drawRank(s, 8); // seat 2 picks seat 0? they are already linked: rejected
    expect(apply(s, 2, { t: 'pick', seat: 0 }, T0)).toBeNull();
    s = must(s, 2, { t: 'pick', seat: 1 }); // links 2-1: chain 0-2-1-3
    expect(mateGroup(s.mates, 0).sort()).toEqual([0, 1, 2, 3]);

    s = drawRank(s, 6); // sky: loser 0 -> everyone in the chain
    expect(apply(s, s.actor, { t: 'pick', seat: 9 }, T0)).toBeNull();
    s = must(s, s.actor, { t: 'pick', seat: 0 });
    expect(new Set(s.pending!.seats)).toEqual(new Set([0, 1, 2, 3]));
    s = cheers(s);
    expect(s.drinks.every((d) => d === 2)).toBe(true);
  });

  it('mates chain A-B, B-C: A drinks -> B and C drink; cycles do not loop', () => {
    expect(mateGroup([[0, 1], [1, 2]], 0).sort()).toEqual([0, 1, 2]);
    expect(mateGroup([[0, 1], [1, 2]], 2).sort()).toEqual([0, 1, 2]);
    expect(mateGroup([[0, 1], [1, 2], [2, 0]], 1).sort()).toEqual([0, 1, 2]);
    expect(mateGroup([[0, 1]], 3)).toEqual([3]);
    let s = { ...fresh(4), mates: [[0, 1], [1, 2]] as [number, number][] };
    s = drawRank(s, 3); // seat 0 drinks 3
    expect(s.pending!.seats.slice().sort()).toEqual([0, 1, 2]);
    s = cheers(s);
    expect(s.drinks).toEqual([3, 3, 3, 0]);
    expect(summary(publicView(s)).drinks).toEqual([3, 3, 3, 0]);
  });

  it('thumb boss and quiz master transfer on the next 5 / 10 and hand out penalties', () => {
    let s = fresh(4);
    s = drawRank(s, 5);
    expect(s.thumb!.seat).toBe(0);
    s = must(s, 0, { t: 'ack' });
    expect(apply(s, 1, { t: 'penalty', why: 'thumb', seat: 1 }, T0)).not.toBeNull();
    expect(apply(s, 1, { t: 'penalty', why: 'thumb', seat: 0 }, T0)).toBeNull(); // the boss cannot lose
    expect(apply(s, 1, { t: 'penalty', why: 'quiz', seat: 2 }, T0)).toBeNull(); // no quiz master yet
    let p = must(s, 3, { t: 'penalty', why: 'thumb', seat: 2 });
    expect(p.pending!.seats).toEqual([2]);
    expect(p.pending!.after).toBe('same');
    expect(p.actor).toBe(1);
    p = must(p, 1, { t: 'cheers' });
    expect(p.phase).toBe('draw');
    expect(p.actor).toBe(1); // same drawer still has to draw
    expect(p.drinks[2]).toBe(2);

    s = drawRank(p, 5);
    expect(s.thumb!.seat).toBe(1);
    s = must(s, 1, { t: 'ack' });
    s = drawRank(s, 10);
    expect(s.quiz!.seat).toBe(2);
    s = must(s, 2, { t: 'ack' });
    s = drawRank(s, 10);
    expect(s.quiz!.seat).toBe(3);
    s = must(s, 3, { t: 'ack' });
    const q = must(s, 0, { t: 'penalty', why: 'quiz', seat: 1 });
    expect(q.pending!.seats).toEqual([1]);
    expect(apply(s, 0, { t: 'penalty', why: 'quiz', seat: 3 }, T0)).toBeNull();
  });

  it('Make a Rule cleans text, lists active rules and caps their number', () => {
    let s = fresh(3);
    s = drawRank(s, 11);
    expect(apply(s, s.actor, { t: 'rule', text: '   ' }, T0)).toBeNull();
    s = must(s, s.actor, { t: 'rule', text: 'no  pointing​ ' + 'x'.repeat(200) });
    expect(s.custom).toHaveLength(1);
    expect(s.custom[0]!.text.length).toBeLessThanOrEqual(80);
    expect(s.custom[0]!.text.startsWith('no pointing')).toBe(true);
    expect(s.custom[0]!.text).not.toContain('​');
    expect(publicView(s).custom).toHaveLength(1);
    expect(parseAction({ t: 'rule', text: 'a\u0000b\n  c' })).toEqual({ t: 'rule', text: 'ab c' });
    expect(parseAction({ t: 'rule', text: '   ' })).toBeNull();
    expect(parseAction({ t: 'rule', text: 'y'.repeat(500) })).toEqual({ t: 'rule', text: 'y'.repeat(80) });
    for (let i = 0; i < 15; i++) {
      s = drawRank(s, 11);
      s = must(s, s.actor, { t: 'rule', text: `rule ${i}` });
    }
    expect(s.custom.length).toBe(12);
    expect(s.custom[s.custom.length - 1]!.text).toBe('rule 14');
  });

  it('dare rules: done costs nothing, refuse drinks the penalty', () => {
    let s = fresh(3, { preset: 'wild' }, { level: 4 });
    let tries = 0;
    while (tries++ < 50) {
      s = rig(finishTurn(s), 12);
      s = must(s, s.actor, { t: 'draw' });
      if (RULE_BY_ID.get(s.rule!.id)!.kind === 'dare') break;
    }
    expect(RULE_BY_ID.get(s.rule!.id)!.kind).toBe('dare');
    const actor = s.actor;
    const done = must(s, actor, { t: 'done' });
    expect(done.drinks[actor]).toBe(0);
    const refused = cheers(must(s, actor, { t: 'refuse' }));
    expect(refused.drinks[actor]).toBeGreaterThan(0);
  });

  it('presets, levels and nope tags fall back to the Classic rule', () => {
    const rng = makeRng(1);
    const night = (o: Partial<NightRules>): NightRules => ({ level: 4, pace: 'normal', shots: true, nope: [], water: true, ...o });
    const seen = (preset: 'classic' | 'wild', rank: number, n: NightRules) => {
      const ids = new Set<string>();
      for (let i = 0; i < 80; i++) ids.add(chooseRule(preset, rank, n, 4, rng).id);
      return ids;
    };
    expect(seen('wild', 6, night({ level: 3 }))).toEqual(new Set(['w6', 'w6-stand']));
    expect(seen('wild', 6, night({}))).toContain('w6-strip');
    expect(seen('wild', 6, night({ nope: ['stripping'] }))).toEqual(new Set(['w6', 'w6-stand']));
    expect(seen('classic', 12, night({}))).toContain('c12-kiss');
    expect(seen('classic', 12, night({ nope: ['kissing'] }))).toEqual(new Set(['c12']));
    expect(seen('classic', 12, night({ level: 3 }))).toEqual(new Set(['c12']));
    expect(seen('classic', 11, night({ nope: ['sexual'] }))).toEqual(new Set(['c11']));
    expect(seen('wild', 3, night({}))).toEqual(new Set(['w3', 'w3-spill']));
    // 3 in Wild is a shot (or sips when shots are off)
    expect(RULE_BY_ID.get('w3')!.drink).toEqual({ k: 'shot' });
    const s = drawRank(start(3, mkSettings({ preset: 'wild' }, { shots: false }), 2), 3);
    expect(s.rule!.drink!.k).toBe('sip');

    // never violates level / nope over many seeds
    const allTags = TAGS.map((t) => t.id);
    for (let seed = 1; seed <= 150; seed++) {
      const r = makeRng(seed * 31);
      const maxLevel = (1 + r.int(4)) as Level;
      const nope: Tag[] = allTags.filter(() => r.int(3) === 0);
      const n = night({ level: maxLevel, nope });
      let s2 = init(players(2 + r.int(6)), mkSettings({ preset: r.int(2) ? 'wild' : 'classic' }, n), seed, T0);
      for (let i = 0; i < 12 && s2.phase !== 'over'; i++) {
        s2 = must(s2, s2.actor, { t: 'draw' });
        const def = RULE_BY_ID.get(s2.rule!.id)!;
        expect(def.level).toBeLessThanOrEqual(maxLevel);
        for (const t of def.tags ?? []) expect(nope.includes(t)).toBe(false);
        s2 = finishTurn(s2);
      }
    }
  });
});

describe('ring-of-rules legality', () => {
  const fresh = (n = 4) => start(n, mkSettings(), 5);

  it('rejects drawing out of turn, in the wrong phase and unknown / dead seats', () => {
    const s = fresh(3);
    expect(apply(s, 1, { t: 'draw' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'cheers' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'ack' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'pick', seat: 1 }, T0)).toBeNull();
    expect(apply(s, 7, { t: 'draw' }, T0)).toBeNull();
    const d = drawRank(s, 4); // floor
    expect(apply(d, 0, { t: 'draw' }, T0)).toBeNull(); // must resolve first
    expect(apply(d, 0, { t: 'ack' }, T0)).toBeNull(); // wrong rule kind
    expect(apply(d, 0, { t: 'done' }, T0)).toBeNull();
    expect(apply(d, 0, { t: 'rule', text: 'hi' }, T0)).toBeNull();
    expect(apply(d, 2, { t: 'pick', seat: 1 }, T0)).toBeNull(); // not drawer, not host
    expect(apply(d, 0, { t: 'pick', seat: 1 }, T0)).not.toBeNull();
    expect(apply(d, 0, { t: 'skip' }, T0)).not.toBeNull();
    const t2 = drawRank({ ...fresh(3), actor: 1 }, 2);
    expect(apply(t2, 1, { t: 'skip' }, T0)).toBeNull(); // "you" cannot be skipped
    expect(apply(t2, 0, { t: 'pick', seat: 2 }, T0)).not.toBeNull(); // host may stand in
  });

  it('parseAction and parseView reject junk, and views round-trip', () => {
    for (const bad of [null, 1, {}, { t: 'x' }, { t: 'pick' }, { t: 'pick', seat: 16 }, { t: 'pick', seat: 'a' }, { t: 'water', seat: 1 }, { t: 'draw', at: 52 }, { t: 'penalty', why: 'nope', seat: 1 }, { t: 'penalty', why: 'thumb' }]) {
      expect(parseAction(bad)).toBeNull();
    }
    expect(parseAction({ t: 'draw' })).toEqual({ t: 'draw' });
    expect(parseAction({ t: 'draw', at: 7 })).toEqual({ t: 'draw', at: 7 });
    expect(parseAction({ t: 'water', seat: 2, on: true })).toEqual({ t: 'water', seat: 2, on: true });

    let s = drawRank({ ...fresh(4), mates: [[0, 1]] }, 3);
    const good = JSON.parse(JSON.stringify({ pub: publicView(s), priv: privateView() }));
    expect(parseView(good)).toEqual(good);
    s = cheers(s);
    s = drawRank(s, 11);
    s = must(s, s.actor, { t: 'rule', text: 'hi' });
    const good2 = JSON.parse(JSON.stringify({ pub: publicView(s), priv: null }));
    expect(parseView(good2)).toEqual(good2);
    const bad = (fn: (v: any) => void) => {
      const c = structuredClone(good);
      fn(c);
      expect(parseView(c)).toBeNull();
    };
    bad((v) => (v.priv = { x: 1 }));
    bad((v) => (v.pub.n = 1));
    bad((v) => (v.pub.phase = 'zzz'));
    bad((v) => (v.pub.rule.id = 'nope'));
    bad((v) => (v.pub.card.r = 14));
    bad((v) => (v.pub.pending.seats = [9]));
    bad((v) => (v.pub.drinks = [0]));
    bad((v) => (v.pub.ring = [0, 1]));
    bad((v) => (v.pub.ring[0] = v.pub.ring[1]));
    bad((v) => (v.pub.stats.shots = [1]));
    bad((v) => (v.pub.pending.water = [9]));
    bad((v) => (v.pub.last = { card: { r: 1, s: 'S' } }));
    bad((v) => (v.pub.cup = { drawer: 9, drank: [] }));
    bad((v) => (v.pub.kings = 5));
    bad((v) => (v.pub.mates = [[1, 1]]));
    bad((v) => (v.pub.custom = [{ text: '', by: 0 }]));
    expect(parseView(null)).toBeNull();
  });

  it('leave() skips the seat, removes their mate links and roles, ends when < 2 remain', () => {
    let s = { ...fresh(4), mates: [[0, 1], [1, 2], [2, 3]] as [number, number][] };
    s = { ...s, thumb: { seat: 1, drink: { k: 'sip', n: 2 } }, quiz: { seat: 2, drink: { k: 'sip', n: 2 } } };
    const l = leave(s, 1, T0)!;
    expect(l.gone[1]).toBe(true);
    expect(l.mates).toEqual([[2, 3]]);
    expect(l.thumb).toBeNull();
    expect(l.quiz!.seat).toBe(2);
    expect(mateGroup(l.mates, 0)).toEqual([0]);

    // drawer leaves: the next live seat draws
    const l0 = leave(s, 0, T0)!;
    expect(l0.actor).toBe(1);
    const l01 = leave(l0, 1, T0)!;
    expect(l01.actor).toBe(2);
    expect(apply(l01, 1, { t: 'draw' }, T0)).toBeNull();
    const ended = leave(leave(l01, 2, T0)!, 3, T0);
    expect(ended).not.toBeNull();
    expect(ended!.phase).toBe('over');

    // leaving mid-drink removes them from the pending list; drawer leaving mid-rule moves on
    let d = drawRank(fresh(3), 1); // cascade
    const gone = leave(d, 1, T0)!;
    expect(gone.pending!.seats).toEqual([0, 2]);
    d = drawRank(fresh(3), 4);
    const moved = leave(d, 0, T0)!;
    expect(moved.phase).toBe('draw');
    expect(moved.actor).toBe(1);
    // a loser can no longer be a seat that left
    d = drawRank(leave(fresh(4), 3, T0)!, 6);
    expect(apply(d, d.actor, { t: 'pick', seat: 3 }, T0)).toBeNull();
  });

  it('flags and size budget at 16 players', () => {
    expect(game.id).toBe('ring-of-rules');
    expect(game.order).toBe(40);
    expect(game.minPlayers).toBe(2);
    expect(game.maxPlayers).toBe(16);
    expect(game.passAndPlay).toBe(true);
    expect(game.hiddenInfo).toBe(false);
    let s = init(players(16), mkSettings({ preset: 'wild' }, { level: 4 }), 9, T0);
    let worst = 0;
    for (let i = 0; i < 60 && s.phase !== 'over'; i++) {
      s = must(s, s.actor, { t: 'draw' });
      worst = Math.max(worst, jsonSize(publicView(s)));
      s = finishTurn(s);
    }
    s = { ...s, custom: Array.from({ length: 12 }, (_, i) => ({ text: 'x'.repeat(80), by: i })), mates: Array.from({ length: 15 }, (_, i) => [i, i + 1] as [number, number]) };
    worst = Math.max(worst, jsonSize(publicView(s)));
    expect(worst).toBeLessThanOrEqual(24 * 1024);
    expect(jsonSize({ t: 'rule', text: 'x'.repeat(80) })).toBeLessThanOrEqual(4096);
  });
});

describe('ring-of-rules polish fixes', () => {
  const wild = (n: number, seed = 5) => start(n, mkSettings({ preset: 'wild' }, { level: 4 }), seed);
  /** Draw until this exact rule comes up (a rank has several in Wild). */
  function drawRule(s: RorState, id: string): RorState {
    for (let seed = 1; seed < 500; seed++) {
      const next = drawRank({ ...s, rng: seed }, RULE_BY_ID.get(id)!.rank);
      if (next.rule!.id === id) return next;
    }
    throw new Error(`never drew ${id}`);
  }

  it('picks the starter with the seeded rng', () => {
    const starters = Array.from({ length: 60 }, (_, seed) => init(players(4), mkSettings(), seed, T0).actor);
    expect(new Set(starters)).toEqual(new Set([0, 1, 2, 3]));
    expect(init(players(4), mkSettings(), 9, T0).actor).toBe(init(players(4), mkSettings(), 9, T0).actor);
  });

  it('Reverse Cascade really goes the other way, past players who left', () => {
    expect(drawRule({ ...wild(5), actor: 2 }, 'w1-rev').pending!.seats).toEqual([2, 1, 0, 4, 3]);
    expect(drawRule({ ...wild(5), actor: 2 }, 'w1').pending!.seats).toEqual([2, 3, 4, 0, 1]);
    expect(drawRule({ ...leave(wild(5), 1, T0)!, actor: 2 }, 'w1-rev').pending!.seats).toEqual([2, 0, 4, 3]);
  });

  it('seat-swap mates split up on the next 8, other mates stay', () => {
    let s = must(drawRule(wild(4), 'w8'), 0, { t: 'pick', seat: 3 });
    s = must(drawRule(s, 'w8-swap'), 1, { t: 'pick', seat: 2 });
    expect(s.mates).toEqual([[0, 3], [1, 2]]);
    expect(s.swap).toEqual([1, 2]);
    s = drawRule(s, 'w8');
    expect(s.mates).toEqual([[0, 3]]);
    expect(s.swap).toBeNull();
    expect(s.split).toEqual([1, 2]);
    expect(parseView(JSON.parse(JSON.stringify({ pub: publicView(s), priv: null })))).not.toBeNull();
    s = must(s, 2, { t: 'pick', seat: 1 }); // free to pair up again, for good this time
    expect(s.split).toBeNull();
    expect(drawRule(s, 'w8').mates).toEqual([[0, 3], [2, 1]]);
  });

  it('says plainly who loses On Your Feet', () => {
    expect(RULE_BY_ID.get('w6-stand')!.text).not.toMatch(/last person standing/i);
  });

  it('pulls the touched card out of the ring and never shows the order of the deck', () => {
    const s = start(3, mkSettings(), 5);
    const card = s.deck[17]!;
    const next = must(s, 0, { t: 'draw', at: 17 });
    expect(next.card).toEqual(card);
    expect(next.from).toBe(17);
    const pub = publicView(next);
    expect(pub.ring).toHaveLength(51);
    expect(pub.ring).not.toContain(17);
    expect(apply({ ...next, phase: 'draw' }, 0, { t: 'draw', at: 17 }, T0)).toBeNull(); // already gone
    expect(pub).not.toHaveProperty('deck');
    expect(pub).not.toHaveProperty('slots');
    expect(pub).not.toHaveProperty('rng');
    // The same view comes out whatever the hidden order is.
    expect(publicView({ ...next, deck: next.deck.slice().reverse() })).toEqual(pub);
  });

  it('takes back a wrong tap before anybody drinks', () => {
    const asked = drawRank(start(3, mkSettings(), 5), 4);
    const picked = must(asked, 0, { t: 'pick', seat: 2 });
    expect(picked.stats.lost).toEqual([0, 0, 1]);
    const back = must(picked, 0, { t: 'back' });
    expect(back.phase).toBe('rule');
    expect(back.stats.lost).toEqual([0, 0, 0]);
    expect(apply(drawRank(start(3, mkSettings(), 5), 3), 0, { t: 'back' }, T0)).toBeNull(); // nothing was picked
    const boss: RorState = { ...start(3, mkSettings(), 5), thumb: { seat: 1, drink: { k: 'sip', n: 2 } } };
    const pen = must(boss, 1, { t: 'penalty', why: 'thumb', seat: 2 });
    expect(must(pen, 0, { t: 'back' })).toEqual(boss);
  });

  it('the only drinker may confirm for themself, bystanders may not', () => {
    const s = must(drawRank({ ...start(4, mkSettings(), 5), actor: 1 }, 2), 1, { t: 'pick', seat: 3 });
    expect(apply(s, 2, { t: 'cheers' }, T0)).toBeNull();
    expect(must(s, 3, { t: 'cheers' }).drinks).toEqual([0, 0, 0, 2]);
  });

  it('skip() moves on from the drawer in every phase and nobody drinks for it', () => {
    const base: RorState = { ...start(4, mkSettings(), 5), actor: 1 };
    const phases = [base, drawRank(base, 1), drawRank(base, 13), ...[2, 4, 5, 8, 9, 10, 11].map((r) => drawRank(base, r)), must(drawRank(base, 2), 1, { t: 'pick', seat: 2 })];
    for (const s of phases) {
      expect(summary(publicView(s)).toAct).toEqual([1]);
      expect(skip(s, 2, T0)).toBeNull();
      const next = skip(s, 1, T0)!;
      expect([next.phase, next.actor]).toEqual(['draw', 2]);
      expect(next.drinks).toEqual([0, 0, 0, 0]);
    }
    const last = skip(drawRank({ ...base, kings: 3 }, 13), 1, T0)!;
    expect(last.phase).toBe('over');
    expect(last.cup).toEqual({ drawer: 1, drank: [] });
    expect(summary(publicView(last)).outcome!.text).toContain('nobody drank');
  });

  it('when the drawer leaves, the others keep their drink and the host confirms it', () => {
    const base: RorState = { ...start(4, mkSettings(), 5), actor: 1 };
    let s = leave(must(drawRank(base, 2), 1, { t: 'pick', seat: 3 }), 1, T0)!;
    expect(s.pending!.seats).toEqual([3]);
    expect(summary(publicView(s)).toAct).toEqual([0]);
    s = must(s, 0, { t: 'cheers' });
    expect(s.drinks).toEqual([0, 0, 0, 2]);
    expect([s.phase, s.actor]).toEqual(['draw', 2]);
    // The drawer drank alone: straight on to the next player.
    expect(leave(drawRank(base, 3), 1, T0)).toMatchObject({ phase: 'draw', actor: 2 });
    // A penalty is open when the person about to draw leaves: afterwards the next player draws.
    const pen = must({ ...base, thumb: { seat: 0, drink: { k: 'sip', n: 2 } } }, 0, { t: 'penalty', why: 'thumb', seat: 3 });
    expect(must(leave(pen, 1, T0)!, 0, { t: 'cheers' })).toMatchObject({ phase: 'draw', actor: 2 });
  });

  it('the fourth king leaves: a mate still drinks the Cup, or nobody does', () => {
    const base: RorState = { ...start(4, mkSettings(), 5), actor: 1, kings: 3 };
    expect(leave(drawRank(base, 13), 1, T0)).toMatchObject({ phase: 'over', endReason: 'cup', cup: { drawer: 1, drank: [] } });
    const s = leave(drawRank({ ...base, mates: [[1, 2]] }, 13), 1, T0)!;
    expect(s.phase).toBe('drink');
    const over = must(s, 0, { t: 'cheers' });
    expect(over.cup).toEqual({ drawer: 1, drank: [2] });
    expect(over.drinks).toEqual([0, 0, 6, 0]);
    expect(summary(publicView(over)).outcome!.text).toBe('{seat:1} drew the fourth king, but {seat:2} drank the Cup.');
  });

  it('never offers or accepts a player who left, and ends their seat swap', () => {
    let s = must(drawRule(wild(4), 'w8-swap'), 0, { t: 'pick', seat: 2 });
    s = leave(s, 2, T0)!;
    expect(s.mates).toEqual([]);
    expect(s.swap).toBeNull();
    for (const id of ['w2', 'w4', 'w8']) expect(apply(drawRule(s, id), 1, { t: 'pick', seat: 2 }, T0)).toBeNull();
    const boss: RorState = { ...s, quiz: { seat: 0, drink: { k: 'sip', n: 2 } } };
    expect(apply(boss, 0, { t: 'penalty', why: 'quiz', seat: 2 }, T0)).toBeNull();
  });

  it('counts shots for the tally', () => {
    const s = cheers(drawRule(wild(2), 'w3'));
    expect(summary(publicView(s)).counts).toEqual({ shots: [1, 0], finishes: [0, 0], waters: [0, 0] });
  });
});

describe('ring-of-rules full matches (MatchRunner)', () => {
  for (const n of [2, 6, 16]) {
    for (const preset of ['classic', 'wild'] as const) {
      it(`plays a full ${preset} match with ${n} players`, () => {
        const r = new MatchRunner(game, players(n), mkSettings({ preset }, { level: 4 }), { manual: true, now: () => T0, seed: n * 13 });
        let guard = 0;
        while (!r.over && guard++ < 400) {
          const s = r.state as RorState;
          const pub = publicView(s);
          expect(parseView(JSON.parse(JSON.stringify(r.view(0))))).not.toBeNull();
          if (pub.phase === 'draw') {
            if (pub.thumb && guard % 3 === 0) expect(r.submit(0, { t: 'penalty', why: 'thumb', seat: (pub.thumb.seat + 1) % n })).toBe(true);
            else expect(r.submit(pub.actor, { t: 'draw', at: pub.ring[guard % pub.ring.length]! })).toBe(true);
          } else if (pub.phase === 'drink') {
            const w = pub.pending!.seats[0]!;
            if (guard % 5 === 0) expect(r.submit(w, { t: 'water', seat: w, on: true })).toBe(true);
            expect(r.submit(pub.actor, { t: 'cheers' })).toBe(true);
          } else {
            const kind = RULE_BY_ID.get(pub.rule!.id)!.kind;
            const a: RorAction =
              kind === 'target'
                ? { t: 'pick', seat: (pub.actor + 1) % n }
                : kind === 'loser'
                  ? { t: 'pick', seat: guard % n }
                  : kind === 'mate'
                    ? { t: 'pick', seat: (pub.actor + 1) % n }
                    : kind === 'rule'
                      ? { t: 'rule', text: `rule ${guard}` }
                      : kind === 'dare'
                        ? guard % 2 ? { t: 'done' } : { t: 'refuse' }
                        : { t: 'ack' };
            if (!r.submit(pub.actor, a) && kind === 'mate') expect(r.submit(pub.actor, { t: 'skip' })).toBe(true);
          }
        }
        expect(r.over).toBe(true);
        const sum = r.summary();
        expect(sum.drinks?.length).toBe(n);
        expect(sum.drinks!.some((d) => d > 0)).toBe(true);
        expect((r.state as RorState).endReason).toBe('cup');
        r.stop();
      });
    }
  }
});
