/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: raised hand with sparkling halo & beer mug, dark #120d1c outlines. */
const icon = `
  <ellipse cx="38" cy="22" rx="16" ry="5.5" fill="none" stroke="#120d1c" stroke-width="6"/>
  <ellipse cx="38" cy="22" rx="16" ry="5.5" fill="none" stroke="#ffb627" stroke-width="3"/>
  <path d="M24 58 V41 a4 4 0 0 1 8 0 V35 a4 4 0 0 1 8 0 V37 a4 4 0 0 1 8 0 V45 a4 4 0 0 1 8 0 V65 c0 10-7 16-16 16 s-16-6-16-16 z" fill="#ff4fa3" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/>
  <rect x="54" y="40" width="26" height="40" rx="6" transform="rotate(8 67 60)" fill="#ffb627" stroke="#120d1c" stroke-width="4"/>
  <path d="M54 43 c-1-8 7-12 14-8 c5-6 14-4 14 4 c4 3 1 8-5 7 c-3 4-9 4-13 0 c-4 3-10 1-10-3 z" transform="rotate(8 67 42)" fill="#fff8e7" stroke="#120d1c" stroke-width="3.5" stroke-linejoin="round"/>`;

const meta: GameMeta = {
  id: 'never-have-i',
  name: 'Never Have I Ever',
  blurb: 'Own up to what you have done — everyone guilty drinks together.',
  rules: [
    'Each round shows a "Never have I ever..." prompt. Answer I have 🍺 or Never 😇.',
    'Online: answers stay secret until everyone locks in or the timer runs out. One phone: tap everyone who has done it and hit Reveal.',
    'Everyone who has done it drinks (1 sip, or 2 sips for spicy prompts — water swaps count 0).',
    'Only one person guilty? "Only you!" — they drink double and the group gets a Story time! follow-up.',
    'Nobody guilty? The rotating reader drinks 1 sip. Every 6th round, the reader writes a custom prompt!',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 20,
  icon,
};

export default meta;
