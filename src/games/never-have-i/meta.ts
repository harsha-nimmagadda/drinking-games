/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: one suspect against the height chart, stamped. */
const icon = `
  <rect x="6" y="6" width="88" height="88" rx="6" fill="#d9dccf" stroke="#120d1c" stroke-width="4"/>
  <path d="M8 26H92M8 58H92" stroke="#8d9386" stroke-width="3"/>
  <path d="M8 42H92" stroke="#8d9386" stroke-width="1.5"/>
  <path d="M18 92Q18 62 40 58H60Q82 62 82 92Z" fill="#4a6fa5" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/>
  <ellipse cx="50" cy="40" rx="17" ry="20" fill="#b9c7da" stroke="#120d1c" stroke-width="4"/>
  <path d="M31 33Q31 14 50 14T69 33Z" fill="#23262b" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>
  <path d="M31 33H69" stroke="#f3efe4" stroke-width="6"/>
  <circle cx="43" cy="43" r="2.6" fill="#120d1c"/><circle cx="57" cy="43" r="2.6" fill="#120d1c"/>
  <path d="M43 52L46.5 50L50 52L53.5 50L57 52" stroke="#120d1c" stroke-width="2.5"/>
  <g transform="rotate(-9 50 75)"><rect x="12" y="64" width="76" height="22" fill="#f3efe4" stroke="#b8261c" stroke-width="4"/><path d="M29 70h-6.500v10h6.500v-5h-3M34 70v10h6V70M45 70v10M50 70v10h5M59 70h7M62.5 70v10M70 70l3.5 5L77 70M73.5 75v5" stroke="#b8261c" stroke-width="2.8" fill="none"/></g>`;

const meta: GameMeta = {
  id: 'never-have-i',
  name: 'Never Have I Ever',
  blurb: 'Hear the charge, own up, get stamped. The guilty drink.',
  rules: [
    'One player reads the charge out loud: "Never have I ever…". Have you done it? Then you are guilty.',
    "Everyone's phone: answer in secret. All answers show at once, when everyone is in or the time is up. One phone: tap everyone who has done it, then Reveal.",
    'The guilty drink the penalty on the charge: 1 sip, or 2 for a serious one. Water always counts.',
    'Only one person guilty? They drink double and tell the story.',
    'Nobody guilty? Then the reader drinks 1 sip.',
    'The reader changes every round. Every 6th charge, the reader writes one.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 20,
  icon,
};

export default meta;
