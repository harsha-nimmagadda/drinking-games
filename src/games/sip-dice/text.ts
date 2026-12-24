/** Every line of copy: what a roll means, the rules card and the closing titles. Pure: no DOM. */
import { drinkText, type Drink } from '../../drink/drinks';
import type { Seat } from '../types';
import { sips, topBoss, type Effect, type EffectId, type SipPub, type SipSettings } from './engine';

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export function joinNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const PIPS = ['', 'ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];

export interface Line {
  /** Cover line: the combo. */
  head: string;
  /** Who drinks, and how much. */
  text: string;
  /** Somebody drinks because of it. */
  drink: boolean;
}

export interface Who {
  nameOf: (s: Seat) => string;
  /** The one player on this phone, if there is only one. */
  me: Seat | null;
}

/** "Mia drinks" / "You drink" */
export const does = (w: Who, s: Seat, verb: string): string => (s === w.me ? `You ${verb}` : `${w.nameOf(s)} ${verb}s`);
const them = (w: Who, s: Seat): string => (s === w.me ? 'you' : w.nameOf(s));
const amount = (d: Drink | null): string => (d ? drinkText(d) : 'nothing');

function lineOf(e: Effect, roller: Seat, settings: SipSettings, w: Who): Line {
  const s = e.who[0] ?? roller;
  const line = (head: string, text: string): Line => ({ head, text, drink: !!e.drink && e.who.length > 0 });
  const drinks = `${does(w, s, 'drink')} ${amount(e.drink)}`;
  const gone = e.drink && e.who.length === 0;
  if (gone) return line('Gone', 'That player has left. Nobody drinks');
  switch (e.id) {
    case 'crown':
      return line('The Boss', e.note === 'high' ? `No 3 in sight: ${does(w, s, 'take')} the hat with the highest roll` : `${does(w, s, 'roll')} a 3 and ${s === w.me ? 'take' : 'takes'} the hat`);
    case 'miss':
      return line('No 3', 'Nobody gets the hat yet');
    case 'three':
      return line('Boss drinks', `${does(w, s, 'drink')} ${amount(e.drink)} for the 3`);
    case 'coup':
      return line('Coup!', `${does(w, s, 'take')} the hat. New Boss in town`);
    case 'keep':
      return line('Nice try', `${s === w.me ? 'You already wear' : `${w.nameOf(s)} already wears`} the hat. Roll again`);
    case 'seven':
      return line('Seven', `On the left: ${s === w.me ? drinks.replace('You', 'you') : drinks}`);
    case 'eleven':
      return line('Eleven', `On the right: ${s === w.me ? drinks.replace('You', 'you') : drinks}`);
    case 'nine':
      return line('Nine', `${does(w, s, 'make')} the call`);
    case 'social':
      return line('Social', `Everyone drinks ${amount(e.drink)}`);
    case 'point':
      return line('Pointed', `${does(w, roller, 'pick')} ${them(w, s)}: ${amount(e.drink)}`);
    case 'double':
      return line(`Double ${PIPS[e.n ?? 2]}`, `${does(w, s, 'hand')} out ${amount(sips(e.n ?? 2, settings))}`);
    case 'handout':
      return line('Handed out', `${them(w, s)} ${amount(e.drink)}`);
    case 'snake':
      return line('Snake eyes', `${does(w, s, 'bend')} the rules`);
    case 'rule':
      return line('House rule', e.note ?? '');
    case 'dare':
      return line('Dare done', 'Nobody drinks');
    case 'dareDrink':
      return line('No dare', drinks);
    case 'high':
      return line('High roller', drinks);
    case 'dud':
      return line('Dud', `${drinks}, and the dice move on`);
    case 'tired':
      return line('Four in a row', 'That is the limit. The dice move on');
  }
}

/** What the last roll means, one line per combo. Hand-outs share one line; what led to a decision makes way for it. */
export function linesOf(p: Pick<SipPub, 'last' | 'phase'>, settings: SipSettings, w: Who): Line[] {
  const last = p.last;
  if (!last) return [];
  const handed = last.effects.filter((e) => e.id === 'handout' && e.who.length > 0);
  const decided = new Set(last.effects.map((e) => e.id));
  const over: Partial<Record<EffectId, boolean>> = {
    nine: decided.has('social') || decided.has('point'),
    double: handed.length > 0,
    snake: decided.has('rule') || decided.has('dare') || decided.has('dareDrink'),
  };
  const out: Line[] = [];
  for (const [i, e] of last.effects.entries()) {
    // Already drunk: out of the way of what is happening now.
    if (i < last.committed && ((p.phase === 'result' && last.kind === 'turn') || (p.phase === 'pick' && e.drink))) continue;
    if (over[e.id]) continue;
    if (e.id === 'handout' && e.who.length > 0) {
      if (e !== handed[0]) continue;
      const text = handed.map((x) => `${them(w, x.who[0]!)} ${amount(x.drink)}`).join(', ');
      out.push({ head: 'Handed out', text: text.charAt(0).toUpperCase() + text.slice(1), drink: true });
    } else out.push(lineOf(e, last.roller, settings, w));
  }
  // The drinks are what everybody wants to know: they lead.
  return out.sort((a, b) => Number(b.drink) - Number(a.drink));
}

export interface CheatRow {
  roll: string;
  text: string;
  /** Effects that light this row up. */
  ids: EffectId[];
}

/** The rules card, with amounts for the current rule set and pace. */
export function cheatRows(settings: SipSettings): CheatRow[] {
  const n = (b: number) => drinkText(sips(b, settings));
  const night = settings.night;
  const shot = settings.ruleSet === 'hardcore' && night.shots;
  return [
    { roll: 'Any 3', text: `The Boss drinks ${n(1)}. ${shot ? 'Double 3: a shot.' : `Double 3: ${n(2)}.`}`, ids: ['three'] },
    { roll: '1 + 2', text: 'Coup! The roller takes the hat.', ids: ['coup', 'keep'] },
    { roll: 'Sum 7', text: `Left of the roller drinks ${n(2)}.`, ids: ['seven'] },
    { roll: 'Sum 9', text: `Roller’s call: everyone drinks ${n(1)}, or one player ${n(2)}.`, ids: ['nine', 'social', 'point'] },
    { roll: 'Sum 11', text: `Right of the roller drinks ${n(2)}, the roller ${n(1)}.`, ids: ['eleven', 'high'] },
    { roll: 'Doubles', text: `Hand out the number on the die (double 4: ${n(4)}).`, ids: ['double', 'handout'] },
    { roll: '1 + 1', text: night.level >= 4 ? 'Make a house rule, or draw a dare.' : 'Make a house rule.', ids: ['snake', 'rule', 'dare', 'dareDrink'] },
    { roll: 'Nothing', text: `Dud: drink ${n(1)}, the dice move on.`, ids: ['dud'] },
  ];
}

export interface Role {
  seat: Seat;
  title: string;
  why: string;
}

/** Closing credits, the Boss first. Titles are about the dice, never about drinking most. */
export function castOf(p: SipPub): Role[] {
  const st = p.stats;
  const seats = Array.from({ length: p.n }, (_, i) => i);
  const live = seats.filter((i) => !p.gone[i]);
  const got = new Map<Seat, [string, string]>();
  const give = (who: Seat[], title: string, why: (i: Seat) => string) => {
    for (const i of who) if (!got.has(i)) got.set(i, [title, why(i)]);
  };
  const lead = (value: number[], min: number): Seat[] => {
    const pool = live.filter((i) => !got.has(i));
    const top = Math.max(0, ...pool.map((i) => value[i]!));
    const who = top >= min ? pool.filter((i) => value[i] === top) : [];
    return who.length <= 2 ? who : [];
  };
  const top = topBoss(p);
  if (top.seats.length <= 3) give(top.seats, 'The Boss', () => `ran the town for ${plural(top.turns, 'turn')}`);
  for (const i of seats) if (p.gone[i] && !got.has(i)) got.set(i, ['Left town', '']);
  give(lead(st.coups, 1), 'The Usurper', (i) => `pulled off ${plural(st.coups[i]!, 'coup')}`);
  give(lead(st.given, 2), 'The Bartender', (i) => `handed out ${plural(st.given[i]!, 'sip')}`);
  give(lead(st.rules, 1), 'The Lawmaker', (i) => `wrote ${plural(st.rules[i]!, 'house rule')}`);
  give(lead(st.hot, 3), 'The Hot Hand', (i) => `${st.hot[i]} rolls in one turn`);
  give(lead(st.duds, 2), 'The Fall Guy', (i) => `rolled ${plural(st.duds[i]!, 'dud')}`);
  give(live, 'The Witness', (i) => (st.reign[i] ? `wore the hat for ${plural(st.reign[i]!, 'turn')}` : 'saw everything'));
  return seats
    .map((seat) => ({ seat, title: got.get(seat)![0], why: got.get(seat)![1] }))
    .sort((a, b) => Number(b.title === 'The Boss') - Number(a.title === 'The Boss') || Number(p.gone[a.seat]) - Number(p.gone[b.seat]) || a.seat - b.seat);
}
