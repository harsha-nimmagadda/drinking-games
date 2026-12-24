/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: a little yellow bus with a playing card in the window. */
const icon = `
  <rect x="8" y="30" width="84" height="42" rx="10" fill="#ffb627" stroke="#120d1c" stroke-width="4"/>
  <rect x="14" y="36" width="14" height="16" rx="3" fill="#fff8e7" stroke="#120d1c" stroke-width="3"/>
  <rect x="32" y="36" width="14" height="16" rx="3" fill="#fff8e7" stroke="#120d1c" stroke-width="3"/>
  <rect x="50" y="36" width="14" height="16" rx="3" fill="#fff8e7" stroke="#120d1c" stroke-width="3"/>
  <rect x="68" y="36" width="18" height="22" rx="3" fill="#4fd1c5" stroke="#120d1c" stroke-width="3"/>
  <rect x="35" y="14" width="22" height="30" rx="3" transform="rotate(-12 46 29)" fill="#fffaf0" stroke="#120d1c" stroke-width="3"/>
  <path d="M46 36 C40 31 38 27 41 24 C43 22 45 23 46 25 C47 23 49 22 51 24 C54 27 52 31 46 36Z" transform="rotate(-12 46 29)" fill="#d9264e"/>
  <rect x="8" y="60" width="84" height="6" fill="#ff2e93" stroke="#120d1c" stroke-width="3"/>
  <circle cx="27" cy="74" r="10" fill="#2a2140" stroke="#120d1c" stroke-width="4"/>
  <circle cx="27" cy="74" r="3.5" fill="#b8ff3c"/>
  <circle cx="73" cy="74" r="10" fill="#2a2140" stroke="#120d1c" stroke-width="4"/>
  <circle cx="73" cy="74" r="3.5" fill="#b8ff3c"/>`;

const meta: GameMeta = {
  id: 'bus-ride',
  name: 'Bus Ride',
  blurb: 'Guess the cards, hand out drinks from the pyramid, then the biggest drinker rides the bus.',
  rules: [
    'Warm-up: four rounds round the table. Guess red/black, higher/lower, inside/outside, then the suit. Wrong: drink 1, 2, 3 or 4 sips. Right: hand that many out.',
    'Pyramid: cards flip from the bottom row up. Every card in your hand with the same rank lets you hand out the row value in sips (1, 2, 3, 4...).',
    'The Bus: whoever drank the most rides. Guess red/black, then higher/lower, and so on. Get the full run right in a row. A miss costs one sip per card flipped, and you start again.',
    'Ties are always wrong. After 30 flips the bus breaks down and the rider walks free. Liar mode (online only) lets players bluff matches; call Liar! and the loser drinks double.',
  ],
  minPlayers: 2,
  maxPlayers: 10,
  passAndPlay: true,
  hiddenInfo: false,
  order: 50,
  icon,
};

export default meta;
