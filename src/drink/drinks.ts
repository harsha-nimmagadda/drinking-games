import { isInt, isObj } from '../games/util';
import { PACES, type NightRules } from './night';

export type Drink =
  | { k: 'sip'; n: number }
  | { k: 'shot' }
  | { k: 'finish' }
  | { k: 'water' };

/** Validate an untrusted Drink object. Never throws. */
export function parseDrink(x: unknown): Drink | null {
  if (!isObj(x) || typeof x.k !== 'string') return null;
  switch (x.k) {
    case 'sip':
      return isInt(x.n, 1, 20) ? { k: 'sip', n: x.n } : null;
    case 'shot':
    case 'finish':
    case 'water':
      return { k: x.k };
    default:
      return null;
  }
}

/**
 * Scale a drink according to the night's pace and shots rule.
 * - sips * pace (round, min 1, max 20)
 * - shots off -> shot = 4 sips, finish = 6 sips (then pace)
 * - water stays water
 */
export function scaleDrink(d: Drink, rules: NightRules): Drink {
  if (d.k === 'water') return { k: 'water' };
  const mult = PACES[rules.pace]?.mult ?? 1;
  if (d.k === 'shot') {
    if (rules.shots) return { k: 'shot' };
    return { k: 'sip', n: Math.max(1, Math.min(20, Math.round(4 * mult))) };
  }
  if (d.k === 'finish') {
    if (rules.shots) return { k: 'finish' };
    return { k: 'sip', n: Math.max(1, Math.min(20, Math.round(6 * mult))) };
  }
  return { k: 'sip', n: Math.max(1, Math.min(20, Math.round(d.n * mult))) };
}

export function drinkText(d: Drink): string {
  switch (d.k) {
    case 'sip':
      return d.n === 1 ? '1 sip' : `${d.n} sips`;
    case 'shot':
      return 'a shot';
    case 'finish':
      return 'finish your drink';
    case 'water':
      return 'water';
  }
}

export function drinkUnits(d: Drink): number {
  switch (d.k) {
    case 'sip':
      return d.n;
    case 'shot':
      return 4;
    case 'finish':
      return 6;
    case 'water':
      return 0;
  }
}

export function drinkEmoji(d: Drink): string {
  switch (d.k) {
    case 'sip':
      return '🍺';
    case 'shot':
      return '🥃';
    case 'finish':
      return '🍾';
    case 'water':
      return '💧';
  }
}
