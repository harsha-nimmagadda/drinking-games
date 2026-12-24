/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: clinking pint glass and shot glass with foam & dark #120d1c outlines. */
const icon = `
  <rect x="20" y="28" width="32" height="52" rx="7" transform="rotate(-10 36 54)" fill="#ffb627" stroke="#120d1c" stroke-width="4"/>
  <path d="M18 32 c-2-10 8-16 18-11 c6-8 18-6 18 5 c5 4 1 11-6 9 c-4 5-12 5-16 0 c-6 4-14 2-14-3z" transform="rotate(-10 36 32)" fill="#fff8e7" stroke="#120d1c" stroke-width="3.5" stroke-linejoin="round"/>
  <polygon points="56,42 84,42 79,80 61,80" transform="rotate(10 70 61)" fill="#ff2e93" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/>
  <path d="M52 16 l4 9 l9 4 l-9 4 l-4 9 l-4-9 l-9-4 l9-4z" fill="#b8ff3c" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>`;

const meta: GameMeta = {
  id: 'drink-or-dare',
  name: 'Drink or Dare',
  blurb: 'Take turns picking Truth or Dare — refuse and drink the penalty.',
  rules: [
    'Turns go round the table: pick Truth, Dare, or Surprise me.',
    'Complete the card or tap Drink instead to take the drink penalty (water swaps always count 0).',
    'Group cards hit everyone who did it; Round of Cheers hits the whole table.',
    'Levels climb from Chill up to your Tonight max — or nudge it with Turn it up / Calm down.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 10,
  icon,
};

export default meta;
