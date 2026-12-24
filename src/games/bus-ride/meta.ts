/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: the night bus with two cards in its lit windows. */
const icon = `
  <rect x="3" y="3" width="94" height="94" rx="18" fill="#14233b" stroke="#120d1c" stroke-width="4"/>
  <circle cx="80" cy="19" r="6" fill="#fdf3cf"/>
  <path d="M5 76H95V80Q95 95 80 95H20Q5 95 5 80Z" fill="#0d1829"/>
  <path d="M12 34Q12 26 20 26H78Q88 26 89 36L91 60V78H12Z" fill="#d8332a" stroke="#120d1c" stroke-width="3"/>
  <rect x="18" y="31" width="46" height="9" rx="1.500" fill="#05090f"/><path d="M22 35.500H34M38 35.500H50M54 35.500H60" stroke="#ffb000" stroke-width="3"/>
  <rect x="17" y="44" width="48" height="25" rx="2" fill="#ffe7a3"/>
  <g transform="rotate(-5 30 57)"><rect x="22" y="46" width="16" height="22" rx="2" fill="#fdfdf8" stroke="#120d1c" stroke-width="1.500"/><path d="M30 63.500C28.500 60 23.500 57.500 23.500 53.500C23.500 50 28.500 49.500 30 53C31.500 49.500 36.500 50 36.500 53.500C36.500 57.500 31.500 60 30 63.500Z" fill="#c9271f"/></g>
  <g transform="rotate(5 52 57)"><rect x="44" y="46" width="16" height="22" rx="2" fill="#fdfdf8" stroke="#120d1c" stroke-width="1.500"/><path d="M52 49.500C53.500 53 58.500 55 58.500 59C58.500 62 55 62.500 53 60.500L54 64.500H50L51 60.500C49 62.500 45.500 62 45.500 59C45.500 55 50.500 53 52 49.500Z" fill="#14233b"/></g>
  <path d="M41 44V69" stroke="#d8332a" stroke-width="4"/>
  <path d="M70 34H80Q83 34 83.500 37L86 60H70Z" fill="#cfe6f5"/><path d="M12 72H91" stroke="#fdfdf8" stroke-width="3"/>
  <circle cx="29" cy="79" r="8.500" fill="#120d1c"/><circle cx="29" cy="79" r="3.500" fill="#8fa3bf"/><circle cx="74" cy="79" r="8.500" fill="#120d1c"/><circle cx="74" cy="79" r="3.500" fill="#8fa3bf"/>`;

const meta: GameMeta = {
  id: 'bus-ride',
  name: 'Bus Ride',
  blurb: 'Guess the cards, hand out drinks, and do not end up on the last night bus.',
  rules: [
    'Warm-up: four rounds. Guess red or black, higher or lower, inside or outside, then the suit. Wrong: drink 1, 2, 3 or 4 sips. Right: hand them to somebody.',
    'Pyramid: cards turn from the bottom row up. Every card you hold of the same rank lets you hand out sips, more on each higher row.',
    'The bus: whoever drank the most rides. Guess red or black, then higher or lower, and so on, until you get every stop right in a row.',
    'A miss costs one sip per card in that run and sends the bus back to the start. After 30 cards it breaks down and the ride is over.',
    'Aces are low, and a tie is always wrong. Any drink can be water instead, and water does not count towards the bus.',
    'Liar mode (everyone on their own phone): claim a match you may not have. Anyone can doubt you, and whoever is wrong drinks double.',
  ],
  minPlayers: 2,
  maxPlayers: 10,
  passAndPlay: true,
  hiddenInfo: false,
  order: 50,
  icon,
};

export default meta;
