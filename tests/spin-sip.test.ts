import { describe, expect, it } from 'vitest';
import { drinkUnits, TAGS, TOKENS, type Level, type NightRules } from '../src/drink';
import game from '../src/games/spin-sip';
import { BOTTLE_BY_ID, BOTTLE_PROMPTS } from '../src/games/spin-sip/bottle';
import {
  apply,
  init,
  leave,
  parseAction,
  parseView,
  privateView,
  publicView,
  canPick,
  decider,
  drinkersOf,
  isChallenge,
  scheduledLevel,
  skip,
  spinMs,
  summary,
  tick,
  type SpinAction,
  type SpinMode,
  type SpinSettings,
  type SpinState,
} from '../src/games/spin-sip/engine';
import { programmeOf } from '../src/games/spin-sip/prizes';
import { LABEL_MAX, WEDGE_BY_ID, WEDGES } from '../src/games/spin-sip/wedges';
import { makeRng } from '../src/games/rng';
import type { PlayerInfo } from '../src/games/types';
import { jsonSize } from '../src/games/util';
import { MatchRunner } from '../src/shell/runner';

const players = (n: number): PlayerInfo[] => Array.from({ length: n }, (_, i) => ({ seat: i, name: `P${i}`, kind: 'human' }));
const T0 = 1_000_000;

const mk = (mode: SpinMode, over: Partial<SpinSettings> = {}, nightOver: Partial<NightRules> = {}): SpinSettings => ({
  mode,
  rounds: 5,
  ramp: true,
  ...over,
  night: { level: 4, pace: 'normal', shots: true, nope: [], water: true, ...nightOver },
});

function must(s: SpinState, seat: number, a: SpinAction): SpinState {
  const next = apply(s, seat, a, T0);
  expect(next, `${JSON.stringify(a)} by ${seat} in ${s.phase}`).not.toBeNull();
  return next!;
}

/** Spins and lets everything come to rest. */
function spin(s: SpinState): SpinState {
  const spun = must(s, s.actor, { t: 'spin' });
  expect(spun.phase).toBe('spinning');
  return tick(spun, T0 + 10_000)!;
}

/** Picks a glass and drinks it: only then does anybody know. */
function lift(s: SpinState, index: number, water = false): SpinState {
  const up = must(s, s.actor, { t: 'pickGlass', index, water });
  expect(up.phase).toBe('spinning');
  expect(publicView(up).glasses![index]).toBe('closed');
  return tick(up, T0 + 10_000)!;
}

/** First seed whose opening spin satisfies `want`. */
function find(mode: SpinMode, n: number, want: (s: SpinState) => boolean, night: Partial<NightRules> = {}, over: Partial<SpinSettings> = {}): SpinState {
  for (let seed = 1; seed < 5000; seed++) {
    const s = spin(init(players(n), mk(mode, { rounds: 10, ramp: false, ...over }, night), seed, T0, 'pass'));
    if (want(s)) return s;
  }
  throw new Error('no such spin');
}

/** Puts one particular wedge on the whole wheel. */
const rig = (s: SpinState, id: string): SpinState => ({ ...s, wheel: Array<string>(12).fill(id) });
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Plays one full turn with the "right" seat doing sensible actions. */
function playTurn(s: SpinState, i = 0): SpinState {
  const mode = s.settings.mode;
  if (mode === 'roulette') {
    const idx = s.glasses!.findIndex((g) => g === 'closed');
    s = lift(s, idx);
    if (s.phase === 'resolve') s = must(s, s.actor, { t: 'confirm' });
    return s;
  }
  s = spin(s);
  if (mode === 'bottle') {
    const card = BOTTLE_BY_ID.get(s.cardId!)!;
    if (card.kind === 'drink') return must(s, s.target!, { t: 'confirm' });
    return i % 2 === 0 ? must(s, s.target!, { t: 'done' }) : must(s, s.target!, { t: 'refuse' });
  }
  const wedge = WEDGE_BY_ID.get(s.wheel![s.landedIndex!]!)!;
  if (wedge.kind === 'challenge') return i % 2 === 0 ? must(s, s.actor, { t: 'done' }) : must(s, s.actor, { t: 'refuse' });
  if (wedge.kind === 'pick') {
    const t = s.gone.findIndex((_, k) => canPick(publicView(s), k));
    s = must(s, s.actor, { t: 'pickTarget', target: t });
  }
  return must(s, s.actor, { t: 'confirm' });
}

describe('spin-sip content sanity', () => {
  it('has unique ids, enough per level, honest tags and only known tokens', () => {
    const wIds = WEDGES.map((w) => w.id);
    expect(new Set(wIds).size).toBe(wIds.length);
    const bIds = BOTTLE_PROMPTS.map((w) => w.id);
    expect(new Set(bIds).size).toBe(bIds.length);
    const tags = new Set<string>(TAGS.map((t) => t.id));
    const tokens = new Set<string>(TOKENS);
    for (const lvl of [1, 2, 3, 4] as Level[]) {
      expect(WEDGES.filter((w) => w.level === lvl).length).toBeGreaterThanOrEqual(40);
      expect(BOTTLE_PROMPTS.filter((w) => w.level === lvl).length).toBeGreaterThanOrEqual(50);
    }
    const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
    expect(new Set(WEDGES.map((w) => norm(w.text))).size).toBe(WEDGES.length);
    expect(new Set(BOTTLE_PROMPTS.map((b) => norm(b.text))).size).toBe(BOTTLE_PROMPTS.length);
    for (const p of [...WEDGES, ...BOTTLE_PROMPTS]) {
      expect(p.text.trim().length).toBeGreaterThan(5);
      for (const t of p.tags ?? []) expect(tags.has(t)).toBe(true);
      for (const m of p.text.matchAll(/\{([^}]+)\}/g)) expect(tokens.has(m[1]!), `${p.id} ${m[1]}`).toBe(true);
    }
    for (const w of WEDGES) expect(w.label.length).toBeLessThanOrEqual(LABEL_MAX);
    // Dirty kissing content is tagged.
    for (const p of [...WEDGES, ...BOTTLE_PROMPTS]) {
      if (/kiss/i.test(p.text)) expect(p.tags ?? [], p.id).toContain('kissing');
    }
  });
});

describe('spin-sip engine rules', () => {
  it('is deterministic per seed', () => {
    for (const mode of ['wheel', 'bottle', 'roulette'] as SpinMode[]) {
      const a = init(players(5), mk(mode), 42, T0, 'pass');
      const b = init(players(5), mk(mode), 42, T0, 'pass');
      expect(a).toEqual(b);
      expect(playTurn(a)).toEqual(playTurn(b));
      expect(JSON.stringify(publicView(a))).toBe(JSON.stringify(publicView(b)));
    }
  });

  it('wheel: 12 wedges, ramp schedule, level/nope/shots respected over many seeds', () => {
    expect(scheduledLevel(1, 5, 4, true)).toBe(1);
    expect(scheduledLevel(5, 5, 4, true)).toBe(4);
    expect(scheduledLevel(3, 5, 2, false)).toBe(2);
    for (let seed = 1; seed <= 120; seed++) {
      const rng = makeRng(seed);
      const rules: NightRules = {
        level: (1 + rng.int(4)) as Level,
        pace: 'normal',
        shots: rng.int(2) === 0,
        nope: rng.int(2) === 0 ? ['kissing', 'sexual', 'gross'] : [],
        water: true,
      };
      let s = init(players(3 + rng.int(4)), mk('wheel', { rounds: 10 }, rules), seed, T0, 'pass');
      for (let i = 0; i < 12 && s.phase !== 'over'; i++) {
        expect(s.wheel).toHaveLength(12);
        for (const id of s.wheel!) {
          const w = WEDGE_BY_ID.get(id)!;
          expect(w.level).toBeLessThanOrEqual(rules.level);
          for (const t of w.tags ?? []) expect(rules.nope).not.toContain(t);
          if (!rules.shots) {
            expect(w.shotsOnly).toBeFalsy();
            expect(w.drink?.k).not.toBe('shot');
            expect(w.drink?.k).not.toBe('finish');
          }
        }
        s = playTurn(s, i);
      }
    }
  });

  it('wheel: picked targets are valid, drink totals add up', () => {
    let found = 0;
    for (let seed = 1; seed < 200 && found < 5; seed++) {
      let s = init(players(4), mk('wheel', { rounds: 10 }, { shots: true }), seed, T0, 'pass');
      s = spin(s);
      const w = WEDGE_BY_ID.get(s.wheel![s.landedIndex!]!)!;
      if (w.kind !== 'pick' || w.pickRule === 'pair') continue;
      found++;
      expect(apply(s, s.actor, { t: 'confirm' }, T0)).toBeNull(); // must pick first
      if ((w.pickRule ?? 'other') === 'other') expect(apply(s, s.actor, { t: 'pickTarget', target: s.actor }, T0)).toBeNull(); // not self
      expect(apply(s, (s.actor + 1) % 4, { t: 'pickTarget', target: 0 }, T0)).toBeNull(); // not actor
      const target = (s.actor + 2) % 4;
      s = must(s, s.actor, { t: 'pickTarget', target });
      expect(drinkersOf(publicView(s))).toEqual([target]);
      const units = drinkUnits(s.cardDrink!);
      const before = s.drinks.slice();
      s = must(s, s.actor, { t: 'confirm' });
      expect(s.drinks[target]).toBe(before[target]! + units);
      expect(s.drinks.reduce((a, b) => a + b, 0)).toBe(before.reduce((a, b) => a + b, 0) + units);
    }
    expect(found).toBeGreaterThan(0);
  });

  it('wheel: water swap counts 0 units', () => {
    for (let seed = 1; seed < 100; seed++) {
      let s = init(players(3), mk('wheel'), seed, T0, 'pass');
      s = spin(s);
      const w = WEDGE_BY_ID.get(s.wheel![s.landedIndex!]!)!;
      if (w.kind !== 'self') continue;
      const a = s.actor;
      s = must(s, a, { t: 'water', on: true });
      expect(apply(s, (a + 1) % 3, { t: 'water', on: true }, T0)).toBeNull(); // not drinking
      s = must(s, a, { t: 'confirm' });
      expect(s.drinks[a]).toBe(0);
      expect(summary(publicView(s)).counts!.waters![a]).toBe(1);
      return;
    }
    throw new Error('no self wedge found');
  });

  it('bottle never points at the spinner, cards respect filters', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rules: Partial<NightRules> = { level: ((seed % 4) + 1) as Level, shots: seed % 3 !== 0, nope: seed % 2 ? ['kissing'] : [] };
      let s = init(players(2 + (seed % 7)), mk('bottle', { rounds: 10 }, rules), seed, T0, 'pass');
      for (let i = 0; i < 8 && s.phase !== 'over'; i++) {
        const actor = s.actor;
        const sp = spin(s);
        expect(sp.target).not.toBeNull();
        expect(sp.target).not.toBe(actor);
        const card = BOTTLE_BY_ID.get(sp.cardId!)!;
        expect(card.level).toBeLessThanOrEqual(s.settings.night.level);
        for (const t of card.tags ?? []) expect(s.settings.night.nope).not.toContain(t);
        if (!s.settings.night.shots) expect(sp.cardDrink?.k).not.toBe('shot');
        s = playTurn(s, i);
      }
    }
  });

  it('bottle: only the pointed-at player resolves, refusing a both-card drinks both', () => {
    for (let seed = 1; seed < 400; seed++) {
      let s = init(players(4), mk('bottle', { rounds: 10 }), seed, T0, 'pass');
      s = spin(s);
      const card = BOTTLE_BY_ID.get(s.cardId!)!;
      expect(apply(s, s.actor, { t: 'done' }, T0)).toBeNull();
      expect(apply(s, s.actor, { t: 'confirm' }, T0)).toBeNull();
      if (!card.bothOnRefuse) continue;
      const a = s.actor;
      const t = s.target!;
      s = must(s, t, { t: 'refuse' });
      expect(s.drinks[a]).toBeGreaterThan(0);
      expect(s.drinks[t]).toBe(s.drinks[a]);
      return;
    }
    throw new Error('no both card found');
  });

  it('roulette: exactly one loaded glass, hidden until hit, ring resets', () => {
    for (let seed = 1; seed <= 60; seed++) {
      let s = init(players(4), mk('roulette'), seed, T0, 'pass');
      expect(s.loadedIndex).toBeGreaterThanOrEqual(0);
      let hits = 0;
      for (let i = 0; i < 25 && s.phase !== 'over'; i++) {
        // never leaks before a hit
        const pub = publicView(s);
        expect(pub.loadedGlass).toBeNull();
        expect(pub.glasses!.filter((g) => g === 'loaded')).toHaveLength(0);
        expect(JSON.stringify(pub)).not.toContain(`"loadedIndex"`);
        expect(privateView()).toBeNull();
        const closed = s.glasses!.map((g, k) => (g === 'closed' ? k : -1)).filter((k) => k >= 0);
        const before = s.drinks.reduce((a, b) => a + b, 0);
        const actor = s.actor;
        const hit = closed.includes(s.loadedIndex) && closed[closed.length - 1] === s.loadedIndex;
        const next = lift(s, hit ? s.loadedIndex : closed.find((k) => k !== s.loadedIndex) ?? closed[0]!);
        if (next.phase === 'resolve') {
          hits++;
          const p = publicView(next);
          expect(p.loadedGlass).not.toBeNull();
          expect(p.glasses!.filter((g) => g === 'loaded')).toHaveLength(1);
          expect(next.cardDrink).toEqual({ k: 'shot' });
          s = must(next, actor, { t: 'confirm' });
          if (s.phase !== 'over') expect(s.glasses!.every((g) => g === 'closed')).toBe(true);
          expect(s.drinks[actor]).toBe(drinkUnits({ k: 'shot' }) + (next.drinks[actor] ?? 0));
        } else {
          s = next;
          expect(s.drinks.reduce((a, b) => a + b, 0)).toBe(before + 1);
        }
      }
      expect(hits).toBeGreaterThan(0);
    }
  });

  it('roulette: shots off turns the loaded glass into 5 sips; picking an open glass is illegal', () => {
    let s = init(players(3), mk('roulette', {}, { shots: false }), 5, T0, 'pass');
    const idx = s.loadedIndex;
    expect(apply(s, (s.actor + 1) % 3, { t: 'pickGlass', index: idx }, T0)).toBeNull();
    expect(apply(s, s.actor, { t: 'spin' }, T0)).toBeNull();
    s = lift(s, idx);
    expect(s.cardDrink).toEqual({ k: 'sip', n: 5 });
    expect(apply(s, s.actor, { t: 'pickGlass', index: 0 }, T0)).toBeNull();
    let t = init(players(3), mk('roulette'), 5, T0, 'pass');
    const safe = (t.loadedIndex + 1) % 6;
    t = lift(t, safe);
    expect(apply(t, t.actor, { t: 'pickGlass', index: safe }, T0)).toBeNull();
  });

  it('rejects illegal actions and malformed parseAction / parseView', () => {
    const s = init(players(4), mk('wheel'), 3, T0, 'pass');
    const other = (s.actor + 1) % 4;
    expect(apply(s, other, { t: 'spin' }, T0)).toBeNull();
    expect(apply(s, s.actor, { t: 'confirm' }, T0)).toBeNull();
    expect(apply(s, 9, { t: 'spin' }, T0)).toBeNull();
    expect(apply(s, s.actor, { t: 'pickGlass', index: 0 }, T0)).toBeNull();
    const ended = must(s, s.actor, { t: 'end' });
    expect(ended.phase).toBe('over');
    expect(apply(ended, ended.actor, { t: 'spin' }, T0)).toBeNull();

    expect(parseAction(null)).toBeNull();
    expect(parseAction({ t: 'nope' })).toBeNull();
    expect(parseAction({ t: 'pickGlass', index: 6 })).toBeNull();
    expect(parseAction({ t: 'pickTarget', target: 'x' })).toBeNull();
    expect(parseAction({ t: 'water', on: 'x' })).toBeNull();
    expect(parseAction({ t: 'spin', flick: 'x' })).toBeNull();
    expect(parseAction({ t: 'spin', flick: NaN })).toBeNull();
    expect(parseAction({ t: 'spin', flick: 7 })).toBeNull();
    expect(parseAction({ t: 'spin', flick: -0.456 })).toEqual({ t: 'spin', flick: -0.46 });
    expect(parseAction({ t: 'level', delta: 2 })).toBeNull();
    expect(parseAction({ t: 'spin' })).toEqual({ t: 'spin' });
    expect(parseAction({ t: 'pickGlass', index: 3 })).toEqual({ t: 'pickGlass', index: 3 });

    for (const mode of ['wheel', 'bottle', 'roulette'] as SpinMode[]) {
      const st = init(players(5), mk(mode), 8, T0, 'pass');
      const v = JSON.parse(JSON.stringify({ pub: publicView(st), priv: null }));
      expect(parseView(v)).not.toBeNull();
      expect(parseView({ ...v, priv: { x: 1 } })).toBeNull();
      expect(parseView({ pub: { ...v.pub, n: 99 }, priv: null })).toBeNull();
      expect(parseView({ pub: { ...v.pub, drinks: [1] }, priv: null })).toBeNull();
      expect(parseView({ pub: { ...v.pub, phase: 'zzz' }, priv: null })).toBeNull();
      expect(parseView({ pub: { ...v.pub, loadedGlass: 2 }, priv: null })).toBeNull();
      expect(parseView(null)).toBeNull();
    }
  });

  it('leave(): bottle circle shrinks, roulette continues, game ends below 2', () => {
    let b = init(players(4), mk('bottle', { rounds: 10 }), 11, T0, 'pass');
    const gone = (b.actor + 2) % 4;
    b = leave(b, gone, T0)!;
    for (let i = 0; i < 20 && b.phase !== 'over'; i++) {
      expect(b.actor).not.toBe(gone);
      b = spin(b);
      expect(b.target).not.toBe(gone);
      expect(b.target).not.toBe(b.actor);
      const card = BOTTLE_BY_ID.get(b.cardId!)!;
      b = must(b, b.target!, card.kind === 'drink' ? { t: 'confirm' } : { t: 'done' });
    }

    let r = init(players(3), mk('roulette'), 4, T0, 'pass');
    r = leave(r, r.actor, T0)!;
    expect(r.phase).toBe('ready');
    expect(r.gone[r.actor]).toBe(false);
    r = playTurn(r);
    expect(r.gone.filter(Boolean)).toHaveLength(1);
    r = leave(r, r.actor, T0)!;
    expect(r.phase).toBe('over');

    let w = init(players(3), mk('wheel'), 2, T0, 'pass');
    w = spin(w);
    const target = w.target!;
    w = leave(w, target, T0)!;
    expect(w.target).not.toBe(target);
  });

  it('flags and size budget at 16 players', () => {
    expect(game.id).toBe('spin-sip');
    expect(game.order).toBe(60);
    expect(game.minPlayers).toBe(2);
    expect(game.maxPlayers).toBe(16);
    expect(game.passAndPlay).toBe(true);
    expect(game.hiddenInfo).toBe(false);
    for (const mode of ['wheel', 'bottle', 'roulette'] as SpinMode[]) {
      let s = init(players(16), mk(mode), 99, T0, 'pass');
      s = playTurn(s);
      expect(jsonSize(publicView(s))).toBeLessThanOrEqual(24 * 1024);
    }
    expect(game.settings.parse(undefined).mode).toBe('wheel');
    expect(game.settings.parse({ mode: 'x', rounds: 7 }).rounds).toBe(10);
  });
});

describe('spin-sip polish pass: rule bugs', () => {
  it('a double survives "finish your drink" and hits the next real drink', () => {
    let s = init(players(3), mk('wheel', { rounds: 10 }), 7, T0, 'pass');
    s = spin(rig(s, 'w1-dbl-1'));
    expect(s.doubleNext).toBe(true);
    s = must(s, s.actor, { t: 'confirm' });
    s = spin(rig(s, 'w3-finish-1'));
    expect(s.cardDrink).toEqual({ k: 'finish' });
    expect(s.doubled).toBe(false);
    expect(s.doubleNext).toBe(true); // it used to be lost here
    const a = s.actor;
    s = must(s, a, { t: 'confirm' });
    expect(summary(publicView(s)).counts!.finishes![a]).toBe(1);
    s = spin(rig(s, 'w1-you-1'));
    expect(s.cardDrink).toEqual({ k: 'sip', n: 4 });
    expect(s.doubled).toBe(true);
    expect(s.doubleNext).toBe(false);
  });

  it('a double is not lost when the turn is skipped or the spinner leaves', () => {
    for (const how of [skip, leave]) {
      let s = { ...init(players(3), mk('wheel', { rounds: 10 }), 7, T0), doubleNext: true };
      s = spin(rig(s, 'w1-you-1'));
      expect(s.doubleNext).toBe(false);
      s = how(s, s.actor, T0)!;
      expect(s.phase).toBe('ready');
      expect(s.doubleNext).toBe(true);
      expect(total(s.drinks)).toBe(0);
    }
  });

  it('nobody is up while it spins, so the strip cannot give the bottle away', () => {
    let s = init(players(4), mk('bottle'), 3, T0, 'online');
    const actor = s.actor;
    s = must(s, actor, { t: 'spin', flick: -1 });
    expect(s.flick).toBe(-1);
    expect(summary(publicView(s)).toAct).toEqual([]);
    for (let seat = 0; seat < 4; seat++) {
      for (const a of [{ t: 'confirm' }, { t: 'done' }, { t: 'refuse' }, { t: 'spin' }, { t: 'settled' }] as SpinAction[]) expect(apply(s, seat, a, T0)).toBeNull();
    }
    expect(tick(s, T0 + spinMs(-1))).toBeNull();
    s = tick(s, T0 + spinMs(-1) + 200)!;
    expect(summary(publicView(s)).toAct).toEqual([s.target]);
    // One phone: the screen itself says when it has come to rest.
    const p = must(init(players(4), mk('bottle'), 3, T0, 'pass'), actor, { t: 'spin' });
    expect(must(p, actor, { t: 'settled' }).phase).toBe('resolve');
  });

  it('the swipe never changes where it stops', () => {
    for (const mode of ['wheel', 'bottle'] as SpinMode[]) {
      const s = init(players(5), mk(mode), 12, T0);
      const [a, b] = [-1, 0.2].map((flick) => must(s, s.actor, { t: 'spin', flick }));
      expect([a!.landedIndex, a!.target, a!.cardId]).toEqual([b!.landedIndex, b!.target, b!.cardId]);
    }
  });

  it('skip works in every phase that waits for somebody, and only for them', () => {
    for (const mode of ['wheel', 'bottle', 'roulette'] as SpinMode[]) {
      const ready = init(players(4), mk(mode), 5, T0);
      const waiting = mode === 'roulette' ? lift(ready, ready.loadedIndex) : spin(ready);
      for (const s of [ready, waiting]) {
        const who = summary(publicView(s)).toAct;
        expect(who).toEqual([decider(publicView(s))]);
        for (let seat = 0; seat < 4; seat++) {
          const next = skip(s, seat, T0);
          if (seat !== who[0]) expect(next).toBeNull();
          else {
            expect(next!.phase).toBe('ready');
            expect(next!.actor).not.toBe(s.actor);
            expect(total(next!.drinks)).toBe(0);
            expect(next!.last).toMatchObject({ did: 'skipped', seat });
          }
        }
      }
    }
    const pick = find('wheel', 4, (s) => WEDGE_BY_ID.get(s.cardId!)!.kind === 'pick', { level: 1 });
    expect(skip(pick, pick.actor, T0)!.phase).toBe('ready');
  });

  it('an endless match never runs dry: the oldest cards come round again', () => {
    for (const mode of ['wheel', 'bottle'] as SpinMode[]) {
      let s = init(players(2), mk(mode, { rounds: 'endless', ramp: false }, { level: 1 }), 9, T0, 'pass');
      const seen: string[] = [];
      for (let i = 0; i < 260; i++) {
        s = playTurn(s, i);
        expect(s.phase).toBe('ready');
        seen.push(s.last!.cardId!);
      }
      const gap = Math.min(...seen.map((id, i) => i - seen.lastIndexOf(id, i - 1)).filter((_, i) => i > 0 && seen.indexOf(seen[i]!) < i));
      expect(gap).toBeGreaterThanOrEqual(15);
      expect(new Set(s.usedIds).size).toBe(s.usedIds.length);
      if (mode === 'bottle') expect(new Set(seen.slice(0, 50)).size).toBe(50);
    }
  });

  it('calming down is respected even when the milder cards are used up', () => {
    let s = init(players(2), mk('bottle', { rounds: 'endless', ramp: false }, { level: 4 }), 9, T0, 'pass');
    while (s.level > 1) s = must(s, 0, { t: 'level', delta: -1 });
    for (let i = 0; i < 120; i++) {
      s = spin(s);
      expect(BOTTLE_BY_ID.get(s.cardId!)!.level).toBe(1);
      s = must(s, s.target!, { t: isChallenge(publicView(s)) ? 'done' : 'confirm' });
    }
  });

  it('the public view is the same whichever glass is loaded', () => {
    let s = init(players(4), mk('roulette'), 3, T0);
    s = lift(s, (s.loadedIndex + 1) % 6);
    // Also while the next glass is being lifted.
    if (s.phase === 'ready') s = must(s, s.actor, { t: 'pickGlass', index: s.loadedIndex });
    const closed = s.glasses!.map((g, i) => (g === 'closed' ? i : -1)).filter((i) => i >= 0);
    const views = closed.map((loadedIndex) => JSON.stringify([publicView({ ...s, loadedIndex }), privateView(), summary(publicView({ ...s, loadedIndex }))]));
    expect(new Set(views).size).toBe(1);
    expect(Object.keys(publicView(s))).not.toContain('rng');
  });

  it('a duel can only be lost by one of the two', () => {
    let s = init(players(5), mk('wheel'), 4, T0, 'pass');
    s = spin(rig(s, 'w2-cat-2'));
    const ok = [0, 1, 2, 3, 4].filter((i) => apply(s, s.actor, { t: 'pickTarget', target: i }, T0));
    expect(ok).toEqual([s.actor, s.target!].sort());
  });

  it('water chosen before a loaded glass still counts, and the counts reach the tally', () => {
    let s = init(players(3), mk('roulette'), 6, T0, 'pass');
    const a = s.actor;
    s = lift(s, s.loadedIndex, true);
    expect(s.water).toEqual([a]);
    const shot = must(must(s, a, { t: 'water', on: false }), a, { t: 'confirm' });
    expect(summary(publicView(shot)).counts!.shots![a]).toBe(1);
    s = must(s, a, { t: 'confirm' });
    expect(s.drinks[a]).toBe(0);
    expect(summary(publicView(s)).counts!.waters![a]).toBe(1);
    expect(s.glasses!.every((g) => g === 'closed')).toBe(true);
  });

  it('players who left are never drinkers, targets or choices', () => {
    let s = init(players(4), mk('wheel'), 4, T0);
    s = spin(rig(s, 'w1-pick-3'));
    const a = s.actor;
    const b = (a + 1) % 4;
    s = must(s, a, { t: 'pickTarget', target: b });
    s = leave(s, b, T0)!;
    expect(s.pickedTarget).toBeNull();
    expect(canPick(publicView(s), b)).toBe(false);
    expect(apply(s, a, { t: 'pickTarget', target: b }, T0)).toBeNull();

    // The spinner leaves while a "both" card waits for the other one.
    let t = find('bottle', 4, (x) => !!BOTTLE_BY_ID.get(x.cardId!)!.bothOnRefuse);
    const spinner = t.actor;
    t = leave(t, spinner, T0)!;
    expect(drinkersOf(publicView(t))).toEqual([t.target]);
    t = must(t, t.target!, { t: 'refuse' });
    expect(t.drinks[spinner]).toBe(0);
  });

  it('lucky runs, prizes and the ending: nobody wins for drinking', () => {
    let s = init(players(3), mk('wheel'), 4, T0, 'pass');
    const first = s.actor;
    for (let i = 0; i < 3; i++) s = must(spin(rig(s, 'w1-you-1')), s.actor, { t: 'confirm' });
    // Everybody was hit once; the last one hit has the longest run before it.
    expect(s.stats.hits).toEqual([1, 1, 1]);
    expect(s.stats.best[first]).toBe(2);
    expect(s.stats.best[(first + 2) % 3]).toBe(2);
    const end = must(s, s.actor, { t: 'end' });
    const out = summary(publicView(end)).outcome!;
    expect(out.winners).toEqual([]);
    expect(out.text).toContain('Closed early, in round 2');
    const prizes = programmeOf(publicView(end));
    expect(prizes.map((x) => x.seat).sort()).toEqual([0, 1, 2]);
    expect(prizes.every((x) => x.title && !/drunk|wasted|thirst/i.test(x.title))).toBe(true);
    expect(parseView(JSON.parse(JSON.stringify({ pub: publicView(end), priv: null })))).not.toBeNull();
    const left = leave(leave(s, 0, T0)!, 1, T0)!;
    expect(summary(publicView(left)).outcome!.text).toContain('Too few players');
  });
});

describe('spin-sip full matches (MatchRunner)', () => {
  for (const mode of ['wheel', 'bottle', 'roulette'] as SpinMode[]) {
    for (const n of [2, 6, 16]) {
      it(`plays a full ${mode} match with ${n} players`, () => {
        let now = T0;
        const r = new MatchRunner(game, players(n), mk(mode, { rounds: 5 }), { manual: true, now: () => now, seed: n * 31 });
        let guard = 0;
        while (!r.over && guard++ < 2000) {
          const s = r.state as SpinState;
          expect(parseView(JSON.parse(JSON.stringify(r.view(0))))).not.toBeNull();
          if (s.phase === 'spinning') {
            expect(summary(publicView(s)).toAct).toEqual([]);
            now += 10_000;
            r.tick();
            continue;
          }
          expect(summary(publicView(s)).toAct).toHaveLength(1);
          let a: SpinAction;
          let seat = s.actor;
          if (s.phase === 'ready') {
            a = mode === 'roulette' ? { t: 'pickGlass', index: s.glasses!.findIndex((g) => g === 'closed') } : { t: 'spin' };
          } else if (mode === 'bottle') {
            seat = s.target!;
            a = BOTTLE_BY_ID.get(s.cardId!)!.kind === 'drink' ? { t: 'confirm' } : guard % 2 ? { t: 'done' } : { t: 'refuse' };
          } else if (mode === 'wheel') {
            const wd = WEDGE_BY_ID.get(s.wheel![s.landedIndex!]!)!;
            if (wd.kind === 'challenge') a = guard % 2 ? { t: 'done' } : { t: 'refuse' };
            else if (wd.kind === 'pick' && s.pickedTarget === null) a = { t: 'pickTarget', target: s.gone.findIndex((_, k) => canPick(publicView(s), k)) };
            else a = { t: 'confirm' };
          } else {
            a = { t: 'confirm' };
          }
          expect(r.submit(seat, a), JSON.stringify(a)).toBe(true);
        }
        expect(r.over).toBe(true);
        const sum = r.summary();
        expect(sum.outcome).not.toBeNull();
        expect(sum.drinks?.length).toBe(n);
        expect(sum.drinks?.some((d) => d > 0)).toBe(true);
        r.stop();
      });
    }
  }
});
