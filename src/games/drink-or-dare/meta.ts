/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: a red and a blue gig poster, with a glass printed on the front one. */
const icon = `
  <g transform="rotate(-9 36 52)"><rect x="12" y="18" width="48" height="66" rx="2" fill="#f7f0dc" stroke="#120d1c" stroke-width="4"/><path d="M19 26H53V52H19Z" fill="#1c4aa3"/><path d="M19 60H53M19 69H43" stroke="#120d1c" stroke-width="5"/></g>
  <g transform="rotate(7 64 52)"><path d="M38 14H90V74L82 80L76 74L68 83L58 76L50 84L38 78Z" fill="#f7f0dc" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/><path d="M44 21H84V64H44Z" fill="#d1301f"/><path d="M53 29H75L72 57H56Z" fill="#ffb627" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/><path d="M53 29H75L74 37H54Z" fill="#fff8e7" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/></g>
  <rect x="50" y="8" width="26" height="9" fill="#e8d36a" stroke="#120d1c" stroke-width="2.5" transform="rotate(3 63 12)"/>`;

const meta: GameMeta = {
  id: 'drink-or-dare',
  name: 'Drink or Dare',
  blurb: 'Pick Truth or Dare. Do what the poster says, or tear it up and drink.',
  rules: [
    'Turns go round the table. Pick Truth, Dare or Surprise me, and a fresh poster goes up on the wall.',
    'Do what it says, or tear it up and take the drink printed at the bottom. Water is always fine.',
    'Everyone posters hit whoever has done it. On a Cheers poster the whole table drinks.',
    'Cards climb from Chill to your level for tonight. Use − and + to calm down or turn it up.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 10,
  icon,
};

export default meta;
