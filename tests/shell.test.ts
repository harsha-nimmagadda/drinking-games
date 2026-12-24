import { describe, expect, it } from 'vitest';
import { leaderboard, resetTally, TallyTracker, type TallyStorage } from '../src/drink';
import { seatTokens, thirstiest, withNames } from '../src/games/outcome';
import { GAMES, getGame, loadGame } from '../src/games/registry';
import type { PlayerInfo } from '../src/games/types';
import { MatchRunner } from '../src/shell/runner';

const NAMES = ['Asha', 'Ben', 'Chen', 'Dee'];
const players: PlayerInfo[] = NAMES.map((name, seat) => ({ seat, name, kind: 'human' }));

describe('registry', () => {
  it('lists every game from its meta and loads the full game on demand', async () => {
    expect(GAMES.map((g) => g.id)).toEqual([
      'drink-or-dare', 'never-have-i', 'most-likely', 'ring-of-rules', 'bus-ride', 'spin-sip', 'sip-dice', 'power-hour', 'quick-fire',
    ]);
    for (const meta of GAMES) {
      expect(meta.icon).toContain('<');
      expect(meta.rules.length).toBeGreaterThan(0);
      const game = await loadGame(meta.id);
      expect(game.name).toBe(meta.name);
      expect(getGame(meta.id)).toBe(game);
    }
    await expect(loadGame('nope')).rejects.toThrow();
  });
});

describe('outcomes', () => {
  it('names the thirstiest without calling them the winner', () => {
    const o = thirstiest([3, 9, 9, 1]);
    expect(o.winners).toEqual([]);
    expect(withNames(o.text!, players)).toBe('Thirstiest: Ben & Chen (9 sips)');
    expect(thirstiest([0, 0]).text).toBe('Everyone stayed sober!');
    expect(withNames(seatTokens([0, 1, 7]), players)).toBe('Asha, Ben & Player 8');
  });
});

describe('tally counts', () => {
  it('records shots, finishes and waters as deltas, once', () => {
    const map = new Map<string, string>();
    const store: TallyStorage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
    resetTally(1000, store);
    const t = new TallyTracker(['Asha', 'Ben'], store);
    t.update([4, 0], { shots: [1, 0], waters: [0, 2] });
    t.update([4, 0], { shots: [1, 0], waters: [0, 2] });
    t.reset();
    t.update([4, 0], { shots: [1, 0] });
    const [a, b] = leaderboard(store);
    expect([a!.name, a!.units, a!.shots]).toEqual(['Asha', 8, 2]);
    expect([b!.name, b!.units, b!.waters]).toEqual(['Ben', 0, 2]);
  });
});

/** Online, nobody but the host does anything: skipping must always get the game past an idle player. */
describe('skipping idle players', () => {
  for (const id of ['drink-or-dare', 'never-have-i', 'most-likely', 'ring-of-rules', 'bus-ride', 'spin-sip', 'sip-dice']) {
    it(`${id} never gets stuck on an idle seat`, async () => {
      const game = await loadGame(id);
      const variants: Record<string, unknown>[] =
        id === 'spin-sip' ? [{ mode: 'wheel' }, { mode: 'bottle' }, { mode: 'roulette' }] : id === 'bus-ride' ? [{ liar: false }, { liar: true }] : [{}];
      for (const v of variants) {
        for (let seed = 1; seed <= 5; seed++) {
          let now = 1_000_000;
          const r = new MatchRunner(game, players, { ...game.settings.defaults, ...v }, { manual: true, seed, now: () => now });
          for (let i = 0; i < 250 && !r.over; i++) {
            now += 1000;
            const { toAct, drinks } = r.summary();
            expect(toAct.length).toBeGreaterThan(0);
            if (toAct.includes(0) && toAct.length > 1) {
              // The whole table may act: the host's own tap moves it on.
              const moved = [{ t: 'flip' }, { t: 'next' }, { t: 'claim', yes: i % 2 === 0 }, { t: 'call', on: null }].some((a) => r.submit(0, a)) || r.skip(0);
              expect(moved).toBe(true);
              continue;
            }
            const before = r.state;
            expect(r.skip(toAct[0]!), `skip ${toAct[0]} at step ${i}`).toBe(true);
            expect(r.state).not.toBe(before);
            expect(r.summary().drinks).toEqual(drinks); // nobody drinks for being skipped
            expect(game.engine.parseView(JSON.parse(JSON.stringify(r.view(0))))).not.toBeNull();
          }
          r.stop();
        }
      }
    });
  }

  it('quick-fire moves an idle holder on in the holder mini-games', async () => {
    const game = await loadGame('quick-fire');
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const r = new MatchRunner(game, players, game.settings.defaults, { manual: true, seed, now: () => 1_000_000 });
      expect(r.submit(r.summary().toAct[0]!, { t: 'go' })).toBe(true);
      const { toAct, drinks } = r.summary();
      const phase = (r.state as { phase: string }).phase;
      if (['bomb', 'buzz', 'clash'].includes(phase)) {
        seen.add(phase);
        expect(r.skip(toAct[0]!)).toBe(true);
        expect(r.summary().toAct).not.toEqual(toAct);
        expect(r.summary().drinks).toEqual(drinks);
      }
      r.stop();
    }
    expect([...seen].sort()).toEqual(['bomb', 'buzz', 'clash']);
  });
});
