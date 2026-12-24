/** Wording shared by the play screen, the board and the results. */
import { drinkText, fill, type Drink, type NightRules } from '../../drink';
import type { PlayerInfo, Seat } from '../types';
import type { LastCard, RorPub } from './engine';
import type { RuleDef, RuleKind } from './rules';

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export function joinNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "drinks 3 sips", "takes a shot", "drink the Cup"... */
export function drinks(d: Drink, many: boolean, cup = false): string {
  const v = (one: string, all: string) => (many ? all : one);
  if (cup) return d.k === 'sip' ? `${v('drinks', 'drink')} ${drinkText(d)} from the Cup` : `${v('drinks', 'drink')} the Cup`;
  if (d.k === 'shot') return `${v('takes', 'take')} a shot`;
  if (d.k === 'finish') return v('finishes their drink', 'finish their drinks');
  return `${v('drinks', 'drink')} ${drinkText(d)}`;
}

/** The rule on the card, with names and tonight's amounts. Neighbours skip players who left. */
export function ruleText(def: RuleDef, pub: Pick<RorPub, 'gone' | 'actor'>, players: readonly PlayerInfo[], night: NightRules): string {
  const seated = players.filter((p) => !pub.gone[p.seat] || p.seat === pub.actor);
  return fill(def.text, { names: seated.map((p) => p.name), actor: seated.findIndex((p) => p.seat === pub.actor), drink: def.drink, rules: night });
}

/** What came of the last card. */
export function lastLine(last: LastCard, kind: RuleKind, nameOf: (s: Seat) => string): string {
  if (last.drank.length > 0) {
    const who = last.drank.length > 3 ? `${last.drank.length} players` : joinNames(last.drank.map(nameOf));
    return `${who} ${last.drink ? drinks(last.drink, true).replace(/^drink /, 'drank ').replace(/^take /, 'took ') : 'drank'}`;
  }
  if (last.water.length > 0) return `${joinNames(last.water.map(nameOf))} had water`;
  if (last.mate !== null) return `${nameOf(last.by)} and ${nameOf(last.mate)} are mates`;
  if (last.done) return `${nameOf(last.by)} did it`;
  if (kind === 'pour') return `${nameOf(last.by)} poured into the Cup`;
  if (kind === 'thumb') return `${nameOf(last.by)} took the thumb`;
  if (kind === 'quiz') return `${nameOf(last.by)} asks the questions`;
  return 'Nobody drank';
}

/** One line per kind of rule, for the list of cards on the board. */
export const KIND_HINT: Record<RuleKind, string> = {
  cascade: 'everyone drinks in a chain',
  target: 'you choose who drinks',
  self: 'you drink',
  loser: 'whoever loses drinks',
  thumb: 'you are the boss until the next 5',
  quiz: 'do not answer you until the next 10',
  mate: 'someone drinks when you drink',
  rule: 'you write a house rule',
  pour: 'pour into the Cup, the fourth drinks it',
  dare: 'do it or drink',
};

const IDEAS = [
  'No first names',
  'No pointing',
  'Drink with your other hand',
  'Never say the word “drink”',
  'No phones on the table',
  'Say cheers before every sip',
  'No swearing',
  'Touch wood before you speak',
  'No saying yes or no',
  'Elbows off the table',
  'Call the Cup “Your Majesty”',
  'Speak like a pirate',
];
/** Three ideas for a house rule that are not on the board yet. */
export function ideas(turn: number, custom: readonly { text: string }[]): string[] {
  const left = IDEAS.filter((t) => !custom.some((c) => c.text.toLowerCase() === t.toLowerCase()));
  return Array.from({ length: Math.min(3, left.length) }, (_, i) => left[(turn * 5 + i) % left.length]!);
}
