/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: a lit bomb with a lightning bolt. */
const icon = `
  <circle cx="44" cy="58" r="28" fill="#2a2144" stroke="#120d1c" stroke-width="4"/>
  <ellipse cx="34" cy="48" rx="8" ry="5" fill="#6b5aa8" transform="rotate(-30 34 48)"/>
  <rect x="58" y="22" width="14" height="14" rx="3" fill="#8a8a9a" stroke="#120d1c" stroke-width="4" transform="rotate(35 65 29)"/>
  <path d="M68 28 q10-12 18-6" fill="none" stroke="#ffb627" stroke-width="4" stroke-linecap="round"/>
  <path d="M86 12 l3 8 l8 3 l-8 3 l-3 8 l-3-8 l-8-3 l8-3z" fill="#ff5a36" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>
  <path d="M50 44 l-12 18 h10 l-4 16 l16-22 h-10 l5-12z" fill="#b8ff3c" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>`;

const meta: GameMeta = {
  id: 'quick-fire',
  name: 'Quick Fire',
  blurb: 'Fast mini-games: pass the bomb, count and buzz, name it, react. Loser drinks.',
  rules: [
    'Each round is a different mini-game; the loser drinks.',
    'Hot Potato Bomb: name things in the category and pass the phone. The hidden fuse decides who holds it when it blows (3 sips).',
    'Buzz Count: count round the table, saying "Buzz" on multiples of the number or numbers containing it.',
    'Category Clash: 5 seconds to name something. Repeat or freeze and you drink.',
    'Reflex: wait for green, then tap. Last one drinks, early tappers drink more. On one phone it is a physical challenge.',
    'Rhyme Chain: keep rhyming; the first to dry up drinks.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 90,
  icon,
};

export default meta;
