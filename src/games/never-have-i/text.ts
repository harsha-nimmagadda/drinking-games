/** All the wording that depends on the state of the case. Pure, so the tests can read it too. */
import { drinkText } from '../../drink/drinks';
import type { Seat } from '../types';
import type { ActivePrompt, LogEntry, NHPub } from './engine';
import { PROMPT_BY_ID } from './prompts';

export type NameOf = (seat: Seat) => string;

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Writers often type the opening words again. */
const deed = (raw: string): string => raw.trim().replace(/^never have i ever\b[\s.…]*/i, '');

/** "Never have I ever ..." */
export function chargeText(c: ActivePrompt | null): string {
  return `Never have I ever ${deed(c?.customText ?? PROMPT_BY_ID.get(c?.id ?? '')?.text ?? '')}`;
}

/** The deed alone, for the case file: "missed a flight". */
export function deedText(e: LogEntry): string {
  return deed(e.text ?? PROMPT_BY_ID.get(e.id ?? '')?.text ?? '');
}

/** Names for a title: everybody, or a head count when the list gets silly. */
export function nameList(seats: readonly Seat[], nameOf: NameOf): string {
  if (seats.length > 3) return `${seats.length} players`;
  const names = seats.map(nameOf);
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

/**
 * The line about the reader, above the charge. `me`: the player this phone belongs to, if any. `settled`: the verdict
 * is on screen, so it may say how the reader came out of it.
 */
export function readerLine(p: NHPub, nameOf: NameOf, me: Seat | null, settled = true): string {
  const you = p.reader === me;
  const who = you ? 'You' : nameOf(p.reader);
  if (p.phase === 'write') return you ? 'You write this charge' : `${who} writes this charge`;
  if (p.phase !== 'reveal' || !settled) return you ? 'You read this out' : `${who} reads this out`;
  const drinks = p.drinkers.some((d) => d.seat === p.reader);
  return drinks ? `${who} read this and ${you ? 'drink' : 'drinks'}` : `${who} read this and ${you ? 'are' : 'is'} safe`;
}

/** Who drinks what, and why. */
export function verdictLine(p: NHPub, nameOf: NameOf, me: Seat | null): string {
  const first = p.drinkers[0];
  if (p.phase !== 'reveal' || !first) return '';
  const amount = drinkText(first.drink);
  const you = first.seat === me;
  const who = nameOf(first.seat);
  if (p.revealKind === 'nobody') {
    return you ? `Nobody owned up. You read it, so you drink ${amount}.` : `Nobody owned up. ${who} read it, so ${who} drinks ${amount}.`;
  }
  if (p.revealKind === 'onlyYou') return you ? `Only you! Drink ${amount} and tell the story.` : `Only ${who}! ${amount}, and the story behind it.`;
  return `${p.drinkers.length} guilty. ${amount} each.`;
}

/** Why the match ended. */
export function closingLine(p: Pick<NHPub, 'endReason' | 'roundsCompleted' | 'unsolved'>): string {
  const heard = count(p.roundsCompleted, 'charge');
  const why =
    p.endReason === 'rounds'
      ? `All ${heard} heard.`
      : p.endReason === 'left'
        ? `Not enough players left. ${heard} heard.`
        : p.endReason === 'empty'
          ? 'Tonight’s “nope” list rules out every charge.'
          : p.roundsCompleted === 0
            ? 'Called off before the first verdict.'
            : `Called off after ${heard}.`;
  return p.roundsCompleted > 0 && p.unsolved === p.roundsCompleted ? `${why} Nobody owned up to anything!` : why;
}

/** Explains drinks that no guilty verdict accounts for. Empty if there are none. */
export function unsolvedLine(p: Pick<NHPub, 'unsolved'>): string {
  return p.unsolved === 0 ? '' : `${count(p.unsolved, 'charge')} went unsolved. When nobody owns up, the reader drinks.`;
}
