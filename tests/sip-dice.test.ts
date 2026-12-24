import { describe, expect, it } from 'vitest';
import { TAGS, TOKENS, drinkUnits, type Level, type NightRules, type Tag } from '../src/drink';
import game from '../src/games/sip-dice';
import {
  MAX_STREAK,
  apply,
  init,
  leave,
  neighbour,
  parseAction,
  parseSettings,
  parseView,
  privateView,
  publicView,
  resolveRoll,
  sips,
  skip,
  summary,
  validHandout,
  type Effect,
  type EffectId,
  type RollCtx,
  type SipAction,
  type SipSettings,
  type SipState,
} from '../src/games/sip-dice/engine';
import { DARES, DARE_BY_ID } from '../src/games/sip-dice/prompts';
import { castOf, cheatRows, linesOf } from '../src/games/sip-dice/text';
import { makeRng } from '../src/games/rng';
import type { PlayerInfo } from '../src/games/types';
import { jsonSize } from '../src/games/util';
import { MatchRunner } from '../src/shell/runner';

const players = (n: number): PlayerInfo[] => Array.from({ length: n }, (_, i) => ({ seat: i, name: `P${i}`, kind: 'human' }));
const T0 = 1_000_000;

const mkSettings = (over: Partial<SipSettings> = {}, nightOver: Partial<NightRules> = {}): SipSettings => ({
  rounds: 10,
  ruleSet: 'classic',
  ...over,
  night: { level: 4, pace: 'normal', shots: true, nope: [], water: true, ...nightOver },
});

function must(s: SipState, seat: number, a: SipAction, now = T0): SipState {
  const next = apply(s, seat, a, now);
  expect(next, `${JSON.stringify(a)} by ${seat} in ${s.phase}`).not.toBeNull();
  return next!;
}

/** A running match: the Boss is `boss`, `actor` is about to roll. */
function playing(n: number, settings = mkSettings(), boss = 1, actor = 0, seed = 5): SipState {
  const s = init(players(n), settings, seed, T0);
  return { ...s, phase: 'roll', boss, actor, resume: -1 };
}

/** Find an rng state so that the next roll by the current actor shows exactly (a, b), then roll. */
function rollDice(s: SipState, a: number, b: number): SipState {
  for (let r = 1; r < 200_000; r++) {
    const probe = apply({ ...s, rng: r }, s.actor, { t: 'roll' }, T0);
    if (probe && probe.last!.dice[0] === a && probe.last!.dice[1] === b) return probe;
  }
  throw new Error(`no seed for ${a}+${b}`);
}

const ids = (es: Effect[]): EffectId[] => es.map((e) => e.id);

const ctxOf = (over: Partial<RollCtx> = {}): RollCtx => ({
  roller: 2,
  boss: 0,
  left: 1,
  right: 3,
  live: [0, 1, 2, 3],
  settings: mkSettings(),
  dareOk: true,
  ...over,
});

describe('sip-dice rule table', () => {
  it('resolves all 36 rolls exactly as the cheat sheet says', () => {
    let duds = 0;
    for (let a = 1; a <= 6; a++) {
      for (let b = 1; b <= 6; b++) {
        const { effects, pending } = resolveRoll(a, b, ctxOf());
        const sum = a + b;
        const expected: EffectId[] = [];
        if (a === 3 || b === 3) expected.push('three');
        if (sum === 3) expected.push('coup');
        if (sum === 7) expected.push('seven');
        if (sum === 11) expected.push('eleven');
        if (sum === 9) expected.push('nine');
        if (a === b) expected.push(a === 1 ? 'snake' : 'double');
        if (sum === 11) expected.push('high');
        expect(ids(effects), `${a}+${b}`).toEqual(expected);
        if (expected.length === 0) duds++;

        const want = sum === 9 ? 'social' : a === b ? (a === 1 ? 'snake' : 'handout') : null;
        expect(pending?.k ?? null, `${a}+${b} pending`).toBe(want);
        if (pending?.k === 'handout') expect(pending.total).toBe(a);
        for (const e of effects) {
          if (e.id === 'three') expect(e.who).toEqual([0]);
          if (e.id === 'seven') expect(e.who).toEqual([1]);
          if (e.id === 'eleven') expect(e.who).toEqual([3]);
        }
      }
    }
    expect(duds).toBe(10);
  });

  it('spot checks: threes per die, 3+3, 5+6, 6+3', () => {
    const three = (a: number, b: number) => resolveRoll(a, b, ctxOf()).effects.find((e) => e.id === 'three')!;
    expect(three(3, 5).drink).toEqual({ k: 'sip', n: 1 });
    expect(three(3, 3).drink).toEqual({ k: 'sip', n: 2 });
    expect(resolveRoll(3, 3, ctxOf()).pending).toEqual({ k: 'handout', total: 3 });
    const hr = resolveRoll(5, 6, ctxOf());
    expect(ids(hr.effects)).toEqual(['eleven', 'high']);
    expect(hr.effects[1]!.who).toEqual([2]);
    expect(ids(resolveRoll(6, 3, ctxOf()).effects)).toEqual(['three', 'nine']);
    expect(resolveRoll(1, 1, ctxOf({ dareOk: false })).pending).toEqual({ k: 'snake', dare: false });
  });

  it('hardcore doubles every drink, a 3+3 is a shot with shots on (4 sips without), pace scales', () => {
    const hard = mkSettings({ ruleSet: 'hardcore' });
    expect(sips(2, hard)).toEqual({ k: 'sip', n: 4 });
    expect(resolveRoll(3, 4, ctxOf({ settings: hard })).effects.find((e) => e.id === 'three')!.drink).toEqual({ k: 'sip', n: 2 });
    expect(resolveRoll(3, 3, ctxOf({ settings: hard })).effects.find((e) => e.id === 'three')!.drink).toEqual({ k: 'shot' });
    const noShots = mkSettings({ ruleSet: 'hardcore' }, { shots: false });
    expect(resolveRoll(3, 3, ctxOf({ settings: noShots })).effects.find((e) => e.id === 'three')!.drink).toEqual({ k: 'sip', n: 4 });
    expect(resolveRoll(3, 3, ctxOf({ settings: noShots })).pending).toEqual({ k: 'handout', total: 6 });
    expect(sips(2, mkSettings({}, { pace: 'heavy' }))).toEqual({ k: 'sip', n: 4 });
    expect(sips(1, mkSettings({}, { pace: 'light' }))).toEqual({ k: 'sip', n: 1 });
    // Classic 3+3 is never a shot
    expect(resolveRoll(3, 3, ctxOf()).effects.find((e) => e.id === 'three')!.drink).toEqual({ k: 'sip', n: 2 });
  });

  it('neighbours skip vanished seats', () => {
    const gone = [false, true, false, false];
    expect(neighbour(4, gone, 2, -1)).toBe(0);
    expect(neighbour(4, gone, 0, 1)).toBe(2);
    expect(neighbour(4, gone, 0, -1)).toBe(3);
    expect(neighbour(2, [false, true], 0, 1)).toBeNull();
  });
});

describe('sip-dice boss selection and transfer', () => {
  it('starts hunting for the Boss: a roll without a 3 passes the dice round the table', () => {
    let s = init(players(4), mkSettings(), 3, T0);
    expect(s.phase).toBe('boss');
    expect(s.boss).toBeNull();
    const first = s.actor;
    s = rollDice(s, 1, 4);
    expect(s.phase).toBe('boss');
    expect(s.actor).toBe((first + 1) % 4);
    expect(s.last!.effects[0]!.id).toBe('miss');
    expect(s.boss).toBeNull();
  });

  it('the first 3 on either die takes the crown, then the next player starts the game', () => {
    let s = init(players(4), mkSettings(), 3, T0);
    const first = s.actor;
    s = rollDice(s, 5, 2); // miss
    const second = s.actor;
    s = rollDice(s, 6, 3); // die 2 shows a 3
    expect(s.boss).toBe(second);
    expect(s.phase).toBe('result');
    expect(ids(s.last!.effects)).toEqual(['crown']);
    s = must(s, s.actor, { t: 'ok' });
    expect(s.phase).toBe('roll');
    expect(s.actor).toBe((second + 1) % 4);
    expect(s.round).toBe(1);
    expect(s.drinks).toEqual([0, 0, 0, 0]);
    expect(first).not.toBe(second);
  });

  it('gives the crown to the highest roller if nobody finds a 3 in three laps', () => {
    let s = init(players(3), mkSettings(), 3, T0);
    s = { ...s, bossRolls: 8, bestSeat: 2, bestSum: 10 };
    const roller = s.actor;
    const t = rollDice(s, 1, 4);
    expect(t.boss).toBe(2);
    expect(t.last!.effects[0]).toMatchObject({ id: 'crown', note: 'high' });
    expect(t.actor).toBe(2);
    expect(roller).toBeDefined();
  });

  it('1+2 (coup) moves the crown to the roller, a three drinks for the old Boss only', () => {
    let s = playing(4, mkSettings(), 1, 0);
    s = rollDice(s, 2, 1);
    expect(s.boss).toBe(0);
    expect(ids(s.last!.effects)).toEqual(['coup']);
    s = must(s, 0, { t: 'ok' });
    expect(s.drinks).toEqual([0, 0, 0, 0]);
    // the roller keeps rolling after a coup
    expect(s.phase).toBe('roll');
    expect(s.actor).toBe(0);

    const t = rollDice(playing(4, mkSettings(), 1, 0), 3, 4); // 3+4 = 7: boss drinks one, left drinks 2
    expect(t.last!.effects.map((e) => [e.id, e.who[0]])).toEqual([['three', 1], ['seven', 3]]);
  });
});

describe('sip-dice turns and drinks', () => {
  it('a Dud costs the roller 1 and passes the dice; drinks are counted on confirm', () => {
    let s = playing(3, mkSettings(), 1, 0);
    s = rollDice(s, 1, 4);
    expect(ids(s.last!.effects)).toEqual(['dud']);
    expect(s.last!.end).toBe(true);
    expect(s.drinks).toEqual([0, 0, 0]);
    s = must(s, 0, { t: 'ok' });
    expect(s.drinks).toEqual([1, 0, 0]);
    expect(s.actor).toBe(1);
    expect(s.phase).toBe('roll');
    expect(s.turnCount).toBe(1);
  });

  it('keeps rolling while something happens, water swaps count 0', () => {
    let s = playing(4, mkSettings(), 1, 0);
    s = rollDice(s, 3, 4); // boss (1) drinks 1, seat 3 (left of 0) drinks 2
    expect(s.last!.end).toBe(false);
    expect(apply(s, 2, { t: 'water', on: true }, T0)).toBeNull(); // not a drinker
    s = must(s, 3, { t: 'water', on: true }); // every drinker decides for themselves
    expect(apply(s, 3, { t: 'water', on: true }, T0)).toBeNull();
    s = must(s, 0, { t: 'ok' });
    expect(s.water).toEqual([]);
    expect(s.stats.waters).toEqual([0, 0, 0, 1]);
    expect(s.drinks).toEqual([0, 1, 0, 0]);
    expect(s.actor).toBe(0);
    expect(s.phase).toBe('roll');
    expect(s.streak).toBe(1);
  });

  it('seven hits the left player, eleven the right player, High roller adds 1 for the roller', () => {
    let s = playing(4, mkSettings(), 1, 2);
    s = rollDice(s, 2, 5);
    s = must(s, 2, { t: 'ok' });
    expect(s.drinks).toEqual([0, 2, 0, 0]); // left of seat 2 is seat 1
    s = rollDice(s, 5, 6);
    s = must(s, 2, { t: 'ok' });
    expect(s.drinks).toEqual([0, 2, 1, 2]); // right of 2 = seat 3, roller drinks 1
  });

  it('Social: everyone drinks 1, or point at one player for 2', () => {
    let s = rollDice(playing(4, mkSettings(), 1, 0), 4, 5);
    expect(s.pending).toEqual({ k: 'social' });
    s = must(s, 0, { t: 'ok' });
    expect(s.phase).toBe('pick');
    const soc = must(s, 0, { t: 'social' });
    expect(soc.phase).toBe('result');
    const done = must(soc, 0, { t: 'ok' });
    expect(done.drinks).toEqual([1, 1, 1, 1]);
    expect(done.phase).toBe('roll');
    expect(done.actor).toBe(0);

    expect(apply(s, 0, { t: 'point', to: 0 }, T0)).toBeNull(); // not at yourself
    const pt = must(must(s, 0, { t: 'point', to: 2 }), 0, { t: 'ok' });
    expect(pt.drinks).toEqual([0, 0, 2, 0]);
  });

  it('doubles: hand-out must add up exactly, to live players other than the roller', () => {
    let s = rollDice(playing(4, mkSettings(), 1, 0), 4, 4);
    expect(s.pending).toEqual({ k: 'handout', total: 4 });
    s = must(s, 0, { t: 'ok' });
    for (const give of [[0, 2, 1, 0], [0, 2, 3, 0], [1, 1, 1, 1], [0, 5, -1, 0], [0, 1, 1], [0, 1.5, 2.5, 0], [4, 0, 0, 0]]) {
      expect(apply(s, 0, { t: 'handout', give }, T0), JSON.stringify(give)).toBeNull();
    }
    let h = must(s, 0, { t: 'handout', give: [0, 1, 0, 3] });
    expect(h.phase).toBe('result');
    h = must(h, 0, { t: 'ok' });
    expect(h.drinks).toEqual([0, 1, 0, 3]);
    expect(h.phase).toBe('roll');

    expect(validHandout([0, 3, 0], 3, 0, [false, false, false])).toBe(true);
    expect(validHandout([0, 3, 0], 3, 0, [false, true, false])).toBe(false);
    expect(validHandout([1, 2, 0], 3, 0, [false, false, false])).toBe(false);
  });

  it('snake eyes: a typed rule joins the list (max 80, last 8 kept), a dare card is Dirty only', () => {
    let s = rollDice(playing(3, mkSettings(), 1, 0), 1, 1);
    s = must(s, 0, { t: 'ok' });
    expect(s.pending).toEqual({ k: 'snake', dare: true });
    expect(apply(s, 0, { t: 'rule', text: '   ' }, T0)).toBeNull();
    const r = must(s, 0, { t: 'rule', text: 'Nobody says the word "drink"' });
    expect(r.rules).toEqual(['Nobody says the word "drink"']);
    expect(r.phase).toBe('roll'); // no drinks: straight on
    expect(r.actor).toBe(0);

    const long = parseAction({ t: 'rule', text: 'x'.repeat(300) }) as { t: 'rule'; text: string };
    expect(long.text.length).toBe(80);
    let many = r;
    for (let i = 0; i < 10; i++) {
      many = rollDice({ ...many, streak: 0 }, 1, 1);
      many = must(must(many, 0, { t: 'ok' }), 0, { t: 'rule', text: `rule ${i}` });
    }
    expect(many.rules.length).toBe(8);
    expect(many.rules[7]).toBe('rule 9');

    const low = rollDice(playing(3, mkSettings({}, { level: 3 }), 1, 0), 1, 1);
    const lowPick = must(low, 0, { t: 'ok' });
    expect(lowPick.pending).toEqual({ k: 'snake', dare: false });
    expect(apply(lowPick, 0, { t: 'dare' }, T0)).toBeNull();

    let d = must(s, 0, { t: 'dare' });
    expect(d.pending?.k).toBe('dare');
    const dareDrink = d.pending!.k === 'dare' ? drinkUnits(d.pending!.drink) : 0;
    expect(dareDrink).toBeGreaterThan(0);
    const dd = must(must(d, 0, { t: 'dareDrink' }), 0, { t: 'ok' });
    expect(dd.drinks[0]).toBe(dareDrink);
    d = must(must(s, 0, { t: 'dare' }), 0, { t: 'dareDone' });
    expect(d.phase).toBe('roll');
    expect(d.drinks[0]).toBe(0);
  });

  it('dare cards respect the nope list over many seeds and need Dirty', () => {
    const allTags = TAGS.map((t) => t.id);
    for (let seed = 1; seed <= 60; seed++) {
      const rng = makeRng(seed * 31);
      const nope: Tag[] = allTags.filter(() => rng.int(3) === 0);
      const base = rollDice(playing(2 + rng.int(6), mkSettings({}, { nope }), 1, 0, seed), 1, 1);
      const pick = must(base, 0, { t: 'ok' });
      const pend = pick.pending as { k: 'snake'; dare: boolean };
      if (!pend.dare) {
        expect(apply(pick, 0, { t: 'dare' }, T0)).toBeNull();
        continue;
      }
      const d = must(pick, 0, { t: 'dare' });
      const card = DARE_BY_ID.get((d.pending as { id: string }).id)!;
      for (const t of card.tags ?? []) expect(nope.includes(t)).toBe(false);
    }
  });

  it('a turn never lasts more than MAX_STREAK rolls (and the dice then pass)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      let s = playing(3, mkSettings(), 1, 0, seed);
      s = { ...s, rng: seed };
      const actor = s.actor;
      let rolls = 0;
      let guard = 0;
      while (s.actor === actor && s.phase !== 'over' && guard++ < 100) {
        s = autoStep(s, makeRng(seed + guard));
        if (s.last && s.phase === 'result') rolls = s.streak;
      }
      expect(guard).toBeLessThan(100);
      expect(rolls).toBeLessThanOrEqual(MAX_STREAK);
    }
  });

  it('rejects illegal actions: out of turn, wrong phase, wrong decision, after the end', () => {
    const s = playing(4, mkSettings(), 1, 0);
    expect(apply(s, 1, { t: 'roll' }, T0)).toBeNull();
    expect(apply(s, 9, { t: 'roll' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'ok' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'social' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'handout', give: [0, 1, 0, 0] }, T0)).toBeNull();
    const r = rollDice(s, 4, 4);
    expect(apply(r, 0, { t: 'roll' }, T0)).toBeNull(); // must confirm first
    expect(apply(r, 1, { t: 'ok' }, T0)).toBeNull();
    const pick = must(r, 0, { t: 'ok' });
    expect(apply(pick, 0, { t: 'social' }, T0)).toBeNull();
    expect(apply(pick, 0, { t: 'rule', text: 'x' }, T0)).toBeNull();
    expect(apply(pick, 1, { t: 'handout', give: [0, 0, 4, 0] }, T0)).toBeNull();
    const over = must(s, 2, { t: 'end' });
    expect(over.phase).toBe('over');
    expect(apply(over, 0, { t: 'roll' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'roll' }, T0)).not.toBeNull();
  });

  it('plays the configured number of rounds, then ends; endless can be ended', () => {
    let s = playing(3, mkSettings({ rounds: 5 }), 1, 0, 11);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 2000) s = autoStep(s, makeRng(guard));
    expect(s.phase).toBe('over');
    expect(s.endReason).toBe('rounds');
    expect(s.round).toBe(5);
    expect(s.turnCount).toBe(15);
    expect(summary(publicView(s)).outcome).not.toBeNull();
  });
});

describe('sip-dice polish fixes', () => {
  it('a Boss who rolls 1+2 keeps the crown: no coup, nobody drinks, they roll on', () => {
    let s = rollDice(playing(4, mkSettings(), 0, 0), 1, 2);
    expect(ids(s.last!.effects)).toEqual(['keep']);
    expect(s.boss).toBe(0);
    expect(s.stats.coups).toEqual([0, 0, 0, 0]);
    s = must(s, 0, { t: 'ok' });
    expect([s.phase, s.actor]).toEqual(['roll', 0]);
    expect(s.drinks).toEqual([0, 0, 0, 0]);
  });

  it('an idle player can be skipped in every phase, nobody drinks for it, the Boss keeps the crown they found', () => {
    let s = init(players(3), mkSettings(), 3, T0);
    expect(skip(s, (s.actor + 1) % 3, T0)).toBeNull();
    const first = s.actor;
    s = skip(s, first, T0)!;
    expect([s.phase, s.actor]).toEqual(['boss', (first + 1) % 3]);
    s = rollDice(s, 3, 5);
    const boss = s.boss!;
    s = skip(s, boss, T0)!;
    expect([s.phase, s.boss, s.actor]).toEqual(['roll', boss, (boss + 1) % 3]);
    for (const [a, b] of [[4, 5], [4, 4], [1, 1], [2, 4], [3, 4]] as const) {
      const rolled = rollDice(playing(3), a, b);
      const states = [playing(3), rolled, ...(rolled.pending ? [must(rolled, 0, { t: 'ok' })] : [])];
      for (const st of states) {
        const next = skip(st, 0, T0)!;
        expect([next.phase, next.actor, next.pending]).toEqual(['roll', 1, null]);
        expect(next.drinks).toEqual([0, 0, 0]);
      }
    }
  });

  it('counts who wore the hat; the ending names the longest-serving Boss, not the thirstiest', () => {
    let s = playing(3, mkSettings({ rounds: 5 }), 2, 0);
    for (const seat of [0, 1]) {
      s = rollDice(s, 2, 4);
      s = must(s, seat, { t: 'ok' });
    }
    expect(s.stats.reign).toEqual([0, 0, 2]);
    s = must(s, 0, { t: 'end' });
    const o = summary(publicView(s)).outcome!;
    expect(o.winners).toEqual([]);
    expect(o.text).toBe('{seat:2} ran the town for 2 turns.');
    const cast = castOf(publicView(s));
    expect(cast[0]).toMatchObject({ seat: 2, title: 'The Boss' });
    expect(new Set(cast.map((r) => r.seat)).size).toBe(3);
  });

  it('the hat goes back on the peg when the Boss leaves', () => {
    let s = playing(3, mkSettings(), 0, 0);
    s = leave(s, 0, T0)!;
    expect([s.phase, s.boss]).toEqual(['boss', null]);
  });

  it('cover lines name who drinks and how much, hand-outs share a line, no ids leak into the text', () => {
    const who = { nameOf: (i: number) => `P${i}`, me: 1 };
    const st = mkSettings();
    let s = rollDice(playing(4, st, 1, 0), 3, 4);
    expect(linesOf(s, st, who).map((l) => `${l.head}: ${l.text}`)).toEqual(['Boss drinks: You drink 1 sip for the 3', 'Seven: On the left: P3 drinks 2 sips']);
    s = must(rollDice(playing(4, st, 1, 0), 4, 4), 0, { t: 'ok' });
    s = must(s, 0, { t: 'handout', give: [0, 1, 3, 0] });
    expect(linesOf(s, st, who).map((l) => l.text)).toEqual(['You 1 sip, P2 3 sips']);
    const heavy = { ...st, night: { ...st.night, pace: 'heavy' as const } };
    expect(linesOf(rollDice(playing(4, heavy, 1, 0), 4, 4), heavy, who)[0]!.text).toBe('P0 hands out 8 sips'); // as paced, not as on the die
  });
});

describe('sip-dice leave()', () => {
  it('a vanished Boss: the crown is up for grabs again after the current turn, play resumes where it was', () => {
    let s = playing(4, mkSettings(), 1, 0);
    s = leave(s, 1, T0)!;
    expect(s.boss).toBeNull();
    expect(s.phase).toBe('roll');
    s = rollDice(s, 1, 4); // dud
    s = must(s, 0, { t: 'ok' });
    expect(s.phase).toBe('boss');
    expect(s.actor).toBe(2);
    expect(s.gone[1]).toBe(true);
    s = rollDice(s, 3, 3);
    expect(s.boss).toBe(2);
    s = must(s, 2, { t: 'ok' });
    expect(s.phase).toBe('roll');
    expect(s.actor).toBe(2); // the player who was due before the hunt
  });

  it('recomputes neighbours: a left player who left is skipped', () => {
    let s = playing(4, mkSettings(), 0, 2);
    s = leave(s, 1, T0)!; // left of seat 2 was seat 1, now it is seat 0
    s = rollDice(s, 2, 5);
    expect(s.last!.effects[0]).toMatchObject({ id: 'seven', who: [0] });
  });

  it('the roller leaving passes the dice, dropping what was pending; fewer than 2 ends the match', () => {
    let s = rollDice(playing(4, mkSettings(), 1, 0), 4, 4);
    s = leave(s, 0, T0)!;
    expect(s.pending).toBeNull();
    expect(s.actor).toBe(1);
    expect(s.phase).toBe('roll');
    expect(s.drinks).toEqual([0, 0, 0, 0]);
    s = leave(s, 2, T0)!;
    const ended = leave(s, 3, T0)!;
    expect(ended.phase).toBe('over');
    expect(ended.endReason).toBe('left');
    expect(leave(ended, 3, T0)).toBeNull();
  });

  it('a leaver is dropped from undrunk effects and hand-outs to them are refused', () => {
    let s = rollDice(playing(4, mkSettings(), 1, 0), 4, 4);
    s = must(s, 0, { t: 'ok' });
    s = leave(s, 2, T0)!;
    expect(apply(s, 0, { t: 'handout', give: [0, 2, 2, 0] }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'handout', give: [0, 2, 0, 2] }, T0)).not.toBeNull();
  });

  it('hunting for the Boss skips a vanished roller', () => {
    let s = init(players(3), mkSettings(), 4, T0);
    const a = s.actor;
    s = leave(s, a, T0)!;
    expect(s.phase).toBe('boss');
    expect(s.actor).not.toBe(a);
    expect(s.gone[s.actor]).toBe(false);
  });
});

describe('sip-dice parsing, views and content', () => {
  it('parseAction accepts the good and rejects the bad', () => {
    expect(parseAction({ t: 'roll' })).toEqual({ t: 'roll' });
    expect(parseAction({ t: 'ok', water: [1] })).toEqual({ t: 'ok' });
    expect(parseAction({ t: 'water', on: true })).toEqual({ t: 'water', on: true });
    expect(parseAction({ t: 'water', on: 1 })).toBeNull();
    expect(parseAction({ t: 'handout', give: [0, 2, 1] })).toEqual({ t: 'handout', give: [0, 2, 1] });
    expect(parseAction({ t: 'point', to: 3 })).toEqual({ t: 'point', to: 3 });
    expect(parseAction({ t: 'rule', text: ' hi\u0000 there ' })).toEqual({ t: 'rule', text: 'hi there' });
    for (const bad of [null, 5, {}, { t: 'nope' }, { t: 'water' }, { t: 'point', to: -1 }, { t: 'point' }, { t: 'handout', give: [1] }, { t: 'handout', give: 'x' }, { t: 'handout', give: [0, 99] }, { t: 'rule', text: '' }, { t: 'rule', text: 7 }]) {
      expect(parseAction(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('parseView round-trips public views in every phase and rejects tampering', () => {
    let s = init(players(5), mkSettings(), 8, T0);
    const views: SipState[] = [s];
    s = playing(5, mkSettings(), 1, 0);
    views.push(s);
    const r = rollDice(s, 4, 4);
    views.push(r, must(r, 0, { t: 'ok' }));
    const snake = must(rollDice(s, 1, 1), 0, { t: 'ok' });
    views.push(snake, must(snake, 0, { t: 'dare' }), must(must(snake, 0, { t: 'rule', text: 'hello' }), 0, { t: 'roll' }));
    views.push(must(s, 3, { t: 'end' }));
    for (const v of views) {
      const good = JSON.parse(JSON.stringify({ pub: publicView(v), priv: privateView() }));
      expect(parseView(good)).toEqual(good);
    }
    const base = JSON.parse(JSON.stringify({ pub: publicView(must(snake, 0, { t: 'dare' })), priv: null }));
    const bad = (fn: (v: any) => void) => {
      const c = structuredClone(base);
      fn(c);
      expect(parseView(c)).toBeNull();
    };
    bad((v) => (v.priv = { x: 1 }));
    bad((v) => (v.pub.n = 1));
    bad((v) => (v.pub.phase = 'bogus'));
    bad((v) => (v.pub.pending.id = 'sd-nope'));
    bad((v) => (v.pub.last.dice = [7, 1]));
    bad((v) => (v.pub.last.effects[0].id = 'zzz'));
    bad((v) => (v.pub.last.committed = 99));
    bad((v) => (v.pub.drinks = [0]));
    bad((v) => (v.pub.boss = 9));
    bad((v) => (v.pub.rules = Array(9).fill('x')));
    expect(parseView(null)).toBeNull();
    expect(parseView({ pub: 3, priv: null })).toBeNull();
  });

  it('settings parse clamps junk to the defaults', () => {
    expect(parseSettings(null)).toMatchObject({ rounds: 10, ruleSet: 'classic' });
    expect(parseSettings({ rounds: 7, ruleSet: 'extreme' })).toMatchObject({ rounds: 10, ruleSet: 'classic' });
    expect(parseSettings({ rounds: 'endless', ruleSet: 'hardcore' })).toMatchObject({ rounds: 'endless', ruleSet: 'hardcore' });
    expect(parseSettings({ rounds: 5 }).night.level).toBeGreaterThanOrEqual(1);
  });

  it('dare cards: unique ids, honest tags, known tokens, every level covered, Dirty ones tagged', () => {
    const ids = DARES.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    const validTags = new Set<string>(TAGS.map((t) => t.id));
    const known = new Set<string>(TOKENS);
    for (const [l, min] of [[1, 15], [2, 15], [3, 15], [4, 25]] as [Level, number][]) {
      expect(DARES.filter((d) => d.level === l).length).toBeGreaterThanOrEqual(min);
    }
    const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
    expect(new Set(DARES.map((d) => norm(d.text))).size).toBe(DARES.length);
    for (const d of DARES) {
      expect(d.text.length).toBeGreaterThan(15);
      for (const t of d.tags ?? []) expect(validTags.has(t)).toBe(true);
      for (const m of d.text.matchAll(/\{([^}]+)\}/g)) expect(known.has(m[1]!), `${m[1]} in ${d.id}`).toBe(true);
      if (/\b(kiss|strip|clothing|underwear)/i.test(d.text)) expect((d.tags ?? []).some((t) => ['kissing', 'stripping'].includes(t)), d.id).toBe(true);
      if (d.level === 4) expect(d.tags?.length ?? 0).toBeGreaterThan(0);
      expect(drinkUnits(d.drink)).toBeGreaterThan(0);
    }
  });

  it('cheat sheet reflects the rule set', () => {
    const classic = cheatRows(mkSettings()).map((r) => `${r.roll} ${r.text}`).join('\n');
    const hard = cheatRows(mkSettings({ ruleSet: 'hardcore' })).map((r) => `${r.roll} ${r.text}`).join('\n');
    expect(classic).toContain('4 sips');
    expect(hard).toContain('8 sips');
    expect(hard).toContain('shot');
  });

  it('flags and size budget at 16 players', () => {
    expect(game.id).toBe('sip-dice');
    expect(game.order).toBe(70);
    expect(game.minPlayers).toBe(2);
    expect(game.maxPlayers).toBe(16);
    expect(game.passAndPlay).toBe(true);
    expect(game.hiddenInfo).toBe(false);
    expect(game.settings.summary(game.settings.defaults)).toContain('10 rounds');

    let s = playing(16, mkSettings(), 3, 0);
    s = { ...s, rules: Array.from({ length: 8 }, () => 'y'.repeat(80)) };
    // worst case: a hand-out to 15 players is 15 effects
    s = rollDice(s, 6, 6);
    s = must(s, 0, { t: 'ok' });
    s = { ...s, pending: { k: 'handout', total: 15 } };
    s = must(s, 0, { t: 'handout', give: [0, ...Array(15).fill(1)] });
    expect(s.last!.effects.length).toBeGreaterThanOrEqual(15);
    expect(jsonSize(publicView(s))).toBeLessThanOrEqual(24 * 1024);
    expect(jsonSize({ t: 'handout', give: Array(16).fill(20) })).toBeLessThanOrEqual(4096);
    expect(jsonSize({ t: 'rule', text: 'z'.repeat(80) })).toBeLessThanOrEqual(4096);
  });
});

/** One sensible move for whoever has to act (the bot of the tests). */
function autoStep(s: SipState, rng: ReturnType<typeof makeRng>): SipState {
  const seat = s.actor;
  const a = autoAction(s, rng);
  return must(s, seat, a);
}

function autoAction(s: SipState, rng: ReturnType<typeof makeRng>): SipAction {
  const live = Array.from({ length: s.n }, (_, i) => i).filter((i) => !s.gone[i] && i !== s.actor);
  switch (s.phase) {
    case 'boss':
    case 'roll':
      return { t: 'roll' };
    case 'result':
      return { t: 'ok' };
    case 'pick': {
      const p = s.pending!;
      if (p.k === 'social') return rng.int(2) === 0 ? { t: 'social' } : { t: 'point', to: live[rng.int(live.length)]! };
      if (p.k === 'handout') {
        const give = Array<number>(s.n).fill(0);
        for (let i = 0; i < p.total; i++) give[live[rng.int(live.length)]!]!++;
        return { t: 'handout', give };
      }
      if (p.k === 'snake') return p.dare && rng.int(2) === 0 ? { t: 'dare' } : { t: 'rule', text: `rule ${rng.int(1000)}` };
      return rng.int(2) === 0 ? { t: 'dareDone' } : { t: 'dareDrink' };
    }
    default:
      throw new Error('over');
  }
}

describe('sip-dice full matches (MatchRunner)', () => {
  for (const n of [2, 6, 16]) {
    it(`plays a full match with ${n} players`, () => {
      const r = new MatchRunner(game, players(n), mkSettings({ rounds: 5 }), { manual: true, now: () => T0, seed: n * 13 });
      const rng = makeRng(n);
      let guard = 0;
      let sawBoss = false;
      while (!r.over && guard++ < 5000) {
        const s = r.state as SipState;
        expect(parseView(JSON.parse(JSON.stringify(r.view(0))))).not.toBeNull();
        if (s.boss !== null) sawBoss = true;
        expect(r.submit(s.actor, autoAction(s, rng))).toBe(true);
      }
      expect(r.over).toBe(true);
      expect(sawBoss).toBe(true);
      const sum = r.summary();
      expect(sum.outcome).not.toBeNull();
      expect(sum.drinks?.length).toBe(n);
      expect(sum.drinks!.some((d) => d > 0)).toBe(true);
      expect((r.state as SipState).turnCount).toBe(5 * n);
      r.stop();
    });
  }

  it('every confirmed roll with a drink adds units (hardcore total beats classic on the same seed)', () => {
    const total = (ruleSet: 'classic' | 'hardcore') => {
      const r = new MatchRunner(game, players(4), mkSettings({ rounds: 5, ruleSet }), { manual: true, now: () => T0, seed: 99 });
      const rng = makeRng(1);
      let g = 0;
      while (!r.over && g++ < 5000) {
        const s = r.state as SipState;
        r.submit(s.actor, autoAction(s, rng));
      }
      return r.summary().drinks!.reduce((a, b) => a + b, 0);
    };
    expect(total('hardcore')).toBeGreaterThan(total('classic'));
  });
});
