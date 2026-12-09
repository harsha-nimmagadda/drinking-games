import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/games/rng';
import { pickDistinct, pickOne } from '../src/content/pick';

describe('content pick helpers', () => {
  it('pickDistinct is deterministic, distinct, and honours avoid', () => {
    const list = ['a', 'b', 'c', 'd', 'e', 'b'];
    const x = pickDistinct(makeRng(7), list, 4, ['c']);
    expect(pickDistinct(makeRng(7), list, 4, ['c'])).toEqual(x);
    expect(new Set(x).size).toBe(4);
    expect(x).not.toContain('c');
    expect(pickDistinct(makeRng(1), list, 10).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(pickDistinct(makeRng(1), list, 3, (s) => s < 'c').every((s) => s >= 'c')).toBe(true);
  });

  it('pickOne returns deterministic items or undefined when empty', () => {
    expect(pickOne(makeRng(1), [])).toBeUndefined();
    expect(['a', 'b', 'c']).toContain(pickOne(makeRng(1), ['a', 'b', 'c']));
  });
});
