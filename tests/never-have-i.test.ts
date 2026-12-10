import { describe, expect, it } from 'vitest';
import { drinkUnits, scaleDrink, TAGS, TOKENS, type Level, type NightRules, type Pace, type Tag } from '../src/drink';
import game from '../src/games/never-have-i';
import {
  apply,
  init,
  leave,
  parseAction,
  parseSettings,
  parseView,
  privateView,
  publicView,
  scheduledLevel,
  summary,
  tick,
  WRITE_EVERY,
  type NHAction,
  type NHSettings,
  type NHState,
} from '../src/games/never-have-i/engine';
import { ALL_PROMPTS, CHILL_PROMPTS, DIRTY_PROMPTS, PROMPT_BY_ID, ROWDY_PROMPTS, WASTED_PROMPTS } from '../src/games/never-have-i/prompts';
import { makeRng } from '../src/games/rng';
import type { PlayerInfo } from '../src/games/types';
import { jsonSize } from '../src/games/util';
import { MatchRunner } from '../src/shell/runner';

const players = (n: number, prefix = 'P'): PlayerInfo[] =>
  Array.from({ length: n }, (_, i) => ({ seat: i, name: `${prefix}${i}`, kind: 'human' }));
const T0 = 1_000_000;

const mkSettings = (over: Partial<NHSettings> = {}, nightOver: Partial<NightRules> = {}): NHSettings => ({
  rounds: 20,
  ramp: true,
  answerTimer: 30,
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

function must(s: NHState, seat: number, a: NHAction, now = T0): NHState {
  const next = apply(s, seat, a, now);
  expect(next, `${JSON.stringify(a)} by ${seat} in ${s.phase}`).not.toBeNull();
  return next!;
}

describe('never-have-i content sanity', () => {
  it('has unique ids, >= 125 prompts per level (500+), no prefix, valid tags/tokens', () => {
    const ids = ALL_PROMPTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ALL_PROMPTS.length).toBeGreaterThanOrEqual(500);

    expect(CHILL_PROMPTS.length).toBeGreaterThanOrEqual(125);
    expect(ROWDY_PROMPTS.length).toBeGreaterThanOrEqual(125);
    expect(WASTED_PROMPTS.length).toBeGreaterThanOrEqual(125);
    expect(DIRTY_PROMPTS.length).toBeGreaterThanOrEqual(125);

    for (const lvl of [1, 2, 3, 4] as Level[]) {
      expect(ALL_PROMPTS.filter((p) => p.level === lvl).length).toBeGreaterThanOrEqual(125);
    }

    const validTags = new Set<string>(TAGS.map((t) => t.id));
    const knownTokens = new Set<string>(TOKENS);
    for (const p of ALL_PROMPTS) {
      expect(p.text.trim().length).toBeGreaterThan(8);
      expect(p.text.trim().toLowerCase().startsWith('never have i ever')).toBe(false);
      for (const tag of p.tags ?? []) expect(validTags.has(tag)).toBe(true);
      for (const m of p.text.matchAll(/\{([^}]+)\}/g)) {
        expect(knownTokens.has(m[1]!), `unknown token ${m[1]} in ${p.id}`).toBe(true);
      }
      if (p.drink) {
        expect(p.drink.k).toBe('sip');
        if (p.drink.k === 'sip') expect(p.drink.n).toBeGreaterThanOrEqual(1);
      }
    }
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

describe('never-have-i engine rules', () => {
  it('hides answers online until everyone answers (redaction) and reveals together', () => {
    let s = init(players(4), mkSettings({ rounds: 10, answerTimer: 30 }), 11, T0, 'online');
    expect(s.phase).toBe('answer');

    // Before anyone answers: pub.answers is null, priv is null
    let pub = publicView(s);
    expect(pub.answers).toBeNull();
    expect(pub.answered).toEqual([false, false, false, false]);
    expect(privateView(s, 0)).toBeNull();

    // Seat 0 answers true; seat 1 answers false
    s = must(s, 0, { t: 'answer', have: true });
    s = must(s, 1, { t: 'answer', have: false });
    pub = publicView(s);
    expect(pub.answers).toBeNull();
    expect(pub.answered).toEqual([true, true, false, false]);
    expect(privateView(s, 0)).toEqual({ myAnswer: true });
    expect(privateView(s, 1)).toEqual({ myAnswer: false });
    expect(privateView(s, 2)).toBeNull();

    // Remaining seats answer -> transitions to reveal and exposes answers publicly
    s = must(s, 2, { t: 'answer', have: true });
    s = must(s, 3, { t: 'answer', have: false });
    expect(s.phase).toBe('reveal');
    pub = publicView(s);
    expect(pub.answers).toEqual([true, false, true, false]);
    expect(privateView(s, 0)).toBeNull();
  });

  it('auto-reveals online when the answer timer expires via tick()', () => {
    let s = init(players(3), mkSettings({ answerTimer: 20 }), 5, T0, 'online');
    s = must(s, 0, { t: 'answer', have: true });
    // Before deadline: tick returns null
    expect(tick(s, T0 + 19_999)).toBeNull();
    // At deadline: tick reveals, unanswered seats default to false ("Never")
    const revealed = tick(s, T0 + 20_000)!;
    expect(revealed).not.toBeNull();
    expect(revealed.phase).toBe('reveal');
    expect(revealed.answers).toEqual([true, false, false]);
    expect(revealed.revealKind).toBe('onlyYou');
  });

  it('supports one-phone pass-and-play flow with no secrecy and no timer', () => {
    let s = init(players(4), mkSettings({ answerTimer: 30 }), 7, T0, 'pass');
    const pub0 = publicView(s);
    expect(pub0.timer).toBeNull();
    expect(pub0.timerLimitMs).toBe(0);
    expect(summary(pub0).passTo).toBeNull();
    expect(summary(pub0).toAct).toEqual([s.reader]);

    // Online-only answer action is rejected in pass mode
    expect(apply(s, 0, { t: 'answer', have: true }, T0)).toBeNull();

    // Reader taps players who have done it and hits Reveal
    s = must(s, s.reader, { t: 'passReveal', have: [1, 3] });
    expect(s.phase).toBe('reveal');
    expect(s.answers).toEqual([false, true, false, true]);
    expect(s.guilty).toEqual([0, 1, 0, 1]);
  });

  it('calculates drink amounts: group, spicy 2x, only-you double, nobody = reader, and water swap = 0', () => {
    // Find a seed whose round 1 prompt is normal (1 sip) vs spicy (2 sips)
    let normalSeed = 1;
    for (; normalSeed < 100; normalSeed++) {
      const test = init(players(3), mkSettings({ ramp: false }, { level: 4 }), normalSeed, T0, 'pass');
      if (!test.prompt!.spicy) break;
    }

    // 1) Group: 2 players guilty on 1-sip prompt -> each drinks 1 sip; water swap = 0
    let sGroup = init(players(3), mkSettings({ ramp: false }, { level: 4 }), normalSeed, T0, 'pass');
    sGroup = must(sGroup, sGroup.reader, { t: 'passReveal', have: [0, 1] });
    expect(sGroup.revealKind).toBe('group');
    expect(sGroup.drinkers).toEqual([
      { seat: 0, drink: { k: 'sip', n: 1 } },
      { seat: 1, drink: { k: 'sip', n: 1 } },
    ]);
    sGroup = must(sGroup, sGroup.reader, { t: 'next', water: [1] });
    expect(sGroup.drinks).toEqual([1, 0, 0]);

    // 2) Only you! -> drinks double (1 sip -> 2 sips) and increments onlyYou count
    let sOnly = init(players(3), mkSettings({ ramp: false }, { level: 4 }), normalSeed, T0, 'pass');
    sOnly = must(sOnly, sOnly.reader, { t: 'passReveal', have: [2] });
    expect(sOnly.revealKind).toBe('onlyYou');
    expect(sOnly.drinkers).toEqual([{ seat: 2, drink: { k: 'sip', n: 2 } }]);
    expect(sOnly.onlyYou).toEqual([0, 0, 1]);
    sOnly = must(sOnly, sOnly.reader, { t: 'next' });
    expect(sOnly.drinks).toEqual([0, 0, 2]);

    // 3) Nobody -> reader drinks 1 sip (even on heavy pace -> scaled 1*2 = 2, normal pace -> 1)
    let sNobody = init(players(3), mkSettings({ ramp: false }, { level: 4, pace: 'normal' }), normalSeed, T0, 'pass');
    const reader = sNobody.reader;
    sNobody = must(sNobody, reader, { t: 'passReveal', have: [] });
    expect(sNobody.revealKind).toBe('nobody');
    expect(sNobody.drinkers).toEqual([{ seat: reader, drink: { k: 'sip', n: 1 } }]);
    sNobody = must(sNobody, reader, { t: 'next' });
    expect(sNobody.drinks[reader]).toBe(1);
    expect(sNobody.guilty).toEqual([0, 0, 0]);

    // 4) Spicy prompt (2 sips) + Only you -> 4 sips; at heavy pace (2*2 = 4 sips) + Only you -> 8 sips
    let spicySeed = 1;
    for (; spicySeed < 200; spicySeed++) {
      const test = init(players(3), mkSettings({ ramp: false }, { level: 4 }), spicySeed, T0, 'pass');
      if (test.prompt!.spicy) break;
    }
    let sSpicy = init(players(3), mkSettings({ ramp: false }, { level: 4, pace: 'heavy' }), spicySeed, T0, 'pass');
    expect(sSpicy.prompt!.spicy).toBe(true);
    expect(sSpicy.prompt!.drink).toEqual({ k: 'sip', n: 4 });
    sSpicy = must(sSpicy, sSpicy.reader, { t: 'passReveal', have: [0] });
    expect(sSpicy.drinkers).toEqual([{ seat: 0, drink: { k: 'sip', n: 8 } }]);
    sSpicy = must(sSpicy, sSpicy.reader, { t: 'next' });
    expect(sSpicy.drinks[0]).toBe(8);
  });

  it('rotates reader and triggers Write Your Own every 6th round with cleanText max 100', () => {
    let s = init(players(4), mkSettings({ rounds: 10 }), 21, T0, 'pass');
    const readers: number[] = [];
    for (let r = 1; r < WRITE_EVERY; r++) {
      readers.push(s.reader);
      s = must(s, s.reader, { t: 'passReveal', have: [0] });
      s = must(s, s.reader, { t: 'next' });
    }
    expect(s.round).toBe(WRITE_EVERY);
    expect(s.phase).toBe('write');
    readers.push(s.reader);
    for (let i = 1; i < readers.length; i++) {
      expect(readers[i]).toBe((readers[i - 1]! + 1) % 4);
    }

    // Non-reader cannot write prompt
    const other = (s.reader + 1) % 4;
    expect(apply(s, other, { t: 'writePrompt', text: 'eaten raw pasta' }, T0)).toBeNull();

    // Custom prompt is cleaned in parseAction (strips control chars, collapses spaces, caps at 100)
    const dirtyInput = `  \u0000eaten\u200b   a whole   lemon   ${'x'.repeat(120)}  `;
    const parsed = parseAction({ t: 'writePrompt', text: dirtyInput });
    expect(parsed).not.toBeNull();
    expect(parsed!.t).toBe('writePrompt');
    if (parsed && parsed.t === 'writePrompt') {
      expect(parsed.text.length).toBe(100);
      expect(parsed.text.includes('\u0000')).toBe(false);
      expect(parsed.text.includes('\u200b')).toBe(false);
      expect(parsed.text.startsWith('eaten a whole lemon')).toBe(true);
    }
    expect(parseAction({ t: 'writePrompt', text: '   \u0000\u200b  ' })).toBeNull();

    s = must(s, s.reader, { t: 'writePrompt', text: 'lost my wallet in a taxi' });
    expect(s.phase).toBe('answer');
    expect(s.prompt!.customText).toBe('lost my wallet in a taxi');
    expect(s.prompt!.id).toBeNull();
  });

  it('tracks guilty scores and produces Guiltiest, Saint, and Dark Horse awards', () => {
    const namedPlayers: PlayerInfo[] = [
      { seat: 0, name: 'Alex', kind: 'human' },
      { seat: 1, name: 'Sam', kind: 'human' },
      { seat: 2, name: 'Jo', kind: 'human' },
    ];
    let s = init(namedPlayers, mkSettings({ rounds: 10 }), 3, T0, 'pass');
    // Play 10 rounds: Alex guilty every round (10), Sam only round 1 (1), Jo round 1 & 2, plus Jo gets an Only You if we give Jo round 2 alone? Let's make Alex guilty 1-9, Jo alone on 10 -> Alex 9, Jo 1, Sam 0
    for (let r = 1; r <= 10; r++) {
      if (s.phase === 'write') {
        s = must(s, s.reader, { t: 'writePrompt', text: 'done something funny' });
      }
      if (r <= 8) {
        s = must(s, s.reader, { t: 'passReveal', have: [0, 1] });
      } else if (r === 9) {
        s = must(s, s.reader, { t: 'passReveal', have: [0] }); // Alex only you
      } else {
        s = must(s, s.reader, { t: 'passReveal', have: [2] }); // Jo only you
      }
      s = must(s, s.reader, { t: 'next' });
    }
    expect(s.phase).toBe('over');
    const sum = summary(publicView(s));
    expect(sum.scores).toEqual([9, 8, 1]);
    expect(sum.outcome?.winners).toEqual([0]);
    expect(sum.outcome?.text).toContain('Guiltiest: Alex (9 / 10)');
    expect(sum.outcome?.text).toContain('Saint: Jo (1)');
    expect(sum.outcome?.text).toContain('Dark Horse: Alex & Jo (1)');
  });

  it('respects level and nope tags over 200 seeds with random rules', () => {
    const allTags = TAGS.map((t) => t.id);
    const paces: Pace[] = ['light', 'normal', 'heavy'];
    for (let seed = 1; seed <= 200; seed++) {
      const rng = makeRng(seed * 97);
      const n = 2 + rng.int(15);
      const maxLevel = (1 + rng.int(4)) as Level;
      const nope: Tag[] = allTags.filter(() => rng.int(4) === 0);
      const rules: NightRules = {
        level: maxLevel,
        pace: paces[rng.int(3)]!,
        shots: rng.int(2) === 0,
        nope,
        water: rng.int(2) === 0,
      };
      let s = init(players(n), { rounds: 10, ramp: rng.int(2) === 0, answerTimer: 30, night: rules }, seed, T0, 'pass');
      const nopeSet = new Set(nope);
      const seenIds = new Set<string>();

      for (let round = 1; round <= 5 && s.phase !== 'over'; round++) {
        if (s.phase === 'write') {
          s = must(s, s.reader, { t: 'writePrompt', text: 'custom test' });
        } else {
          const prompt = PROMPT_BY_ID.get(s.prompt!.id!)!;
          expect(prompt.level).toBeLessThanOrEqual(maxLevel);
          expect(seenIds.has(prompt.id)).toBe(false);
          seenIds.add(prompt.id);
          for (const tag of prompt.tags ?? []) {
            expect(nopeSet.has(tag)).toBe(false);
          }
          expect(s.prompt!.drink).toEqual(scaleDrink(prompt.drink ?? { k: 'sip', n: 1 }, rules));
        }
        s = must(s, s.reader, { t: 'passReveal', have: [0] });
        s = must(s, s.reader, { t: 'next' });
      }
    }
  });

  it('handles ramp schedule, level nudges, and endless end action', () => {
    expect(scheduledLevel(1, 20, 4, true)).toBe(1);
    expect(scheduledLevel(20, 20, 4, true)).toBe(4);
    expect(scheduledLevel(1, 20, 3, false)).toBe(3);

    let s = init(players(3), mkSettings({ rounds: 'endless', ramp: true }, { level: 3 }), 7, T0, 'pass');
    expect(s.level).toBe(1);
    expect(apply(s, 0, { t: 'level', delta: -1 }, T0)).toBeNull();
    s = must(s, 0, { t: 'level', delta: 1 });
    expect(s.level).toBe(2);
    s = must(s, 0, { t: 'level', delta: 1 });
    expect(s.level).toBe(3);
    expect(apply(s, 0, { t: 'level', delta: 1 }, T0)).toBeNull();

    s = must(s, 0, { t: 'end' });
    expect(s.phase).toBe('over');
    expect(s.endReason).toBe('ended');
  });

  it('leave() advances reader, reveals online round if remaining answered, and ends if < 2 remain', () => {
    let s = init(players(3), mkSettings({ rounds: 10 }), 4, T0, 'online');
    const reader = s.reader;
    const other1 = (reader + 1) % 3;
    const other2 = (reader + 2) % 3;

    // Remaining players answer, then reader disconnects -> reader moves to other1 & round reveals
    s = must(s, other1, { t: 'answer', have: true });
    s = must(s, other2, { t: 'answer', have: false });
    s = leave(s, reader, T0)!;
    expect(s.gone[reader]).toBe(true);
    expect(s.reader).toBe(other1);
    expect(s.phase).toBe('reveal');

    // Only 2 live players remain; if one leaves, match ends
    const ended = leave(s, other2, T0)!;
    expect(ended.phase).toBe('over');
    expect(ended.endReason).toBe('left');
  });

  it('rejects illegal actions and malformed parseAction / parseView / parseSettings', () => {
    const s = init(players(3), mkSettings(), 1, T0, 'online');
    const sAnswered = must(s, 0, { t: 'answer', have: true });
    // Duplicate answer
    expect(apply(sAnswered, 0, { t: 'answer', have: false }, T0)).toBeNull();
    // Wrong phase actions
    expect(apply(s, 0, { t: 'next' }, T0)).toBeNull();
    expect(apply(s, s.reader, { t: 'writePrompt', text: 'hi' }, T0)).toBeNull();
    expect(apply(s, s.reader, { t: 'passReveal', have: [0] }, T0)).toBeNull();

    // Pass mode out-of-range seat
    const sPass = init(players(3), mkSettings(), 1, T0, 'pass');
    expect(apply(sPass, sPass.reader, { t: 'passReveal', have: [9] }, T0)).toBeNull();
    expect(apply(sPass, (sPass.reader + 1) % 3, { t: 'passReveal', have: [0] }, T0)).toBeNull();

    for (const badAct of [
      null,
      42,
      {},
      { t: 'unknown' },
      { t: 'answer', have: 'yes' },
      { t: 'writePrompt', text: '' },
      { t: 'writePrompt', text: 123 },
      { t: 'passReveal', have: 'all' },
      { t: 'passReveal', have: [99] },
      { t: 'next', water: ['x'] },
      { t: 'level', delta: 2 },
    ]) {
      expect(parseAction(badAct)).toBeNull();
    }

    const goodView = JSON.parse(JSON.stringify({ pub: publicView(sAnswered), priv: privateView(sAnswered, 0) }));
    expect(parseView(goodView)).toEqual(goodView);
    const bad = (fn: (v: any) => void) => {
      const clone = structuredClone(goodView);
      fn(clone);
      expect(parseView(clone)).toBeNull();
    };
    bad((v) => (v.priv = { myAnswer: 'yes' }));
    bad((v) => (v.pub.n = 1));
    bad((v) => (v.pub.phase = 'bogus'));
    bad((v) => (v.pub.answers = [true, false, false])); // redacted online answers leaked!
    bad((v) => (v.pub.prompt.id = 'does-not-exist'));
    bad((v) => (v.pub.drinks = [0]));
    expect(parseView(null)).toBeNull();

    // parseSettings never throws
    const clamped = parseSettings({ rounds: 99, ramp: 'nope', answerTimer: 999, night: { level: 99 } });
    expect(clamped.rounds).toBe(20);
    expect(clamped.ramp).toBe(true);
    expect(clamped.answerTimer).toBe(30);
    expect(clamped.night.level).toBe(4);
  });

  it('checks flags & size budgets at 16 players (pub <= 24 KB, priv <= 4 KB, action <= 4 KB)', () => {
    expect(game.id).toBe('never-have-i');
    expect(game.order).toBe(20);
    expect(game.minPlayers).toBe(2);
    expect(game.maxPlayers).toBe(16);
    expect(game.passAndPlay).toBe(true);
    expect(game.hiddenInfo).toBe(false);

    let s = init(players(16), mkSettings(), 99, T0, 'online');
    s = must(s, 0, { t: 'answer', have: true });
    expect(jsonSize(publicView(s))).toBeLessThanOrEqual(24 * 1024);
    expect(jsonSize(privateView(s, 0))).toBeLessThanOrEqual(4 * 1024);
    const maxAct: NHAction = { t: 'writePrompt', text: 'a'.repeat(100) };
    expect(jsonSize(maxAct)).toBeLessThanOrEqual(4 * 1024);

    // Also check during reveal at 16 players all guilty
    for (let i = 1; i < 16; i++) s = must(s, i, { t: 'answer', have: true });
    expect(s.phase).toBe('reveal');
    expect(jsonSize(publicView(s))).toBeLessThanOrEqual(24 * 1024);
  });
});

describe('never-have-i full matches (MatchRunner)', () => {
  for (const mode of ['online', 'pass'] as const) {
    for (const n of [2, 6, 16]) {
      it(`plays a full 10-round match in ${mode} mode with ${n} players`, () => {
        const r = new MatchRunner(
          game,
          players(n),
          mkSettings({ rounds: 10 }),
          { manual: true, now: () => T0, seed: n * 17, mode },
        );
        let guard = 0;
        while (!r.over && guard++ < 500) {
          const s = r.state as NHState;
          const pub = publicView(s);
          expect(parseView(JSON.parse(JSON.stringify(r.view(0))))).not.toBeNull();
          if (pub.phase === 'write') {
            expect(r.submit(pub.reader, { t: 'writePrompt', text: 'eaten pizza cold for breakfast' })).toBe(true);
          } else if (pub.phase === 'answer') {
            if (mode === 'online') {
              for (let seat = 0; seat < n; seat++) {
                expect(r.submit(seat, { t: 'answer', have: (seat + pub.round) % 2 === 0 })).toBe(true);
              }
            } else {
              const have = Array.from({ length: n }, (_, i) => i).filter((i) => (i + pub.round) % 2 === 0);
              expect(r.submit(pub.reader, { t: 'passReveal', have })).toBe(true);
            }
          } else if (pub.phase === 'reveal') {
            expect(r.submit(pub.reader, { t: 'next' })).toBe(true);
          }
        }
        expect(r.over).toBe(true);
        const sum = r.summary();
        expect(sum.outcome).not.toBeNull();
        expect(sum.scores?.length).toBe(n);
        expect(sum.drinks?.length).toBe(n);
        expect(sum.drinks?.some((d) => d > 0)).toBe(true);
        expect(drinkUnits({ k: 'sip', n: 1 })).toBe(1);
        r.stop();
      });
    }
  }
});
