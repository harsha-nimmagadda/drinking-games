import { eligible } from '../../drink/content';
import type { Drink } from '../../drink/drinks';
import type { Level, NightRules, Tag } from '../../drink/night';
import type { Rng } from '../types';

export type Preset = 'classic' | 'wild';

/** What a rule needs from the table once its card is drawn. */
export type RuleKind =
  | 'cascade' // everyone drinks, starting with the drawer
  | 'target' // drawer picks someone, they drink
  | 'self' // drawer drinks
  | 'loser' // "Who lost?": the group picks the loser, they drink
  | 'thumb' // drawer becomes Thumb Boss
  | 'quiz' // drawer becomes Quiz Master
  | 'mate' // drawer picks a drinking mate
  | 'rule' // drawer types a house rule
  | 'pour' // king: pour into the cup, the 4th drinks it
  | 'dare'; // drawer does the dare or drinks

export interface RuleDef {
  /** Stable unique id, e.g. "c7" or "w6-strip". */
  id: string;
  rank: number;
  preset: Preset;
  /** Short title shown on the rule card. */
  name: string;
  /** Template text: {a} = the drawer, {drink} = the scaled amount. */
  text: string;
  kind: RuleKind;
  /** Amount for the rule (penalty for thumb / quiz roles). */
  drink?: Drink;
  /** Minimum night level. */
  level: Level;
  tags?: Tag[];
  /** Cascade that runs against the usual order. */
  reverse?: boolean;
  /** Mates that split up when the next 8 is drawn. */
  until8?: boolean;
  /** Selection weight among eligible variants of the same rank (default 1). */
  w?: number;
}

const sip = (n: number): Drink => ({ k: 'sip', n });
const SHOT: Drink = { k: 'shot' };

function r(
  preset: Preset,
  id: string,
  rank: number,
  name: string,
  kind: RuleKind,
  text: string,
  extra: Pick<Partial<RuleDef>, 'drink' | 'level' | 'tags' | 'w' | 'reverse' | 'until8'> = {},
): RuleDef {
  return { ...extra, id: `${preset === 'classic' ? 'c' : 'w'}${id}`, rank, preset, name, kind, text, level: extra.level ?? 1 };
}

export const CLASSIC_RULES: RuleDef[] = [
  r('classic', '1', 1, 'Cascade', 'cascade', 'Everyone drinks in a chain, starting with {a}. Nobody stops before the person before them does. Minimum {drink} each.', { drink: sip(2) }),
  r('classic', '2', 2, 'You', 'target', '{a} points at someone. That someone drinks {drink}.', { drink: sip(2) }),
  r('classic', '3', 3, 'Me', 'self', '{a} drinks {drink}. Better luck next card.', { drink: sip(3) }),
  r('classic', '4', 4, 'Floor', 'loser', 'Everyone touch the floor, fast! Last one down drinks {drink}.', { drink: sip(2) }),
  r('classic', '5', 5, 'Thumb Boss', 'thumb', '{a} is the Thumb Boss until the next 5. Whenever the boss sneaks a thumb onto the table, everyone copies; last thumb drinks {drink}.', { drink: sip(2) }),
  r('classic', '6', 6, 'Sky', 'loser', 'Point at the ceiling! The last finger up drinks {drink}.', { drink: sip(2) }),
  r('classic', '7', 7, 'Rhyme Time', 'loser', '{a} says a word. Go round the table rhyming with it. First to blank, repeat or make one up drinks {drink}.', { drink: sip(2) }),
  r('classic', '8', 8, 'Mate', 'mate', '{a} picks a drinking mate for the rest of the game. When one of them drinks, the other drinks too. Mates can chain.'),
  r('classic', '9', 9, 'Categories', 'loser', '{a} names a category (pizza toppings, bad ideas...). Go round, no repeats. First to fail drinks {drink}.', { drink: sip(2) }),
  r('classic', '10', 10, 'Quiz Master', 'quiz', '{a} is the Quiz Master until the next 10. Anyone who answers a question from the Quiz Master drinks {drink}. Sneaky questions encouraged.', { drink: sip(2) }),
  r('classic', '11', 11, 'Make a Rule', 'rule', '{a} makes a house rule that lasts all game. Break it and you drink.'),
  r('classic', '12', 12, 'Questions', 'loser', '{a} asks anyone a question. They answer with a question, and so on round the table. First to answer or stall drinks {drink}.', { drink: sip(2) }),
  r('classic', '13', 13, 'Pour', 'pour', '{a} pours a good splash of their drink into the Cup. The 4th king drinks the whole Cup!'),
  // Level-aware variants (they only appear when the night level allows and no nope tag is on).
  r('classic', '11-spicy', 11, 'Spicy Rule', 'rule', '{a} makes a house rule that lasts all game. Flirty and cheeky welcome. Break it and you drink.', { level: 4, tags: ['sexual'], w: 2 }),
  r('classic', '12-kiss', 12, 'Kiss or Drink', 'dare', '{a} gives someone a kiss, only if they are up for it, cheek or hand counts. Or {a} drinks {drink}.', { level: 4, tags: ['kissing'], drink: sip(3), w: 2 }),
];

export const WILD_RULES: RuleDef[] = [
  r('wild', '1', 1, 'Big Cascade', 'cascade', 'Everyone drinks in a chain, starting with {a}. Nobody stops before the person before them. Minimum {drink} each.', { drink: sip(3) }),
  r('wild', '2', 2, 'You', 'target', '{a} points at someone. That someone drinks {drink}.', { drink: sip(4) }),
  r('wild', '2-shot', 2, 'Victim', 'target', '{a} chooses a victim. They take {drink}. No arguing.', { level: 3, drink: SHOT }),
  r('wild', '3', 3, 'Me', 'self', '{a} takes {drink}. Cheers.', { drink: SHOT }),
  r('wild', '4', 4, 'Floor', 'loser', 'Everyone touch the floor, fast! Last one down drinks {drink}.', { drink: sip(3) }),
  r('wild', '5', 5, 'Thumb Boss', 'thumb', '{a} is the Thumb Boss until the next 5. When the boss slips a thumb onto the table, copy it. Last thumb drinks {drink}.', { drink: sip(3) }),
  r('wild', '6', 6, 'Sky', 'loser', 'Point at the ceiling! The last finger up drinks {drink}.', { drink: sip(3) }),
  r('wild', '6-strip', 6, 'Strip or Sip', 'dare', '{a} takes off one item of clothing (socks count, nothing past underwear) or drinks {drink}.', { level: 4, tags: ['stripping'], drink: sip(4), w: 3 }),
  r('wild', '7', 7, 'Rhyme Time', 'loser', '{a} says a word. Go round the table rhyming. First to blank, repeat or invent one drinks {drink}.', { drink: sip(3) }),
  r('wild', '7-truth', 7, 'Truth or Sip', 'dare', '{a} answers any question the group fires at them, honestly, or drinks {drink}.', { level: 2, drink: sip(4), w: 2 }),
  r('wild', '8', 8, 'Mate', 'mate', '{a} picks a drinking mate for the rest of the game. When one of them drinks, the other drinks too. Mates can chain.'),
  r('wild', '9', 9, 'Categories', 'loser', '{a} names a category. Go round, no repeats. First to fail drinks {drink}.', { drink: sip(3) }),
  r('wild', '9-shot', 9, 'Speed Categories', 'loser', '{a} names a category, and you go round at double speed. The first to fail takes {drink}.', { level: 3, drink: SHOT }),
  r('wild', '10', 10, 'Quiz Master', 'quiz', '{a} is the Quiz Master until the next 10. Anyone who answers a question from the Quiz Master drinks {drink}.', { drink: sip(3) }),
  r('wild', '11', 11, 'Make a Rule', 'rule', '{a} makes a house rule that lasts all game. Break it and you drink.'),
  r('wild', '11-spicy', 11, 'Spicy Rule', 'rule', '{a} makes a house rule that lasts all game. Dirty is allowed, consent is not optional. Break it and you drink.', { level: 4, tags: ['sexual'], w: 2 }),
  r('wild', '12', 12, 'Questions', 'loser', '{a} asks anyone a question. They answer with a question, and so on. First to answer or stall drinks {drink}.', { drink: sip(3) }),
  r('wild', '12-roast', 12, 'Roast Round', 'dare', '{a} roasts {left}, kindly savage. If the table groans, {a} drinks {drink}.', { level: 2, drink: sip(3), w: 2 }),
  r('wild', '12-kiss', 12, 'Kiss or Drink', 'dare', '{a} gives someone a kiss, only if they are up for it, cheek or hand counts. Or {a} drinks {drink}.', { level: 4, tags: ['kissing'], drink: sip(4), w: 2 }),
  r('wild', '13', 13, 'Pour', 'pour', '{a} pours a good splash of their drink into the Cup. The 4th king drinks the whole Cup!'),
  // Expansion (+12 -> 32): at least 2 variants per rank 1-13 across levels
  r('wild', '1-rev', 1, 'Reverse Cascade', 'cascade', 'This one runs backwards! {a} starts, then it goes the other way round the table. Nobody stops before the person before them. Minimum {drink} each.', { level: 2, drink: sip(3), reverse: true }),
  r('wild', '2-flirt', 2, 'Bold Compliment', 'dare', '{a} gives someone at the table a shamelessly flirty compliment with full eye contact, or drinks {drink}.', { level: 4, tags: ['sexual'], drink: sip(4), w: 2 }),
  r('wild', '3-spill', 3, 'Me & Confession', 'self', '{a} takes {drink} and drops one quick confession from this week.', { level: 2, drink: sip(4) }),
  r('wild', '4-nose', 4, 'Nose Check', 'loser', 'Touch your nose right now! Last finger on a nose drinks {drink}.', { level: 2, tags: ['physical'], drink: sip(3) }),
  r('wild', '4-whisper', 4, 'Cheeky Whisper', 'dare', '{a} whispers something scandalous to {left} (ears only!), or drinks {drink}.', { level: 4, tags: ['sexual'], drink: sip(4), w: 2 }),
  r('wild', '5-heavy', 5, 'Double Thumb Boss', 'thumb', '{a} is the Thumb Boss until the next 5, for double stakes. Last thumb on the table drinks {drink}.', { level: 3, drink: sip(4) }),
  r('wild', '6-stand', 6, 'On Your Feet', 'loser', 'Everybody stand up, fast! The last one to get out of their chair drinks {drink}.', { level: 3, tags: ['physical'], drink: sip(3) }),
  r('wild', '7-spicy', 7, 'Hot Seat', 'dare', '{a} answers one spicy question from the group (consensual, no dodging) or drinks {drink}.', { level: 4, tags: ['sexual'], drink: sip(4), w: 2 }),
  r('wild', '8-swap', 8, 'Seat-Swap Mate', 'mate', '{a} picks a drinking mate and swaps seats with them. They drink together until the next 8 is drawn. Turns keep their order.', { level: 3, tags: ['physical'], until8: true }),
  r('wild', '9-spicy', 9, 'Spicy Categories', 'loser', '{a} names a flirty or cheeky category. Go round with zero repeats. First to freeze drinks {drink}.', { level: 4, tags: ['sexual'], drink: sip(3), w: 2 }),
  r('wild', '10-shot', 10, 'Strict Quiz Master', 'quiz', '{a} is the Quiz Master until the next 10. Slip up and answer a question and you take {drink}!', { level: 3, drink: SHOT }),
  r('wild', '13-brave', 13, 'Brave Pour', 'pour', '{a} pours an extra-brave splash into the Cup and gives a dramatic toast. The 4th king still drinks the whole Cup!', { level: 3 }),
];

export const ALL_RULES: RuleDef[] = [...CLASSIC_RULES, ...WILD_RULES];
export const RULE_BY_ID: ReadonlyMap<string, RuleDef> = new Map(ALL_RULES.map((x) => [x.id, x]));

/** Every rule that a card of `rank` can bring tonight, honouring level and nope tags (never empty). */
export function rulePool(preset: Preset, rank: number, night: NightRules, players: number): RuleDef[] {
  const pool = (list: RuleDef[]) => eligible(list.filter((x) => x.rank === rank), night, { players });
  let c = preset === 'wild' ? pool(WILD_RULES) : [];
  if (c.length === 0) c = pool(CLASSIC_RULES);
  return c.length > 0 ? c : [CLASSIC_RULES.find((x) => x.rank === rank && x.level === 1)!];
}

/** Rule for `rank` under `preset`; falls back to Classic, then to plain Classic. */
export function chooseRule(preset: Preset, rank: number, night: NightRules, players: number, rng: Rng): RuleDef {
  const c = rulePool(preset, rank, night, players);
  const total = c.reduce((a, x) => a + (x.w ?? 1), 0);
  let roll = rng.next() * total;
  for (const x of c) {
    roll -= x.w ?? 1;
    if (roll < 0) return x;
  }
  return c[c.length - 1]!;
}
