import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NIGHT,
  DEFAULT_RULES,
  drinkEmoji,
  drinkText,
  drinkUnits,
  eligible,
  fill,
  isRed,
  leaderboard,
  LEVELS,
  newDeck,
  nightSummary,
  parseCard,
  parseDrink,
  parseNight,
  parseRules,
  pickPrompt,
  rankName,
  rankWord,
  record,
  recordUnits,
  resetTally,
  scaleDrink,
  TAGS,
  TallyTracker,
  TOKENS,
  wastedTitle,
  type Prompt,
  type TallyStorage,
} from '../src/drink';
import { makeRng } from '../src/games/rng';

function memStore(): TallyStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
  };
}

describe('night rules & crew parsing', () => {
  it('parseRules handles junk and clamps/dedupes without throwing', () => {
    for (const bad of [null, undefined, 42, 'x', [], { level: 99, pace: 'turbo', shots: 'yes', nope: ['sexual', 'sexual', 'bogus', 12], water: 0 }]) {
      expect(() => parseRules(bad)).not.toThrow();
    }
    expect(parseRules(null)).toEqual(DEFAULT_RULES);
    expect(parseRules({ level: 0, pace: 'nope', shots: 1, water: null, nope: ['kissing', 'kissing', 'invalid'] })).toEqual({
      level: 1,
      pace: 'normal',
      shots: true,
      nope: ['kissing'],
      water: true,
    });
    expect(parseRules({ level: 9, pace: 'heavy', shots: false, water: false, nope: TAGS.map((t) => t.id) })).toEqual({
      level: 4,
      pace: 'heavy',
      shots: false,
      nope: TAGS.map((t) => t.id),
      water: false,
    });
  });

  it('parseNight cleans crew names (max 16), dedupes, and caps at 16', () => {
    const rawCrew = [
      '  Sam\u0000  ',
      'Sam',
      '   ',
      42,
      'A'.repeat(30),
      ...Array.from({ length: 20 }, (_, i) => `Mate ${i}`),
    ];
    const n = parseNight({ crew: rawCrew, level: 3 });
    expect(n.level).toBe(3);
    expect(n.crew[0]).toBe('Sam');
    expect(n.crew[1]).toBe('A'.repeat(16));
    expect(n.crew.length).toBe(16);
    expect(new Set(n.crew).size).toBe(16);
    expect(parseNight(undefined)).toEqual(DEFAULT_NIGHT);
    expect(nightSummary(parseRules({ level: 3, pace: 'normal', shots: true, nope: ['gross', 'call'] }))).toBe('Wasted · normal pace · shots on · 2 nope');
    expect(Object.keys(LEVELS)).toEqual(['1', '2', '3', '4']);
  });
});

describe('drinks scaling, text, units & parsing', () => {
  it('scales sips, shots, finishes, and water across paces and shots on/off', () => {
    const cases: Array<{ drink: Parameters<typeof scaleDrink>[0]; rules: Partial<typeof DEFAULT_RULES>; expected: ReturnType<typeof scaleDrink>; units: number; text: string }> = [
      { drink: { k: 'sip', n: 1 }, rules: { pace: 'light' }, expected: { k: 'sip', n: 1 }, units: 1, text: '1 sip' },
      { drink: { k: 'sip', n: 3 }, rules: { pace: 'light' }, expected: { k: 'sip', n: 2 }, units: 2, text: '2 sips' },
      { drink: { k: 'sip', n: 3 }, rules: { pace: 'normal' }, expected: { k: 'sip', n: 3 }, units: 3, text: '3 sips' },
      { drink: { k: 'sip', n: 3 }, rules: { pace: 'heavy' }, expected: { k: 'sip', n: 6 }, units: 6, text: '6 sips' },
      { drink: { k: 'sip', n: 15 }, rules: { pace: 'heavy' }, expected: { k: 'sip', n: 20 }, units: 20, text: '20 sips' },
      { drink: { k: 'shot' }, rules: { shots: true, pace: 'heavy' }, expected: { k: 'shot' }, units: 4, text: 'a shot' },
      { drink: { k: 'shot' }, rules: { shots: false, pace: 'light' }, expected: { k: 'sip', n: 2 }, units: 2, text: '2 sips' },
      { drink: { k: 'shot' }, rules: { shots: false, pace: 'normal' }, expected: { k: 'sip', n: 4 }, units: 4, text: '4 sips' },
      { drink: { k: 'shot' }, rules: { shots: false, pace: 'heavy' }, expected: { k: 'sip', n: 8 }, units: 8, text: '8 sips' },
      { drink: { k: 'finish' }, rules: { shots: true, pace: 'light' }, expected: { k: 'finish' }, units: 6, text: 'finish your drink' },
      { drink: { k: 'finish' }, rules: { shots: false, pace: 'light' }, expected: { k: 'sip', n: 3 }, units: 3, text: '3 sips' },
      { drink: { k: 'finish' }, rules: { shots: false, pace: 'normal' }, expected: { k: 'sip', n: 6 }, units: 6, text: '6 sips' },
      { drink: { k: 'finish' }, rules: { shots: false, pace: 'heavy' }, expected: { k: 'sip', n: 12 }, units: 12, text: '12 sips' },
      { drink: { k: 'water' }, rules: { pace: 'heavy', shots: false }, expected: { k: 'water' }, units: 0, text: 'water' },
    ];
    for (const c of cases) {
      const scaled = scaleDrink(c.drink, { ...DEFAULT_RULES, ...c.rules });
      expect(scaled).toEqual(c.expected);
      expect(drinkUnits(scaled)).toBe(c.units);
      expect(drinkText(scaled)).toBe(c.text);
      expect(drinkEmoji(scaled).length).toBeGreaterThan(0);
    }
  });

  it('parseDrink validates untrusted inputs', () => {
    expect(parseDrink({ k: 'sip', n: 4 })).toEqual({ k: 'sip', n: 4 });
    expect(parseDrink({ k: 'shot' })).toEqual({ k: 'shot' });
    expect(parseDrink({ k: 'finish' })).toEqual({ k: 'finish' });
    expect(parseDrink({ k: 'water' })).toEqual({ k: 'water' });
    for (const bad of [null, {}, { k: 'sip', n: 0 }, { k: 'sip', n: 21 }, { k: 'sip', n: 1.5 }, { k: 'chug' }]) {
      expect(parseDrink(bad)).toBeNull();
    }
  });
});

describe('content templating & filtering', () => {
  it('fill substitutes every documented token and leaves unknown tokens untouched', () => {
    expect(TOKENS).toEqual(['a', 'b', 'left', 'right', 'drink', 'all']);
    const names = ['Asha', 'Ben', 'Chen', 'Dee'];
    const out = fill('{a} points at {b}; {left} and {right} drink {drink} with {all}. Keep {unknown}!', {
      names,
      actor: 0,
      target: 2,
      drink: { k: 'sip', n: 3 },
      rules: { ...DEFAULT_RULES, pace: 'heavy' },
    });
    expect(out).toBe('Asha points at Chen; Dee and Ben drink 6 sips with everyone. Keep {unknown}!');
  });

  it('eligible enforces level, minLevel, nope tags, and min players', () => {
    const prompts: Prompt[] = [
      { id: 'p1', level: 1, text: 'Chill' },
      { id: 'p2', level: 2, text: 'Kiss', tags: ['kissing'] },
      { id: 'p3', level: 3, text: 'Big group', min: 5 },
      { id: 'p4', level: 4, text: 'Dirty', tags: ['sexual'] },
    ];
    expect(eligible(prompts, { ...DEFAULT_RULES, level: 4, nope: ['kissing'] }, { level: 3, players: 4 }).map((p) => p.id)).toEqual(['p1']);
    expect(eligible(prompts, { ...DEFAULT_RULES, level: 4, nope: ['kissing'] }, { level: 3, players: 5 }).map((p) => p.id)).toEqual(['p1', 'p3']);
    expect(eligible(prompts, { ...DEFAULT_RULES, level: 2 }, { level: 4, minLevel: 2 }).map((p) => p.id)).toEqual(['p2']);

    const rng = makeRng(7);
    const picked = pickPrompt(rng, prompts, new Set(['p1', 'p2', 'p3']));
    expect(picked?.id).toBe('p4');
    expect(pickPrompt(rng, prompts, ['p1', 'p2', 'p3', 'p4'])).toBeUndefined();
  });
});

describe('tally & TallyTracker', () => {
  it('tracks positive deltas only, ignores duplicates/negatives, and ranks leaderboard', () => {
    const store = memStore();
    resetTally(1000, store);
    const tracker = new TallyTracker(['Asha', 'Ben', 'Chen'], store);

    tracker.update(undefined);
    tracker.update([2, 0, 4]);
    tracker.update([2, 0, 4]); // duplicate -> ignored
    tracker.update([1, 0, 2]); // negative -> ignored
    tracker.update([5, 3, 4]); // +3 for Asha, +3 for Ben

    const rows = leaderboard(store);
    expect(rows.map((r) => [r.name, r.units])).toEqual([
      ['Asha', 5],
      ['Chen', 4],
      ['Ben', 3],
    ]);

    tracker.reset();
    tracker.update([1, 0, 0]);
    expect(leaderboard(store).find((r) => r.name === 'Asha')?.units).toBe(6);

    record('Asha', { k: 'shot' }, store);
    record('Asha', { k: 'water' }, store);
    record('Chen', { k: 'finish' }, store);
    recordUnits('Ben', -5, store); // ignored
    const after = leaderboard(store);
    const asha = after.find((r) => r.name === 'Asha')!;
    expect(asha.units).toBe(10);
    expect(asha.shots).toBe(1);
    expect(asha.waters).toBe(1);
    expect(wastedTitle(0)).toBe('Sober-ish');
    expect(wastedTitle(5)).toBe('Tipsy');
    expect(wastedTitle(10)).toBe('Buzzing');
    expect(wastedTitle(20)).toBe('Merry');
    expect(wastedTitle(30)).toBe('Sloshed');
    expect(wastedTitle(45)).toBe('Legend');
  });
});

describe('playing cards', () => {
  it('newDeck builds 52 unique cards deterministically', () => {
    const d1 = newDeck(makeRng(123));
    const d2 = newDeck(makeRng(123));
    expect(d1).toEqual(d2);
    expect(d1).toHaveLength(52);
    expect(new Set(d1.map((c) => `${c.r}${c.s}`)).size).toBe(52);
    expect(rankName(1)).toBe('A');
    expect(rankName(10)).toBe('10');
    expect(rankName(13)).toBe('K');
    expect(rankWord(12)).toBe('Queen');
    expect(isRed({ r: 1, s: 'H' })).toBe(true);
    expect(isRed({ r: 1, s: 'S' })).toBe(false);
    expect(parseCard({ r: 11, s: 'D' })).toEqual({ r: 11, s: 'D' });
    expect(parseCard({ r: 14, s: 'D' })).toBeNull();
    expect(parseCard({ r: 5, s: 'X' })).toBeNull();
  });
});
