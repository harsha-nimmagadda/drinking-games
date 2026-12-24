import { guessHint } from '../src/games/bus-ride/text';
import { describe, expect, it } from 'vitest';
import { TAGS, TOKENS, type NightRules, type Tag } from '../src/drink';
import type { Card, Rank, Suit } from '../src/drink/cards';
import game from '../src/games/bus-ride';
import {
  apply,
  BUS_CAP,
  busGuesses,
  chooseRider,
  init,
  judgeBus,
  judgeWarm,
  leave,
  parseAction,
  parseSettings,
  LIMIT_MS,
  parseView,
  privateView,
  publicView,
  pyramidSize,
  rowValue,
  skip,
  summary,
  tick,
  warmGuesses,
  type BusAction,
  type BusSettings,
  type BusState,
} from '../src/games/bus-ride/engine';
import { DARES } from '../src/games/bus-ride/prompts';
import type { PlayerInfo } from '../src/games/types';
import { jsonSize } from '../src/games/util';
import { MatchRunner } from '../src/shell/runner';

const players = (n: number): PlayerInfo[] => Array.from({ length: n }, (_, i) => ({ seat: i, name: `P${i}`, kind: 'human' }));
const T0 = 1_000_000;
const c = (r: number, s: Suit = 'S'): Card => ({ r: r as Rank, s });

const night = (over: Partial<NightRules> = {}): NightRules => ({ level: 3, pace: 'normal', shots: true, nope: [], water: false, ...over });
const mk = (over: Partial<BusSettings> = {}, nightOver: Partial<NightRules> = {}): BusSettings => ({
  busLen: 4,
  liar: false,
  pyramid: 'auto',
  ...over,
  night: night(nightOver),
});

function must(s: BusState, seat: number, a: BusAction): BusState {
  const next = apply(s, seat, a, T0);
  expect(next, `${JSON.stringify(a)} by ${seat} (${s.phase}/${s.sub})`).not.toBeNull();
  return next!;
}

/** Put `cards` on top of the deck so they are dealt in the given order. */
const stack = (s: BusState, ...cards: Card[]): BusState => ({ ...s, deck: [...s.deck, ...cards.reverse()] });

/** Drive the game one step with a simple honest policy. */
function autoStep(s: BusState, flipper = 0): BusState {
  const sum = summary(publicView(s));
  const seat = sum.toAct[0]!;
  if (s.phase === 'warm') {
    if (s.sub === 'guess') return must(s, seat, { t: 'guess', g: warmGuesses(s.round)[s.n % warmGuesses(s.round).length]! as never });
    if (s.sub === 'take') return must(s, seat, { t: 'next' });
    return must(s, seat, { t: 'give', to: (seat + 1) % s.n });
  }
  if (s.phase === 'pyr') {
    if (s.sub === 'take') return must(s, seat, { t: 'next' });
    if (s.sub === 'flip') return must(s, flipper, { t: 'flip' });
    if (s.sub === 'give') return must(s, seat, { t: 'give', to: (seat + 1) % s.n });
    if (s.sub === 'claim') return must(s, seat, { t: 'claim', yes: handHas(s, seat) });
    return must(s, seat, { t: 'call', target: null });
  }
  if (s.sub === 'board') return must(s, seat, { t: 'board' });
  if (s.sub === 'take') return must(s, seat, { t: 'next' });
  return must(s, seat, { t: 'guess', g: busGuesses(s.streak.length)[0]! as never });
}
const toPyr = (s: BusState): BusState => {
  let g = 0;
  while (s.phase === 'warm' && g++ < 200) s = autoStep(s);
  return s;
};
const deckOf = (...dealingOrder: Card[]): Card[] => dealingOrder.slice().reverse();
const handHas = (s: BusState, seat: number) => s.hands[seat]!.some((h) => h.r === s.pyr[s.flipped - 1]!.r);

describe('bus-ride judging', () => {
  it('judges warm-up guesses: colour, higher/lower, inside/outside, suit, ties wrong', () => {
    expect(judgeWarm(1, 'red', [], c(3, 'H'))).toBe(true);
    expect(judgeWarm(1, 'red', [], c(3, 'C'))).toBe(false);
    expect(judgeWarm(1, 'black', [], c(3, 'C'))).toBe(true);
    expect(judgeWarm(2, 'higher', [c(7)], c(8))).toBe(true);
    expect(judgeWarm(2, 'lower', [c(7)], c(8))).toBe(false);
    expect(judgeWarm(2, 'higher', [c(7)], c(7, 'H'))).toBe(false); // equal = wrong
    expect(judgeWarm(2, 'lower', [c(7)], c(7, 'H'))).toBe(false);
    expect(judgeWarm(3, 'inside', [c(4), c(9)], c(6))).toBe(true);
    expect(judgeWarm(3, 'outside', [c(9), c(4)], c(6))).toBe(false);
    expect(judgeWarm(3, 'outside', [c(4), c(9)], c(12))).toBe(true);
    expect(judgeWarm(3, 'inside', [c(4), c(9)], c(4, 'H'))).toBe(false); // equal to an edge
    expect(judgeWarm(3, 'outside', [c(4), c(9)], c(9, 'H'))).toBe(false);
    expect(judgeWarm(3, 'inside', [c(5), c(5, 'H')], c(5, 'D'))).toBe(false);
    expect(judgeWarm(3, 'outside', [c(5), c(5, 'H')], c(6))).toBe(true);
    expect(judgeWarm(3, 'inside', [c(1), c(13)], c(7))).toBe(true); // ace low
    expect(judgeWarm(4, 'D', [], c(2, 'D'))).toBe(true);
    expect(judgeWarm(4, 'S', [], c(2, 'D'))).toBe(false);
  });

  it('judges bus guesses: colour on even steps, higher/lower on odd, ties wrong', () => {
    expect(busGuesses(0)).toEqual(['red', 'black']);
    expect(busGuesses(1)).toEqual(['higher', 'lower']);
    expect(judgeBus(0, 'black', null, c(2, 'C'))).toBe(true);
    expect(judgeBus(1, 'higher', c(5), c(6))).toBe(true);
    expect(judgeBus(1, 'lower', c(5), c(5, 'H'))).toBe(false);
    expect(judgeBus(1, 'higher', c(5), c(5, 'H'))).toBe(false);
    expect(judgeBus(2, 'red', c(5), c(5, 'H'))).toBe(true);
  });

  it('pyramid sizing and row values', () => {
    expect(pyramidSize('auto', 6)).toBe(10);
    expect(pyramidSize('auto', 7)).toBe(15);
    expect(pyramidSize(15, 3)).toBe(15);
    expect(pyramidSize(15, 10)).toBe(10); // not enough cards for 10 hands + 15
    expect(pyramidSize(10, 8)).toBe(10);
    const rows = [4, 3, 2, 1];
    expect([0, 3, 4, 6, 7, 8, 9].map((i) => rowValue(rows, i))).toEqual([1, 1, 2, 2, 3, 3, 4]);
    expect(rowValue([5, 4, 3, 2, 1], 14)).toBe(5);
  });
});

describe('bus-ride warm-up', () => {
  it('deals deterministically for a seed', () => {
    const a = init(players(3), mk(), 77, T0);
    const b = init(players(3), mk(), 77, T0);
    expect(a.deck).toEqual(b.deck);
    expect(a.deck.length).toBe(52);
    const x = toPyr(a);
    const y = toPyr(b);
    expect(x.hands).toEqual(y.hands);
    expect(x.phase).toBe('pyr');
    expect(x.hands.every((h) => h.length === 4)).toBe(true);
  });

  it('wrong guess: pending drink of the round number, settled on next; right guess hands out sips', () => {
    let s = init(players(3), mk(), 1, T0);
    s = stack(s, c(3, 'H'), c(9, 'C'));
    s = must(s, 0, { t: 'guess', g: 'red' }); // right
    expect(s.sub).toBe('give');
    expect(s.owed).toEqual([{ seat: 0, n: 1 }]);
    expect(apply(s, 1, { t: 'give', to: 2 }, T0)).toBeNull(); // not the giver
    expect(apply(s, 0, { t: 'give', to: 0 }, T0)).toBeNull(); // not self
    s = must(s, 0, { t: 'give', to: 2 });
    expect(s.sub).toBe('take');
    expect(s.drinks).toEqual([0, 0, 0]); // nothing counts before they have had it
    expect(apply(s, 0, { t: 'next' }, T0)).toBeNull();
    s = must(s, 2, { t: 'next' });
    expect(s.drinks).toEqual([0, 0, 1]);
    expect(s.turn).toBe(1);
    s = must(s, 1, { t: 'guess', g: 'red' }); // 9 of clubs: wrong
    expect(s.sub).toBe('take');
    expect(s.due).toMatchObject([{ seat: 1, n: 1, why: 'miss', done: null }]);
    expect(apply(s, 0, { t: 'next' }, T0)).toBeNull();
    expect(apply(s, 1, { t: 'guess', g: 'red' }, T0)).toBeNull(); // wrong sub
    s = must(s, 1, { t: 'next' });
    expect(s.drinks).toEqual([0, 1, 1]);
    expect(s.turn).toBe(2);
  });

  it('round 4 wrong costs 4 sips; water swap and dare cost 0; pace scales amounts', () => {
    let s = init(players(2), mk({}, { pace: 'heavy' }), 5, T0);
    expect(s.settings.night.pace).toBe('heavy');
    s = { ...s, round: 4, turn: 0, hands: [[c(2), c(3), c(4)], [c(2), c(3), c(4)]], dealt: [3, 3] };
    s = stack(s, c(5, 'D'), c(5, 'D'));
    const w = must(s, 0, { t: 'guess', g: 'S' });
    expect(w.due[0]!.n).toBe(8); // 4 sips * heavy pace
    expect(must(w, 0, { t: 'next', how: 'drink' }).drinks[0]).toBe(8);
    expect(must(w, 0, { t: 'next', how: 'water' }).drinks[0]).toBe(0);
    expect(apply(w, 0, { t: 'next', how: 'dare' }, T0)).toBeNull(); // level 3: no dare offered
  });

  it('Dirty level offers an optional dare that respects nope tags; level < 4 never does', () => {
    const allTags = TAGS.map((t) => t.id);
    for (let seed = 1; seed <= 60; seed++) {
      const nope: Tag[] = allTags.filter((_, i) => (seed + i) % 3 === 0);
      let s = init(players(3), mk({}, { level: 4, nope }), seed, T0);
      s = stack(s, c(5, 'C'));
      s = must(s, 0, { t: 'guess', g: 'red' });
      const d = s.due[0]!.dare;
      if (d) {
        const p = DARES.find((x) => x.id === d)!;
        for (const tag of p.tags ?? []) expect(nope.includes(tag)).toBe(false);
        const after = must(s, 0, { t: 'next', how: 'dare' });
        expect(after.drinks[0]).toBe(0);
      }
    }
    let s = init(players(3), mk({}, { level: 3 }), 3, T0);
    s = must(stack(s, c(5, 'C')), 0, { t: 'guess', g: 'red' });
    expect(s.due[0]!.dare).toBeNull();
    // everything nope'd -> no dare
    const s2 = must(stack(init(players(3), mk({}, { level: 4, nope: allTags }), 3, T0), c(5, 'C')), 0, { t: 'guess', g: 'red' });
    expect(s2.due[0]!.dare === null || !DARES.find((x) => x.id === s2.due[0]!.dare)!.tags?.length).toBe(true);
  });
});

describe('bus-ride pyramid', () => {
  const pyrState = (n: number, hands: Card[][], pyr: Card[], over: Partial<BusState> = {}): BusState => ({
    ...init(players(n), mk(), 9, T0),
    phase: 'pyr',
    sub: 'flip',
    hands,
    dealt: hands.map((h) => h.length),
    pyr,
    flipped: 0,
    ...over,
  });

  it('matching hand cards hand out row value per card, the cards are played, targets drink', () => {
    const pyr = [c(7), c(1), c(2), c(3), c(4), c(5), c(6), c(8), c(9), c(10)];
    let s = pyrState(3, [[c(7, 'H'), c(7, 'C'), c(2)], [c(7, 'D'), c(4)], [c(9)]], pyr);
    s = must(s, 2, { t: 'flip' });
    expect(s.flipped).toBe(1);
    expect(s.owed).toEqual([
      { seat: 0, n: 2 },
      { seat: 1, n: 1 },
    ]);
    expect(s.hands.map((h) => h.length)).toEqual([1, 1, 1]);
    expect(apply(s, 1, { t: 'give', to: 0 }, T0)).toBeNull(); // seat 0 first
    s = must(s, 0, { t: 'give', to: 2 });
    expect(s.sub).toBe('give'); // hand-outs first, then everybody drinks together
    s = must(s, 1, { t: 'give', to: 0 });
    expect(summary(publicView(s)).toAct).toEqual([2, 0]);
    s = must(s, 0, { t: 'next' });
    expect(s.sub).toBe('take');
    s = must(s, 2, { t: 'next' });
    expect(s.drinks).toEqual([1, 0, 2]);
    expect(s.sub).toBe('flip');
  });

  it('flips from the bottom row up; second-row cards are worth 2 each', () => {
    const pyr = [c(11), c(12), c(13), c(1), c(5), c(6), c(7), c(8), c(9), c(10)];
    let s = pyrState(2, [[c(5, 'H')], [c(1, 'H'), c(1, 'D')]], pyr, { flipped: 3 });
    s = must(s, 0, { t: 'flip' }); // idx 3: ace, row 1 (value 1)? rows 4,3,2,1 -> idx 3 is bottom row
    expect(s.owed).toEqual([{ seat: 1, n: 2 }]);
    s = must(s, 1, { t: 'give', to: 0 });
    s = must(s, 0, { t: 'next' });
    s = must(s, 0, { t: 'flip' }); // idx 4: 5 -> row 2 (value 2)
    expect(s.owed).toEqual([{ seat: 0, n: 2 }]);
  });

  it('no matches: nothing owed; after the last card the bus starts', () => {
    const pyr = Array.from({ length: 10 }, (_, i) => c(i + 1));
    let s = pyrState(2, [[c(13)], [c(12)]], pyr, { flipped: 9, drinks: [1, 5] });
    s = must(s, 0, { t: 'flip' });
    expect(s.phase).toBe('bus');
    expect(s.rider).toBe(1);
    expect(s.sub).toBe('board');
    s = must(s, 0, { t: 'board' });
    expect(s.sub).toBe('guess');
  });

  it('rider = most drinks; ties: most cards; then random but deterministic', () => {
    const base = init(players(4), mk(), 4, T0);
    const s = (drinks: number[], hands: number[]): BusState => ({
      ...base,
      drinks,
      hands: hands.map((k) => Array.from({ length: k }, () => c(2))),
    });
    expect(chooseRider(s([3, 7, 5, 1], [1, 1, 1, 1]))).toBe(1);
    expect(chooseRider(s([5, 7, 7, 1], [1, 2, 3, 4]))).toBe(2);
    const t = s([4, 4, 4, 4], [2, 2, 2, 2]);
    const r1 = chooseRider(t);
    expect(chooseRider(t)).toBe(r1);
    const picks = new Set<number>();
    for (let seed = 1; seed < 40; seed++) picks.add(chooseRider({ ...t, rng: seed * 31 }));
    expect(picks.size).toBeGreaterThan(1);
    // a seat that left is never the rider
    expect(chooseRider({ ...s([9, 7, 5, 1], [1, 1, 1, 1]), gone: [true, false, false, false] })).toBe(1);
  });
});

describe('bus-ride the bus', () => {
  const busState = (deck: Card[], over: Partial<BusState> = {}): BusState => ({
    ...init(players(3), mk({ busLen: 3 }), 11, T0),
    phase: 'bus',
    sub: 'guess',
    rider: 1,
    deck,
    ...over,
  });

  it('needs N right in a row; a miss drinks cards-so-far and resets; only the rider acts', () => {
    let s = busState(deckOf(c(3, 'S'), c(6, 'S'), c(8, 'H')));
    expect(apply(s, 0, { t: 'guess', g: 'red' }, T0)).toBeNull();
    expect(apply(s, 1, { t: 'guess', g: 'higher' }, T0)).toBeNull(); // step 0 wants a colour
    s = must(s, 1, { t: 'guess', g: 'black' }); // 3S ok
    expect(s.streak.length).toBe(1);
    s = must(s, 1, { t: 'guess', g: 'higher' }); // 6S higher than 3 ok
    expect(s.streak.length).toBe(2);
    s = must(s, 1, { t: 'guess', g: 'red' }); // 8H ok -> 3 in a row: off the bus
    expect(s.phase).toBe('over');
    expect(s.endReason).toBe('bus');
    expect(s.drinks).toEqual([0, 0, 0]);

    // miss at step 3 after three correct: drinks 4 sips (cards flipped so far in the streak), streak resets
    let n = busState(deckOf(c(2, 'S'), c(3, 'S'), c(5, 'S'), c(4, 'D')), { need: 4 });
    n = must(n, 1, { t: 'guess', g: 'black' }); // 2S ok
    n = must(n, 1, { t: 'guess', g: 'higher' }); // 3S ok
    n = must(n, 1, { t: 'guess', g: 'black' }); // 5S ok
    n = must(n, 1, { t: 'guess', g: 'higher' }); // 4D is lower: miss, 4 cards flipped
    expect(n.sub).toBe('take');
    expect(n.due).toMatchObject([{ seat: 1, n: 4 }]);
    expect(n.streak).toEqual([]);
    expect(apply(n, 1, { t: 'guess', g: 'red' }, T0)).toBeNull(); // must settle first
    n = must(n, 1, { t: 'next' });
    expect(n.drinks[1]).toBe(4);
    expect(n.sub).toBe('guess');
    expect(n.phase).toBe('bus');
    expect(n.flips).toBe(4);
  });

  it('a tie on higher/lower is a miss; a first-card miss costs 1 sip', () => {
    let s = busState(deckOf(c(2, 'C'), c(5, 'S'), c(5, 'H')));
    s = must(s, 1, { t: 'guess', g: 'red' }); // 2C: miss
    expect(s.due[0]!.n).toBe(1);
    s = must(s, 1, { t: 'next' });
    s = must(s, 1, { t: 'guess', g: 'black' }); // 5S ok
    s = must(s, 1, { t: 'guess', g: 'higher' }); // 5H equal: miss, 2 cards -> 2 sips
    expect(s.due[0]!.n).toBe(2);
  });

  it('caps the ride at 30 flips and the bus breaks down', () => {
    const lose = [c(2, 'S')];
    let s = busState(Array.from({ length: 40 }, () => lose[0]!), { need: 5 }); // always a black 2
    let guard = 0;
    while (s.phase === 'bus' && guard++ < 200) {
      if (s.sub === 'take') s = must(s, 1, { t: 'next' });
      else s = must(s, 1, { t: 'guess', g: 'red' }); // always wrong
    }
    expect(s.phase).toBe('over');
    expect(s.endReason).toBe('breakdown');
    expect(s.flips).toBe(BUS_CAP);
    expect(s.drinks[1]).toBe(BUS_CAP);
  });

  it('keeps going when the deck runs dry (reshuffles)', () => {
    let s = busState([c(2, 'S')]);
    s = must(s, 1, { t: 'guess', g: 'black' });
    const t = must(s, 1, { t: 'guess', g: 'higher' });
    expect(t.deck.length).toBe(51);
  });
});

describe('bus-ride liar mode', () => {
  const liarSettings = mk({ liar: true });

  it('is online only: pass & play ignores the toggle and keeps hands public', () => {
    const pass = init(players(3), liarSettings, 3, T0, 'pass');
    expect(pass.liar).toBe(false);
    const online = init(players(3), liarSettings, 3, T0, 'online');
    expect(online.liar).toBe(true);
    expect(game.hiddenInfo).toBe(false);
  });

  it('redacts hands in the pyramid and the bus; priv shows only your own hand; all revealed at the end', () => {
    let s = init(players(3), liarSettings, 21, T0, 'online');
    s = toPyr(s);
    expect(s.phase).toBe('pyr');
    const pub = publicView(s);
    expect(pub.hands.every((h) => h.length === 4 && h.every((x) => x === null))).toBe(true);
    expect(JSON.stringify(pub)).not.toContain(JSON.stringify(s.hands[0]![0]));
    const priv = privateView(s, 1)!;
    expect(priv.hand).toEqual(s.hands[1]);
    expect(parseView(JSON.parse(JSON.stringify({ pub, priv })))).not.toBeNull();
    // warm-up phase is public
    const w = init(players(3), liarSettings, 21, T0, 'online');
    expect(privateView(w, 0)).toBeNull();
    // honest mode: no priv
    let h = init(players(3), mk(), 21, T0, 'online');
    h = toPyr(h);
    expect(privateView(h, 0)).toBeNull();
    expect(publicView(h).hands[0]!.every((x) => x !== null)).toBe(true);
    // end of game reveals
    const ended = { ...s, phase: 'over' as const, endReason: 'bus' as const };
    expect(publicView(ended).hands[0]).toEqual(s.hands[0]);
  });

  it('claims -> calls: false claim called drinks double, wrong call drinks double, uncalled bluff hands out', () => {
    const base = init(players(4), liarSettings, 5, T0, 'online');
    // pyramid card 0 = a 7 (value 1). seat0 truly has a 7, seat1 bluffs, seat2 bluffs, seat3 passes.
    let s: BusState = {
      ...base,
      phase: 'pyr',
      sub: 'flip',
      hands: [[c(7, 'H')], [c(2)], [c(3)], [c(4)]],
      dealt: [1, 1, 1, 1],
      pyr: [c(7), c(1), c(1), c(1), c(1), c(1), c(1), c(1), c(1), c(1)],
    };
    s = must(s, 3, { t: 'flip' });
    expect(s.sub).toBe('claim');
    expect(publicView(s).pyr[0]).toEqual(c(7));
    expect(apply(s, 0, { t: 'call', target: 1 }, T0)).toBeNull(); // not in call stage
    s = must(s, 0, { t: 'claim', yes: true });
    expect(apply(s, 0, { t: 'claim', yes: true }, T0)).toBeNull(); // only once
    s = must(s, 1, { t: 'claim', yes: true });
    s = must(s, 2, { t: 'claim', yes: true });
    s = must(s, 3, { t: 'claim', yes: false });
    expect(s.sub).toBe('call');
    expect(apply(s, 3, { t: 'call', target: 3 }, T0)).toBeNull();
    s = must(s, 0, { t: 'call', target: 1 }); // right: seat1 lies
    s = must(s, 1, { t: 'call', target: 0 }); // wrong: seat0 told the truth
    s = must(s, 2, { t: 'call', target: null });
    s = must(s, 3, { t: 'call', target: 2 }); // wrong? seat2 lies, so right
    // seat1 lied & was called -> double (2). seat2 lied & called by 3 -> 2. seat1 called seat0 (truthful) -> 2 more.
    expect(s.due.map((d) => [d.seat, d.n, d.why])).toEqual([
      [1, 2, 'doubt'],
      [1, 2, 'lie'],
      [2, 2, 'lie'],
    ]);
    expect(s.reveals.map((r) => [r.seat, r.truth])).toEqual([
      [0, true],
      [1, false],
      [2, false],
    ]);
    // seat 0 (truthful) hands out 1 sip and the card is played
    expect(s.sub).toBe('give');
    expect(s.owed).toEqual([{ seat: 0, n: 1 }]);
    expect(s.hands[0]).toEqual([]);
    s = must(s, 0, { t: 'give', to: 3 });
    for (const i of [1, 2, 3]) s = must(s, i, { t: 'next' });
    expect(s.drinks).toEqual([0, 4, 2, 1]);
    expect(s.sub).toBe('flip');
  });

  it('an uncalled bluff gets away with handing out sips; nobody claiming skips ahead', () => {
    const base = init(players(3), liarSettings, 5, T0, 'online');
    let s: BusState = { ...base, phase: 'pyr', sub: 'flip', hands: [[c(2)], [c(3)], [c(4)]], dealt: [1, 1, 1], pyr: Array.from({ length: 10 }, () => c(9)) };
    let t = must(s, 0, { t: 'flip' });
    for (const i of [0, 1, 2]) t = must(t, i, { t: 'claim', yes: false });
    expect(t.sub).toBe('flip');
    expect(t.flipped).toBe(1);
    t = must(s, 0, { t: 'flip' });
    t = must(t, 0, { t: 'claim', yes: true });
    t = must(t, 1, { t: 'claim', yes: false });
    t = must(t, 2, { t: 'claim', yes: false });
    expect(apply(t, 0, { t: 'call', target: null }, T0)).toBeNull(); // the only claimer has nobody to doubt
    for (const i of [1, 2]) t = must(t, i, { t: 'call', target: null });
    expect(t.owed).toEqual([{ seat: 0, n: 1 }]);
    expect(t.hands[0]).toEqual([c(2)]); // bluff keeps its card
    s = t;
  });

  it('claims are rejected in honest mode', () => {
    let s = init(players(2), mk(), 5, T0, 'online');
    s = toPyr(s);
    expect(s.sub).toBe('flip');
    expect(apply(s, 0, { t: 'claim', yes: true }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'call', target: 1 }, T0)).toBeNull();
  });
});

describe('bus-ride robustness', () => {
  it('rejects illegal actions', () => {
    const s = init(players(3), mk(), 2, T0);
    expect(apply(s, 1, { t: 'guess', g: 'red' }, T0)).toBeNull(); // not your turn
    expect(apply(s, 0, { t: 'guess', g: 'higher' }, T0)).toBeNull(); // wrong guess for round 1
    expect(apply(s, 0, { t: 'flip' }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'give', to: 1 }, T0)).toBeNull();
    expect(apply(s, 0, { t: 'next' }, T0)).toBeNull();
    expect(apply(s, 7, { t: 'guess', g: 'red' }, T0)).toBeNull();
    expect(apply(s, -1, { t: 'guess', g: 'red' }, T0)).toBeNull();
    const o = { ...s, phase: 'over' as const };
    expect(apply(o, 0, { t: 'guess', g: 'red' }, T0)).toBeNull();
    // does not mutate
    const frozen = JSON.stringify(s);
    apply(s, 0, { t: 'guess', g: 'red' }, T0);
    expect(JSON.stringify(s)).toBe(frozen);
  });

  it('parseAction / parseSettings / parseView reject garbage', () => {
    for (const bad of [null, 5, {}, { t: 'x' }, { t: 'guess' }, { t: 'guess', g: 'purple' }, { t: 'give', to: 'a' }, { t: 'give', to: 99 }, { t: 'next', how: 'beer' }, { t: 'claim' }, { t: 'call', target: 'x' }]) {
      expect(parseAction(bad)).toBeNull();
    }
    expect(parseAction({ t: 'guess', g: 'S' })).toEqual({ t: 'guess', g: 'S' });
    expect(parseAction({ t: 'call', target: null })).toEqual({ t: 'call', target: null });
    expect(parseAction({ t: 'next' })).toEqual({ t: 'next' });
    expect(jsonSize(parseAction({ t: 'guess', g: 'red' }))).toBeLessThan(4096);

    expect(parseSettings(null).busLen).toBe(4);
    expect(parseSettings({ busLen: 9, pyramid: 'x', liar: 'yes' })).toMatchObject({ busLen: 4, pyramid: 'auto', liar: false });
    expect(parseSettings({ busLen: 5, pyramid: 15, liar: true })).toMatchObject({ busLen: 5, pyramid: 15, liar: true });

    let s = init(players(3), mk(), 6, T0);
    s = autoStep(s);
    const good = JSON.parse(JSON.stringify({ pub: publicView(s), priv: privateView(s, 0) }));
    expect(parseView(good)).toEqual(good);
    const bad = (fn: (v: any) => void) => {
      const v = structuredClone(good);
      fn(v);
      expect(parseView(v)).toBeNull();
    };
    bad((v) => (v.pub.n = 1));
    bad((v) => (v.pub.phase = 'nope'));
    bad((v) => (v.pub.hands = [])); 
    bad((v) => (v.pub.hands[0][0] = null)); // hidden cards only in liar mode
    bad((v) => (v.pub.hands[0][0] = { r: 99, s: 'S' }));
    bad((v) => (v.pub.drinks = [1]));
    bad((v) => (v.pub.rows = [3, 3]));
    bad((v) => (v.priv = { hand: [], claim: null, call: null })); // secrets only in liar mode
    bad((v) => (v.pub.due = [{ seat: 0, n: 1 }]));
    bad((v) => (v.pub.waters = null));
    bad((v) => (v.pub.marks = [[1], [], []]));
    bad((v) => (v.pub.last = { k: 'guess' }));
    expect(parseView(null)).toBeNull();
    expect(parseView({ pub: 5, priv: null })).toBeNull();
  });

  it('leave(): skips the vanished player, never stalls, ends when too few remain', () => {
    let s = init(players(3), mk(), 8, T0);
    const a = leave(s, 0, T0)!; // seat 0 is on turn
    expect(a.gone[0]).toBe(true);
    expect(a.turn).toBe(1);
    expect(leave(a, 0, T0)).toBeNull();
    // finishes the whole match with a player missing from the start
    let g = a;
    let guard = 0;
    while (g.phase !== 'over' && guard++ < 500) g = autoStep(g, 1);
    expect(g.phase).toBe('over');
    expect(g.drinks[0]).toBe(0);
    expect(g.rider).not.toBe(0);
    // giver leaves mid hand-out
    let t = stack(init(players(3), mk(), 1, T0), c(3, 'H'));
    t = must(t, 0, { t: 'guess', g: 'red' });
    const after = leave(t, 0, T0)!;
    expect(after.sub).toBe('guess');
    expect(after.turn).toBe(1);
    // fewer than 2 live
    const two = leave(init(players(2), mk(), 1, T0), 1, T0)!;
    expect(two.phase).toBe('over');
    expect(summary(publicView(two)).outcome).not.toBeNull();
    // rider leaves
    let b = init(players(3), mk(), 1, T0);
    b = { ...b, phase: 'bus', sub: 'guess', rider: 2 };
    expect(leave(b, 2, T0)!.phase).toBe('over');
    expect(leave(b, 1, T0)!.phase).toBe('bus');
    // someone leaves during the liar stage: the stage still completes
    let l = init(players(3), mk({ liar: true }), 4, T0, 'online');
    l = { ...l, phase: 'pyr', sub: 'flip', hands: [[c(2)], [c(3)], [c(4)]], dealt: [1, 1, 1], pyr: Array.from({ length: 10 }, () => c(5)) };
    l = must(l, 0, { t: 'flip' });
    l = must(l, 0, { t: 'claim', yes: false });
    l = must(l, 1, { t: 'claim', yes: false });
    const done = leave(l, 2, T0)!;
    expect(done.sub).toBe('flip');
  });

  it('flags & size budgets at 10 players', () => {
    expect(game.id).toBe('bus-ride');
    expect(game.order).toBe(50);
    expect(game.minPlayers).toBe(2);
    expect(game.maxPlayers).toBe(10);
    expect(game.passAndPlay).toBe(true);
    expect(game.hiddenInfo).toBe(false);
    let s = init(players(10), mk({ liar: true, busLen: 5 }), 99, T0, 'online');
    let worst = 0;
    let worstPriv = 0;
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 600) {
      worst = Math.max(worst, jsonSize(publicView(s)));
      worstPriv = Math.max(worstPriv, jsonSize(privateView(s, 3)));
      s = autoStep(s);
    }
    expect(worst).toBeLessThanOrEqual(24 * 1024);
    expect(worstPriv).toBeLessThanOrEqual(4 * 1024);
  });

  it('dares have unique ids, known tokens, valid tags', () => {
    const ids = DARES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(DARES.filter((p) => p.level === 4).length).toBeGreaterThanOrEqual(40);
    const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
    expect(new Set(DARES.map((p) => norm(p.text))).size).toBe(DARES.length);
    const tags = new Set<string>(TAGS.map((t) => t.id));
    const tokens = new Set<string>(TOKENS);
    for (const p of DARES) {
      expect(p.level).toBe(4);
      for (const t of p.tags ?? []) expect(tags.has(t)).toBe(true);
      for (const m of p.text.matchAll(/\{([^}]+)\}/g)) expect(tokens.has(m[1]!)).toBe(true);
    }
  });
});

describe('bus-ride rule fixes', () => {
  const liar = (n: number, hands: Card[][], pyr: Card = c(7)): BusState => ({
    ...init(players(n), mk({ liar: true }), 5, T0, 'online'),
    phase: 'pyr',
    sub: 'flip',
    hands,
    dealt: hands.map((h) => h.length),
    pyr: [pyr, ...Array.from({ length: 9 }, () => c(1))],
  });

  it('a drink handed to you can be water: it counts as water, not as sips', () => {
    let s = stack(init(players(3), mk(), 1, T0), c(3, 'H'));
    s = must(s, 0, { t: 'guess', g: 'red' });
    s = must(s, 0, { t: 'give', to: 2 });
    s = must(s, 2, { t: 'next', how: 'water' });
    expect(s.drinks).toEqual([0, 0, 0]);
    const sum = summary(publicView(s));
    expect(sum.counts).toEqual({ shots: [0, 0, 0], finishes: [0, 0, 0], waters: [0, 0, 1] });
    expect(s.gave).toEqual([1, 0, 0]);
    // the penalty for losing in liar mode too
    let l = liar(3, [[c(2)], [c(3)], [c(4)]]);
    l = must(l, 0, { t: 'flip' });
    l = must(l, 0, { t: 'claim', yes: true });
    l = must(l, 1, { t: 'claim', yes: false });
    l = must(l, 2, { t: 'claim', yes: false });
    l = must(l, 1, { t: 'call', target: 0 });
    l = must(l, 2, { t: 'call', target: null });
    expect(l.due).toMatchObject([{ seat: 0, why: 'lie', n: 2 }]);
    l = must(l, 0, { t: 'next', how: 'water' });
    expect(l.drinks[0]).toBe(0);
    expect(l.waters[0]).toBe(1);
  });

  it('liar mode never waits forever: the host answers for idle players when time is up', () => {
    let s = liar(3, [[c(7, 'H')], [c(3)], [c(4)]]);
    s = must(s, 0, { t: 'flip' });
    expect(publicView(s)).toMatchObject({ limitMs: LIMIT_MS.claim, timer: 1 });
    s = must(s, 0, { t: 'claim', yes: true });
    expect(tick(s, T0 + LIMIT_MS.claim! - 1)).toBeNull();
    let at = T0 + LIMIT_MS.claim!;
    s = tick(s, at)!;
    expect(s.sub).toBe('call');
    expect(s.claims).toEqual([true, false, false]);
    expect(publicView(s).timer).toBe(2);
    at += LIMIT_MS.call!;
    s = tick(s, at)!;
    expect(s.sub).toBe('give');
    expect(publicView(s).timer).toBeNull();
    s = apply(s, 0, { t: 'give', to: 1 }, at)!;
    expect(s.sub).toBe('take');
    s = tick(s, at + LIMIT_MS.take!)!;
    expect(s.sub).toBe('flip');
    expect(s.drinks).toEqual([0, 1, 0]);
    // one phone: no clock
    let p = stack(init(players(3), mk(), 1, T0, 'pass'), c(3, 'C'));
    p = must(p, 0, { t: 'guess', g: 'red' });
    expect(tick(p, T0 + 9e9)).toBeNull();
  });

  it('skip covers every stage that waits for somebody, and nobody drinks for it', () => {
    let s = init(players(3), mk({ liar: true }), 8, T0, 'online');
    // Skipping every single warm-up turn still deals four cards each, so later rounds can compare.
    for (let i = 0; i < 12; i++) {
      expect(skip(s, (s.turn + 1) % 3, T0)).toBeNull();
      s = skip(s, s.turn, T0)!;
    }
    expect(s.phase).toBe('pyr');
    expect(s.hands.map((h) => h.length)).toEqual([4, 4, 4]);
    expect(s.drinks).toEqual([0, 0, 0]);
    // whatever stage a real match is in, skipping the people it waits for always gets on with it
    for (const isLiar of [false, true]) {
      for (let seed = 1; seed <= 12; seed++) {
        let g = init(players(4), mk({ liar: isLiar }), seed, T0, 'online');
        const seen = new Set<string>();
        for (let i = 0; i < 400 && g.phase !== 'over'; i++) {
          const before = g;
          if (g.sub !== 'flip' && g.sub !== 'board') {
            seen.add(g.sub);
            let k = g;
            for (const seat of summary(publicView(g)).toAct) k = skip(k, seat, T0) ?? k;
            expect(k === g || (k.sub === g.sub && k.phase === g.phase && k.turn === g.turn && k.owed.length === g.owed.length && g.sub !== 'guess'), g.sub).toBe(false);
            expect(k.drinks).toEqual(g.drinks);
          }
          g = autoStep(before);
        }
        expect(seen.has('guess') && seen.has('take')).toBe(true);
      }
    }
  });

  it('skip never crashes round 2 after a skipped round 1', () => {
    let s = init(players(2), mk(), 4, T0, 'online');
    s = skip(s, 0, T0)!;
    s = skip(s, 1, T0)!;
    expect(apply(s, 0, { t: 'guess', g: 'higher' }, T0)).not.toBeNull();
  });

  it('liar mode leaks nothing before the reveal', () => {
    const honest = [[c(7, 'H'), c(7, 'C'), c(2)], [c(3)], [c(4)]];
    const bluff = [[c(9, 'H'), c(9, 'C'), c(2)], [c(3)], [c(4)]];
    const views = (hands: Card[][]) => {
      const out: unknown[] = [];
      let s = liar(3, hands);
      const look = () => out.push(publicView(s), privateView(s, 1), privateView(s, 2));
      s = must(s, 1, { t: 'flip' });
      s = must(s, 0, { t: 'claim', yes: true });
      expect(publicView(s).claims).toEqual([null, null, null]); // the answer stays hidden until everyone has answered
      expect(publicView(s).decided).toEqual([true, false, false]);
      look();
      s = must(s, 1, { t: 'claim', yes: false });
      s = must(s, 2, { t: 'claim', yes: false });
      look();
      s = must(s, 1, { t: 'call', target: null });
      expect(publicView(s).calls).toEqual([null, null, null]);
      s = must(s, 2, { t: 'call', target: null });
      look();
      s = must(s, 0, { t: 'give', to: 1 });
      look();
      s = must(s, 1, { t: 'next' });
      look();
      return { out, s };
    };
    const a = views(honest);
    const b = views(bluff);
    // Nobody doubted the claim, so the table sees exactly the same whether it was true or not.
    expect(JSON.stringify(a.out)).toBe(JSON.stringify(b.out));
    expect(a.s.bluffs).toEqual([0, 0, 0]);
    expect(b.s.bluffs).toEqual([1, 0, 0]);
    expect(publicView(b.s).bluffs).toEqual([0, 0, 0]);
    expect(a.s.hands[0]).toHaveLength(2); // one card was played
    expect(b.s.hands[0]).toHaveLength(3);
  });

  it('the undrawn deck, the seed and face-down pyramid cards never leave the host', () => {
    let s = init(players(4), mk(), 31, T0, 'online');
    for (let i = 0; i < 300 && s.phase !== 'over'; i++) {
      const pub = publicView(s) as unknown as Record<string, unknown>;
      expect(pub.deck).toBeUndefined();
      expect(pub.rng).toBeUndefined();
      expect(pub.settings).toBeUndefined();
      expect((pub.pyr as unknown[]).slice(s.flipped).every((x) => x === null)).toBe(true);
      expect(privateView(s, 0)).toBeNull();
      s = autoStep(s);
    }
    expect(s.phase).toBe('over');
  });

  it('a player who leaves is never drunk for, doubted or handed anything', () => {
    // the target of a pending gift leaves
    let s = stack(init(players(3), mk(), 1, T0), c(3, 'H'));
    s = must(s, 0, { t: 'guess', g: 'red' });
    expect(apply(leave(s, 2, T0)!, 0, { t: 'give', to: 2 }, T0)).toBeNull();
    s = must(s, 0, { t: 'give', to: 2 });
    const a = leave(s, 2, T0)!;
    expect(a.sub).toBe('guess');
    expect(a.drinks[2]).toBe(0);
    // the only claimer leaves while the others decide
    let l = liar(3, [[c(2)], [c(3)], [c(4)]]);
    l = must(l, 0, { t: 'flip' });
    l = must(l, 0, { t: 'claim', yes: true });
    l = must(l, 1, { t: 'claim', yes: false });
    l = must(l, 2, { t: 'claim', yes: false });
    l = must(l, 1, { t: 'call', target: 0 });
    const b = leave(l, 0, T0)!;
    expect(b.sub).toBe('flip');
    expect(b.due).toEqual([]);
  });

  it('End stops the game in any phase and says so', () => {
    expect(parseAction({ t: 'end' })).toEqual({ t: 'end' });
    let s = init(players(3), mk(), 3, T0);
    for (let i = 0; i < 300 && s.phase !== 'over'; i++) {
      const e = must(s, 1, { t: 'end' });
      expect(e.endReason).toBe('ended');
      const v = JSON.parse(JSON.stringify({ pub: publicView(e), priv: null }));
      expect(parseView(v)).toEqual(v);
      expect(summary(publicView(e)).outcome!.winners).toEqual([]);
      s = autoStep(s);
    }
  });
});

describe('bus-ride full matches (MatchRunner)', () => {
  for (const [n, liar, mode] of [
    [2, false, 'pass'],
    [5, false, 'pass'],
    [10, false, 'pass'],
    [5, true, 'online'],
  ] as const) {
    it(`plays a full match with ${n} players (liar ${liar}, ${mode})`, () => {
      const r = new MatchRunner(game, players(n), mk({ liar, busLen: 3 }, { level: 4 }), { manual: true, now: () => T0, seed: n * 13 + 1, mode });
      let guard = 0;
      while (!r.over && guard++ < 1500) {
        const s = r.state as BusState;
        expect(parseView(JSON.parse(JSON.stringify(r.view(s.turn))))).not.toBeNull();
        const sum = r.summary();
        const seat = sum.toAct[0]!;
        let a: BusAction;
        if (s.phase === 'warm') {
          if (s.sub === 'guess') a = { t: 'guess', g: warmGuesses(s.round)[guard % warmGuesses(s.round).length]! as never };
          else if (s.sub === 'take') a = { t: 'next', how: s.due[0]!.dare && guard % 3 === 0 ? 'dare' : 'drink' };
          else a = { t: 'give', to: (seat + 1) % n };
        } else if (s.phase === 'pyr') {
          if (s.sub === 'flip') a = { t: 'flip' };
          else if (s.sub === 'take') a = { t: 'next', how: guard % 5 === 0 ? 'water' : 'drink' };
          else if (s.sub === 'give') a = { t: 'give', to: (seat + 1) % n };
          else if (s.sub === 'claim') a = { t: 'claim', yes: guard % 2 === 0 };
          else a = { t: 'call', target: s.claims.findIndex((v, i) => v === true && i !== seat) >= 0 && guard % 2 ? s.claims.findIndex((v, i) => v === true && i !== seat) : null };
        } else if (s.sub === 'board') a = { t: 'board' };
        else if (s.sub === 'take') a = { t: 'next' };
        else a = { t: 'guess', g: busGuesses(s.streak.length)[guard % 2]! as never };
        expect(r.submit(seat, a), JSON.stringify(a)).toBe(true);
      }
      expect(r.over).toBe(true);
      const sum = r.summary();
      expect(sum.outcome).not.toBeNull();
      expect(sum.drinks?.length).toBe(n);
      expect(sum.drinks!.some((d) => d > 0)).toBe(true);
      r.stop();
    });
  }
});

describe('bus-ride guess hints', () => {
  const c = (r: number) => ({ id: r, r, s: 'S' }) as unknown as Parameters<typeof guessHint>[1][number];
  it('says when a guess cannot win', () => {
    expect(guessHint('inside', [c(5), c(6)])).toBe('no card fits');
    expect(guessHint('inside', [c(11), c(11)])).toBe('no card fits');
    expect(guessHint('outside', [c(1), c(13)])).toBe('no card fits');
    expect(guessHint('higher', [c(13)])).toBe('no card fits');
    expect(guessHint('lower', [c(1)])).toBe('no card fits');
  });
  it('names the cards otherwise', () => {
    expect(guessHint('inside', [c(3), c(11)])).toBe('between 3 and J');
    expect(guessHint('outside', [c(11), c(3)])).toBe('under 3 or over J');
    expect(guessHint('outside', [c(1), c(8)])).toBe('over 8');
    expect(guessHint('higher', [c(1)])).toBe('than A (low)');
  });
});
