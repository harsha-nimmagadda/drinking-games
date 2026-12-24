/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

const back = (deg: number) =>
  `<g transform="rotate(${deg} 50 50) translate(50 14)"><rect x="-9" y="-11" width="18" height="24" rx="2" fill="#f4e6c3" stroke="#120d1c" stroke-width="3"/><path d="M0-6L4.500 1L0 8L-4.500 1Z" fill="#c23a22"/></g>`;

/** Home-card icon: a ring of cards round a foaming tankard. */
const icon = `
  ${[30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 0].map(back).join('')}
  <path d="M66 44Q82 43 81 56Q80 68 65 68" fill="none" stroke="#120d1c" stroke-width="11"/><path d="M66 44Q82 43 81 56Q80 68 65 68" fill="none" stroke="#c4cbcb" stroke-width="5"/>
  <path d="M32 38H68L70 74Q51 80 30 74Z" fill="#c4cbcb" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/>
  <path d="M40 48H60L61 68H39Z" fill="#f0a02c" stroke="#120d1c" stroke-width="3"/>
  <path d="M31 40Q24 36 29 30Q33 26 38 29Q42 21 50 25Q58 21 62 29Q69 26 72 33Q73 39 67 40Q67 48 62 46Q60 41 55 41Q46 40 40 43Q38 50 34 47Z" fill="#fff8e7" stroke="#120d1c" stroke-width="3.500" stroke-linejoin="round"/>`;

const meta: GameMeta = {
  id: 'ring-of-rules',
  name: 'Ring of Rules',
  blurb: 'Pull a card, play its rule. The fourth king drinks the Cup.',
  rules: [
    'Take turns pulling any card from the ring. Every rank is a rule, printed next to the card.',
    'If a rule has a loser, tap who lost. They drink, and so do their mates.',
    'A 5 makes you Thumb Boss and a 10 makes you Quiz Master, until somebody pulls the next one. When you catch someone, tap your button on the ring screen.',
    'A Jack carves a house rule on the board. It counts all game: break it and you drink.',
    'Every king pours into the Cup. Whoever pulls the fourth king drinks it, and the game is over.',
    'Tap 💧 to have water instead. Nobody has to give a reason.',
    'Wild has bigger drinks and extra dares. Kissing and stripping only turn up at Dirty level, and never if they are on your nope list.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 40,
  icon,
};

export default meta;
