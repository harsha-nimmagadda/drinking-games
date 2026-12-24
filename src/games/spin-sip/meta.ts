/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: colorful 6-slice spin wheel with center hub, top pointer, and dark #120d1c outlines. */
const icon = `
  <circle cx="50" cy="54" r="36" fill="#1d162c" stroke="#120d1c" stroke-width="5"/>
  <path d="M50 54 L50 18 A36 36 0 0 1 81.2 36 Z" fill="#ffb627" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>
  <path d="M50 54 L81.2 36 A36 36 0 0 1 81.2 72 Z" fill="#ff2e93" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>
  <path d="M50 54 L81.2 72 A36 36 0 0 1 50 90 Z" fill="#4fd1c5" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>
  <path d="M50 54 L50 90 A36 36 0 0 1 18.8 72 Z" fill="#b8ff3c" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>
  <path d="M50 54 L18.8 72 A36 36 0 0 1 18.8 36 Z" fill="#ff5a36" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>
  <path d="M50 54 L18.8 36 A36 36 0 0 1 50 18 Z" fill="#a98bff" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="50" cy="54" r="10" fill="#fff8e7" stroke="#120d1c" stroke-width="4"/>
  <polygon points="50,24 41,8 59,8" fill="#b8ff3c" stroke="#120d1c" stroke-width="3.5" stroke-linejoin="round"/>`;

const meta: GameMeta = {
  id: 'spin-sip',
  name: 'Spin & Sip',
  blurb: 'Spin the wheel, spin the bottle, or test your luck with shot-glass roulette.',
  rules: [
    'Wheel: turns go round — spin the 12-wedge wheel and resolve who drinks (or complete the card).',
    'Bottle: spin the bottle in the circle; whoever it lands on gets a challenge or drink card (Done / Drink).',
    'Roulette: 6 shot glasses, 1 secretly loaded. Safe = 1 sip, loaded = a shot (or 5 sips) and the ring resets.',
    'Tap 💧 water instead on any drink and it does not count as a drink.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 60,
  icon,
};

export default meta;
