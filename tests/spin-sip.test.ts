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
  scheduledLevel,
  summary,
  wheelDrinkers,
  type SpinAction,
  type SpinMode,
  type SpinSettings,
  type SpinState,
} from '../src/games/spin-sip/engine';
import { WEDGE_BY_ID, WEDGES } from '../src/games/spin-sip/wedges';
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

/** Plays one full turn with the "right" seat doing sensible actions. */
function playTurn(s: SpinState, i = 0): SpinState {
  const mode = s.settings.mode;
  if (mode === 'roulette') {
    const idx = s.glasses!.findIndex((g) => g === 'closed');
    s = must(s, s.actor, { t: 'pickGlass', index: idx });
    if (s.phase === 'resolve') s = must(s, s.actor, { t: 'confirm' });
    return s;
  }
  s = must(s, s.actor, { t: 'spin' });
  if (mode === 'bottle') {
    const card = BOTTLE_BY_ID.get(s.cardId!)!;
    if (card.kind === 'drink') return must(s, s.target!, { t: 'confirm' });
    return i % 2 === 0 ? must(s, s.target!, { t: 'done' }) : must(s, s.target!, { t: 'refuse' });
  }
  const wedge = WEDGE_BY_ID.get(s.wheel![s.landedIndex!]!)!;
  if (wedge.kind === 'challenge') return i % 2 === 0 ? must(s, s.actor, { t: 'done' }) : must(s, s.actor, { t: 'refuse' });
  if (wedge.kind === 'pick') {
    const t = (s.actor + 1) % s.n;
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
    for (const w of WEDGES) expect(w.label.length).toBeLessThanOrEqual(16);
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
      s = must(s, s.actor, { t: 'spin' });
      const w = WEDGE_BY_ID.get(s.wheel![s.landedIndex!]!)!;
      if (w.kind !== 'pick') continue;
      found++;
      expect(apply(s, s.actor, { t: 'confirm' }, T0)).toBeNull(); // must pick first
      if ((w.pickRule ?? 'other') === 'other') expect(apply(s, s.actor, { t: 'pickTarget', target: s.actor }, T0)).toBeNull(); // not self
      expect(apply(s, (s.actor + 1) % 4, { t: 'pickTarget', target: 0 }, T0)).toBeNull(); // not actor
      const target = (s.actor + 2) % 4;
      s = must(s, s.actor, { t: 'pickTarget', target });
      expect(wheelDrinkers(publicView(s))).toEqual([target]);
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
      s = must(s, s.actor, { t: 'spin' });
      const w = WEDGE_BY_ID.get(s.wheel![s.landedIndex!]!)!;
      if (w.kind !== 'self') continue;
      const a = s.actor;
      s = must(s, a, { t: 'confirm', water: [a] });
      expect(s.drinks[a]).toBe(0);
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
        const sp = must(s, actor, { t: 'spin' });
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
      s = must(s, s.actor, { t: 'spin' });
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
        const next = must(s, actor, { t: 'pickGlass', index: hit ? s.loadedIndex : closed.find((k) => k !== s.loadedIndex) ?? closed[0]! });
        if (next.phase === 'resolve') {
          hits++;
          const p = publicView(next);
          expect(p.loadedGlass).not.toBeNull();
          expect(p.glasses!.filter((g) => g === 'loaded')).toHaveLength(1);
          expect(next.cardDrink).toEqual({ k: 'shot' });
          s = must(next, actor, { t: 'confirm' });
          expect(s.glasses!.every((g) => g === 'closed')).toBe(true);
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
    s = must(s, s.actor, { t: 'pickGlass', index: idx });
    expect(s.cardDrink).toEqual({ k: 'sip', n: 5 });
    expect(apply(s, s.actor, { t: 'pickGlass', index: 0 }, T0)).toBeNull();
    let t = init(players(3), mk('roulette'), 5, T0, 'pass');
    const safe = (t.loadedIndex + 1) % 6;
    t = must(t, t.actor, { t: 'pickGlass', index: safe });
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
    expect(parseAction({ t: 'confirm', water: 'x' })).toBeNull();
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
      b = must(b, b.actor, { t: 'spin' });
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
    w = must(w, w.actor, { t: 'spin' });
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
      expect(jsonSize({ t: 'confirm', water: Array.from({ length: 16 }, (_, i) => i) })).toBeLessThanOrEqual(4096);
    }
    expect(game.settings.parse(undefined).mode).toBe('wheel');
    expect(game.settings.parse({ mode: 'x', rounds: 7 }).rounds).toBe(10);
  });
});

describe('spin-sip full matches (MatchRunner)', () => {
  for (const mode of ['wheel', 'bottle', 'roulette'] as SpinMode[]) {
    for (const n of [2, 6, 16]) {
      it(`plays a full ${mode} match with ${n} players`, () => {
        const r = new MatchRunner(game, players(n), mk(mode, { rounds: 5 }), { manual: true, now: () => T0, seed: n * 31 });
        let guard = 0;
        while (!r.over && guard++ < 2000) {
          const s = r.state as SpinState;
          expect(parseView(JSON.parse(JSON.stringify(r.view(0))))).not.toBeNull();
          if (summary(publicView(s)).toAct.length === 0) break;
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
            else if (wd.kind === 'pick' && s.pickedTarget === null) a = { t: 'pickTarget', target: (s.actor + 1) % n };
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
