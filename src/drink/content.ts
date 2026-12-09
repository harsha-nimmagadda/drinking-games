import type { Rng } from '../games/types';
import { drinkText, scaleDrink, type Drink } from './drinks';
import type { Level, NightRules, Tag } from './night';

export interface Prompt {
  /** Stable, unique id per game. */
  id: string;
  level: Level;
  /** Template text (see fill()). */
  text: string;
  tags?: Tag[];
  /** Penalty / drink amount (games define their default when omitted). */
  drink?: Drink;
  /** Needs at least this many players. */
  min?: number;
}

export const TOKENS = ['a', 'b', 'left', 'right', 'drink', 'all'] as const;
export type TemplateToken = (typeof TOKENS)[number];

export interface FillCtx {
  names: readonly string[];
  actor: number;
  target?: number;
  drink?: Drink;
  rules: NightRules;
}

function neighbour(names: readonly string[], actor: number, delta: number): string {
  const n = names.length;
  if (n === 0) return 'someone';
  const idx = (((actor + delta) % n) + n) % n;
  return names[idx] ?? 'someone';
}

function resolveTarget(ctx: FillCtx): string {
  const { names, actor, target } = ctx;
  if (target !== undefined && names[target] !== undefined) return names[target]!;
  if (names.length > 1) return neighbour(names, actor, 1);
  return names[0] ?? 'someone';
}

/**
 * Fill template tokens in `text`. Unknown tokens stay untouched.
 *  - `{a}` actor name
 *  - `{b}` target name (or next player if omitted)
 *  - `{left}` / `{right}` neighbours of the actor in seat order
 *  - `{drink}` scaled drink text
 *  - `{all}` "everyone"
 */
export function fill(text: string, ctx: FillCtx): string {
  return text.replace(/\{([a-zA-Z0-9_:-]+)\}/g, (raw, tok: string) => {
    switch (tok) {
      case 'a':
        return ctx.names[ctx.actor] ?? 'Player';
      case 'b':
        return resolveTarget(ctx);
      case 'left':
        return neighbour(ctx.names, ctx.actor, -1);
      case 'right':
        return neighbour(ctx.names, ctx.actor, 1);
      case 'drink':
        return drinkText(scaleDrink(ctx.drink ?? { k: 'sip', n: 2 }, ctx.rules));
      case 'all':
        return 'everyone';
      default:
        return raw;
    }
  });
}

export interface EligibleOpts {
  level?: Level;
  minLevel?: Level;
  players?: number;
}

/** Filter prompts by max/min level, nope tags, and minimum player count. */
export function eligible<T extends Prompt>(prompts: readonly T[], rules: NightRules, opts?: EligibleOpts): T[] {
  const maxLevel = opts?.level !== undefined ? Math.min(opts.level, rules.level) : rules.level;
  const minLevel = opts?.minLevel ?? 1;
  const nope = new Set(rules.nope);
  return prompts.filter((p) => {
    if (p.level < minLevel || p.level > maxLevel) return false;
    if (p.tags?.some((t) => nope.has(t))) return false;
    if (opts?.players !== undefined && (p.min ?? 1) > opts.players) return false;
    return true;
  });
}

/** Deterministically pick one prompt from `pool` whose id is not in `avoidIds`. */
export function pickPrompt<T extends Prompt>(rng: Rng, pool: readonly T[], avoidIds: ReadonlySet<string> | readonly string[] = []): T | undefined {
  const avoid = avoidIds instanceof Set ? avoidIds : new Set(avoidIds);
  const avail = pool.filter((p) => !avoid.has(p.id));
  if (avail.length === 0) return undefined;
  return avail[rng.int(avail.length)];
}
