/**
 * Player and team colours for the night-out bar theme. Bright, saturated, readable on the dark background.
 * seatColor(seat) works for any seat: the first 16 are hand-picked, then golden-angle hues.
 */
export const SEAT_PALETTE: readonly string[] = [
  '#ffb627', // amber beer
  '#b8ff3c', // lime
  '#4fd1c5', // chill teal
  '#ff2e93', // dirty magenta
  '#ff5a36', // wasted orange-red
  '#a98bff', // violet
  '#4fa3ff', // sky blue
  '#ffd23f', // gold
  '#3dffb0', // mint
  '#ff7aa2', // rose
  '#7ae7ff', // ice
  '#f5a3ff', // orchid
  '#ff8a3d', // tangerine
  '#c3f73a', // chartreuse
  '#ffe08a', // butter
  '#b0ff8a', // pale lime
];

export function seatColor(seat: number): string {
  if (seat >= 0 && seat < SEAT_PALETTE.length) return SEAT_PALETTE[seat]!;
  const hue = Math.round((Math.max(0, seat) * 137.508) % 360);
  return `hsl(${hue} 90% 66%)`;
}

/** Up to 6 teams. Use teamColor(i) / TEAM_NAMES[i] everywhere so every game shows the same team identities. */
export const TEAM_COLORS = ['#ff4fa3', '#2de2e6', '#ffd23f', '#8bf35b', '#ff8a3d', '#a98bff'] as const;
export const TEAM_NAMES = ['Pink', 'Cyan', 'Gold', 'Lime', 'Orange', 'Violet'] as const;
export const MAX_TEAMS = 6;

export function teamColor(team: number): string {
  return TEAM_COLORS[((team % MAX_TEAMS) + MAX_TEAMS) % MAX_TEAMS]!;
}
export function teamName(team: number): string {
  return TEAM_NAMES[((team % MAX_TEAMS) + MAX_TEAMS) % MAX_TEAMS]!;
}
