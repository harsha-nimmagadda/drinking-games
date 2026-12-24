import { describe, expect, it } from 'vitest';
import { drinkUnits, scaleDrink, TAGS, TOKENS, type Level, type NightRules, type Pace, type Tag } from '../src/drink';
import game from '../src/games/drink-or-dare';
import {
  apply,
  honours,
  init,
  leave,
  parseAction,
  parseView,
  privateView,
  publicView,
  scheduledLevel,
  summary,
  type DoDAction,
  type DoDSettings,
  type DoDState,
} from '../src/games/drink-or-dare/engine';
import { ALL_PROMPTS, DARES, GROUPS, PROMPT_BY_ID, TRUTHS } from '../src/games/drink-or-dare/prompts';
import { makeRng } from '../src/games/rng';
import type { PlayerInfo } from '../src/games/types';
import { jsonSize } from '../src/games/util';
import { MatchRunner } from '../src/shell/runner';

const players = (n: number): PlayerInfo[] => Array.from({ length: n }, (_, i) => ({ seat: i, name: `P${i}`, kind: 'human' }));
const T0 = 1_000_000;

const mkSettings = (over: Partial<DoDSettings> = {}, nightOver: Partial<NightRules> = {}): DoDSettings => ({
  rounds: 5,
  ramp: true,
  cheersEvery: 12,
  ...over,
  night: {
    level: 4,
    pace: 'normal',
    shots: true,
    nope: [],
    water: true,
    ...nightOver,
  },
});

function must(s: DoDState, seat: number, a: DoDAction, now = T0): DoDState {
  const next = apply(s, seat, a, now);
  expect(next, `${JSON.stringify(a)} by ${seat} in ${s.phase}`).not.toBeNull();
  return next!;
}

describe('drink-or-dare content sanity', () => {
  it('has unique ids, >= 60 truths & dares and >= 20 group cards per level, only known tokens', () => {
    const ids = ALL_PROMPTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const lvl of [1, 2, 3, 4] as Level[]) {
      expect(TRUTHS.filter((p) => p.level === lvl).length).toBeGreaterThanOrEqual(60);
      expect(DARES.filter((p) => p.level === lvl).length).toBeGreaterThanOrEqual(60);
      expect(GROUPS.filter((p) => p.level === lvl).length).toBeGreaterThanOrEqual(20);
    }

    const validTags = new Set<string>(TAGS.map((t) => t.id));
    const knownTokens = new Set<string>(TOKENS);
    for (const p of ALL_PROMPTS) {
      expect(p.text.trim().length).toBeGreaterThan(5);
      for (const tag of p.tags ?? []) expect(validTags.has(tag)).toBe(true);
      for (const m of p.text.matchAll(/\{([^}]+)\}/g)) {
        expect(knownTokens.has(m[1]!), `unknown token ${m[1]} in ${p.id}`).toBe(true);
      }
      if (p.kind === 'group') {
        expect(p.text).toContain('{drink}');
      }
    }
  });
});

describe('drink-or-dare engine rules', () => {
  it('recycles a deck that runs out instead of ending the match, oldest cards first', () => {
    let s = init(players(2), mkSettings({ rounds: 'endless', ramp: false, cheersEvery: 0 }, { level: 1, water: false }), 3, T0);
    const deck = TRUTHS.filter((p) => p.level === 1 && (p.min ?? 1) <= 2).length;
    const order: string[] = [];
    for (let i = 0; i < deck * 2 + 5; i++) {
      s = must(s, s.actor, { t: 'choose', kind: 'truth' });
      expect(s.card!.kind).toBe('truth');
      expect(s.card!.level).toBe(1);
      order.push(s.card!.id);
      s = must(s, s.actor, { t: 'done' });
    }
    expect(s.phase).toBe('pick');
    expect(new Set(order.slice(0, deck)).size).toBe(deck);
    for (let i = deck; i < order.length; i++) {
      expect(order.slice(i - Math.floor(deck / 2) + 1, i)).not.toContain(order[i]); // no quick repeats
    }
    expect(s.usedIds.length).toBeLessThanOrEqual(deck);
  });

  it('keeps the latest cards for the wall, the boldest per player, and counts shots and waters', () => {
    let s = init(players(2), mkSettings({ rounds: 10, ramp: false, cheersEvery: 0 }, { water: false }), 11, T0);
    const a = s.actor;
    const b = 1 - a;
    const withCard = (st: DoDState, drink: NonNullable<DoDState['card']>['drink']): DoDState => ({ ...st, card: { ...st.card!, drink } });
    s = must(s, a, { t: 'choose', kind: 'dare' });
    const dare = s.card!.id;
    s = must(s, a, { t: 'done' });
    s = must(withCard(must(s, b, { t: 'choose', kind: 'dare' }), { k: 'shot' }), b, { t: 'refuse' });
    s = must(s, a, { t: 'choose', kind: 'truth' });
    s = must(s, a, { t: 'done' });
    s = must(withCard(must(s, b, { t: 'choose', kind: 'truth' }), { k: 'finish' }), b, { t: 'refuse', water: true });
    expect(s.wall.map((w) => w.how)).toEqual(['done', 'refused', 'done', 'water']);
    expect(s.best[a]!.id).toBe(dare); // a dare beats a later truth
    expect(s.best[b]).toBeNull();
    const sum = summary(publicView(s));
    expect(sum.counts!.shots![b]).toBe(1);
    expect(sum.counts!.finishes![b]).toBe(0);
    expect(sum.counts!.waters![b]).toBe(1);
    expect(sum.drinks![b]).toBe(4);
    expect(honours(publicView(s))).toEqual({ headliners: [a], shredders: [b], clean: [a] });
    s = must(s, a, { t: 'end' });
    const out = summary(publicView(s)).outcome!;
    expect(out.winners).toEqual([]);
    expect(out.text).toContain(`{seat:${a}}`);
  });

  it('turn order goes around the table in seat order from a random first player, never repeating cards', () => {
    let s = init(players(4), mkSettings({ rounds: 3, cheersEvery: 0 }, { water: false }), 42, T0);
    const seenActors: number[] = [];
    const first = s.actor;
    for (let turn = 0; turn < 12; turn++) {
      seenActors.push(s.actor);
      s = must(s, s.actor, { t: 'choose', kind: turn % 2 === 0 ? 'truth' : 'dare' });
      s = must(s, s.actor, { t: 'done' });
    }
    expect(s.phase).toBe('over');
    expect(seenActors).toEqual([
      first,
      (first + 1) % 4,
      (first + 2) % 4,
      (first + 3) % 4,
      first,
      (first + 1) % 4,
      (first + 2) % 4,
      (first + 3) % 4,
      first,
      (first + 1) % 4,
      (first + 2) % 4,
      (first + 3) % 4,
    ]);
    expect(new Set(s.usedIds).size).toBe(12);
  });

  it('ramp schedule climbs evenly from 1 to maxLevel, and nudges clamp within [1, maxLevel]', () => {
    expect(scheduledLevel(1, 5, 4, true)).toBe(1);
    expect(scheduledLevel(3, 5, 4, true)).toBe(3);
    expect(scheduledLevel(5, 5, 4, true)).toBe(4);
    expect(scheduledLevel(1, 5, 3, false)).toBe(3);

    let s = init(players(3), mkSettings({ rounds: 5, ramp: true }, { level: 3 }), 7, T0);
    expect(s.level).toBe(1);
    expect(apply(s, 0, { t: 'level', delta: -1 }, T0)).toBeNull(); // clamped at 1
    s = must(s, 0, { t: 'level', delta: 1 });
    expect(s.level).toBe(2);
    s = must(s, 0, { t: 'level', delta: 1 });
    expect(s.level).toBe(3);
    expect(apply(s, 0, { t: 'level', delta: 1 }, T0)).toBeNull(); // clamped at night.level (3)
  });

  it('refuse scales penalty by pace & shots setting, and water swap adds 0 units', () => {
    // Heavy pace, shots off: a Wasted dare with shot -> 8 sips (8 units)
    const heavyNoShots = init(players(3), mkSettings({ ramp: false, cheersEvery: 0 }, { level: 3, pace: 'heavy', shots: false }), 10, T0);
    let s = must(heavyNoShots, heavyNoShots.actor, { t: 'choose', kind: 'dare' });
    const card = s.card!;
    const raw = PROMPT_BY_ID.get(card.id)!;
    const expectedDrink = scaleDrink(raw.drink ?? { k: 'sip', n: 3 }, heavyNoShots.settings.night);
    expect(card.drink).toEqual(expectedDrink);

    const actor = s.actor;
    const afterRefuse = must(s, actor, { t: 'refuse' });
    expect(afterRefuse.drinks[actor]).toBe(drinkUnits(expectedDrink));
    expect(summary(publicView(afterRefuse)).drinks).toEqual(afterRefuse.drinks);

    // Water swap counts 0 units
    const s2 = must(heavyNoShots, heavyNoShots.actor, { t: 'choose', kind: 'truth' });
    const afterWater = must(s2, s2.actor, { t: 'refuse', water: true });
    expect(afterWater.drinks[s2.actor]).toBe(0);
  });

  it('triggers Round of Cheers and Water Break, with water swaps counting 0', () => {
    let s = init(players(3), mkSettings({ rounds: 10, cheersEvery: 8 }, { pace: 'heavy', water: true }), 5, T0);
    for (let i = 0; i < 8; i++) {
      s = must(s, s.actor, { t: 'choose', kind: 'truth' });
      s = must(s, s.actor, { t: 'done' });
    }
    expect(s.phase).toBe('event');
    expect(s.event).toBe('cheers');
    s = must(s, s.actor, { t: 'cheers', water: [1] });
    expect(s.phase).toBe('pick');
    // 1 sip * heavy pace (2) = 2 units for seats 0 and 2; seat 1 swapped to water = 0
    expect(s.drinks).toEqual([2, 0, 2]);

    // Advance to turn 20 -> Water Break
    for (let i = 8; i < 20; i++) {
      if (s.phase === 'event') s = must(s, s.actor, { t: 'cheers', water: [0, 1, 2] });
      s = must(s, s.actor, { t: 'choose', kind: 'truth' });
      s = must(s, s.actor, { t: 'done' });
    }
    expect(s.phase).toBe('event');
    expect(s.event).toBe('water');
    s = must(s, s.actor, { t: 'cheers' });
    expect(s.drinks).toEqual([2, 0, 2]);
  });

  it('respects level, nope tags, and min players over 200 seeds with random rules', () => {
    const allTags = TAGS.map((t) => t.id);
    const paces: Pace[] = ['light', 'normal', 'heavy'];
    for (let seed = 1; seed <= 200; seed++) {
      const rng = makeRng(seed * 97);
      const n = 2 + rng.int(15); // 2..16
      const maxLevel = (1 + rng.int(4)) as Level;
      const nope: Tag[] = allTags.filter(() => rng.int(4) === 0);
      const rules: NightRules = {
        level: maxLevel,
        pace: paces[rng.int(3)]!,
        shots: rng.int(2) === 0,
        nope,
        water: rng.int(2) === 0,
      };
      let s = init(players(n), { rounds: 3, ramp: rng.int(2) === 0, cheersEvery: 12, night: rules }, seed, T0);
      const nopeSet = new Set(nope);

      for (let step = 0; step < 6 && s.phase !== 'over'; step++) {
        if (s.phase === 'event') {
          s = must(s, s.actor, { t: 'cheers' });
          continue;
        }
        const kind = (['truth', 'dare', 'random'] as const)[rng.int(3)]!;
        s = must(s, s.actor, { t: 'choose', kind });
        if (s.phase === 'over') break;
        const prompt = PROMPT_BY_ID.get(s.card!.id)!;
        expect(prompt.level).toBeLessThanOrEqual(maxLevel);
        expect(prompt.min ?? 1).toBeLessThanOrEqual(n);
        for (const tag of prompt.tags ?? []) {
          expect(nopeSet.has(tag)).toBe(false);
        }
        if (s.card!.target !== null) {
          expect(s.card!.target).not.toBe(s.actor);
          expect(s.card!.target).toBeGreaterThanOrEqual(0);
          expect(s.card!.target).toBeLessThan(n);
        }
        if (s.card!.kind === 'group') {
          s = must(s, s.actor, { t: 'group', drank: [0] });
        } else {
          s = must(s, s.actor, rng.int(2) === 0 ? { t: 'done' } : { t: 'refuse' });
        }
      }
    }
  });

  it('rejects illegal actions (wrong seat, wrong phase) and malformed parseAction/parseView', () => {
    const s = init(players(3), mkSettings(), 1, T0);
    const other = (s.actor + 1) % 3;
    expect(apply(s, other, { t: 'choose', kind: 'truth' }, T0)).toBeNull(); // wrong seat
    expect(apply(s, s.actor, { t: 'done' }, T0)).toBeNull(); // wrong phase
    expect(apply(s, s.actor, { t: 'refuse' }, T0)).toBeNull(); // wrong phase
    expect(apply(s, s.actor, { t: 'cheers' }, T0)).toBeNull(); // wrong phase

    const sCard = must(s, s.actor, { t: 'choose', kind: 'truth' });
    expect(apply(sCard, other, { t: 'done' }, T0)).toBeNull(); // wrong seat
    expect(apply(sCard, s.actor, { t: 'choose', kind: 'dare' }, T0)).toBeNull(); // wrong phase

    for (const badAct of [null, 42, {}, { t: 'nope' }, { t: 'choose', kind: 'group' }, { t: 'refuse', water: 'yes' }, { t: 'group', drank: ['x'] }, { t: 'level', delta: 2 }]) {
      expect(parseAction(badAct)).toBeNull();
    }

    const goodView = JSON.parse(JSON.stringify({ pub: publicView(sCard), priv: privateView() }));
    expect(parseView(goodView)).toEqual(goodView);
    const bad = (fn: (v: any) => void) => {
      const clone = structuredClone(goodView);
      fn(clone);
      expect(parseView(clone)).toBeNull();
    };
    bad((v) => (v.priv = { secret: 1 }));
    bad((v) => (v.pub.n = 1));
    bad((v) => (v.pub.phase = 'bogus'));
    bad((v) => (v.pub.best = []));
    bad((v) => (v.pub.wall = [{ id: 'nope', kind: 'dare', seat: 0, target: null, how: 'done' }]));
    bad((v) => (v.pub.card.id = 'does-not-exist'));
    bad((v) => (v.pub.drinks = [0]));
    expect(parseView(null)).toBeNull();
  });

  it('leave() skips vanished players and ends cleanly if fewer than 2 remain', () => {
    let s = init(players(3), mkSettings({ rounds: 3, cheersEvery: 0 }), 3, T0);
    const actor = s.actor;
    const next = (actor + 1) % 3;
    s = leave(s, actor, T0)!;
    expect(s.gone[actor]).toBe(true);
    expect(s.actor).toBe(next);
    expect(s.phase).toBe('pick');

    // If actor's target leaves during a card, target is reassigned cleanly
    s = must(s, s.actor, { t: 'choose', kind: 'truth' });
    const other = [0, 1, 2].find((i) => !s.gone[i] && i !== s.actor)!;
    // Only 2 live players: if one leaves, match ends
    const ended = leave(s, other, T0)!;
    expect(ended.phase).toBe('over');
    expect(ended.endReason).toBe('left');
  });

  it('flags & size budget at 16 players stay well under 24 KB', () => {
    expect(game.id).toBe('drink-or-dare');
    expect(game.order).toBe(10);
    expect(game.minPlayers).toBe(2);
    expect(game.maxPlayers).toBe(16);
    expect(game.passAndPlay).toBe(true);
    expect(game.hiddenInfo).toBe(false);

    let s = init(players(16), mkSettings(), 99, T0);
    s = must(s, s.actor, { t: 'choose', kind: 'dare' });
    expect(jsonSize(publicView(s))).toBeLessThanOrEqual(24 * 1024);
  });
});

describe('drink-or-dare full matches (MatchRunner)', () => {
  for (const n of [2, 6, 16]) {
    it(`plays a full match with ${n} players`, () => {
      const r = new MatchRunner(
        game,
        players(n),
        mkSettings({ rounds: 3, cheersEvery: 8 }),
        { manual: true, now: () => T0, seed: n * 17 },
      );
      let guard = 0;
      while (!r.over && guard++ < 500) {
        const s = r.state as DoDState;
        const pub = publicView(s);
        expect(parseView(JSON.parse(JSON.stringify(r.view(0))))).not.toBeNull();
        if (pub.phase === 'event') {
          expect(r.submit(pub.actor, { t: 'cheers' })).toBe(true);
        } else if (pub.phase === 'pick') {
          const kind = (['truth', 'dare', 'random'] as const)[guard % 3]!;
          expect(r.submit(pub.actor, { t: 'choose', kind })).toBe(true);
        } else if (pub.phase === 'card') {
          if (pub.card!.kind === 'group') {
            expect(r.submit(pub.actor, { t: 'group', drank: [0, 1] })).toBe(true);
          } else if (pub.turnCount % 2 === 0) {
            expect(r.submit(pub.actor, { t: 'done' })).toBe(true);
          } else {
            expect(r.submit(pub.actor, { t: 'refuse' })).toBe(true);
          }
        }
      }
      expect(r.over).toBe(true);
      const sum = r.summary();
      expect(sum.outcome).not.toBeNull();
      expect(sum.drinks?.length).toBe(n);
      expect(sum.drinks?.some((d) => d > 0)).toBe(true);
      r.stop();
    });
  }
});
