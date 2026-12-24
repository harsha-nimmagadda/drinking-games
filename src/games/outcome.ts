/**
 * Outcome helpers. Engines do not know player names, so outcome titles and texts may contain `{seat:N}` tokens; the
 * shell swaps them for names (withNames). Nobody "wins" for drinking most: winners stay empty and the text names them.
 */
import type { Outcome, Seat } from './types';

export const seatToken = (seat: Seat): string => `{seat:${seat}}`;

export function seatTokens(seats: readonly Seat[]): string {
  const t = seats.map(seatToken);
  return t.length < 2 ? (t[0] ?? '') : `${t.slice(0, -1).join(', ')} & ${t[t.length - 1]}`;
}

/** Replace `{seat:N}` tokens by player names. */
export function withNames(text: string, players: readonly { name: string }[]): string {
  return text.replace(/\{seat:(\d+)\}/g, (_, n: string) => players[Number(n)]?.name ?? `Player ${Number(n) + 1}`);
}

/** Shared ending for games that simply run out: who drank most, without calling them the winner. */
export function thirstiest(drinks: readonly number[], title = "That's a wrap!"): Outcome {
  const top = Math.max(0, ...drinks);
  if (top <= 0) return { winners: [], title, text: 'Everyone stayed sober!' };
  const seats = drinks.map((v, i) => (v === top ? i : -1)).filter((i) => i >= 0);
  return { winners: [], title, text: `Thirstiest: ${seatTokens(seats)} (${top === 1 ? '1 sip' : `${top} sips`})` };
}
