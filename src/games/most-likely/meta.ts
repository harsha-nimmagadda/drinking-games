/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: a gold envelope with a card coming out, sealed with wax and a star. */
const icon = `
  <path d="M14 46 L50 20 L86 46 V84 H14Z" fill="#8f6d25" stroke="#120d1c" stroke-width="4"/>
  <rect x="24" y="12" width="52" height="54" fill="#fbf5e4" stroke="#120d1c" stroke-width="4"/>
  <path d="M34 25 H66 M34 35 H58" stroke="#1f4d3c" stroke-width="5"/>
  <path d="M14 46 L42 66 L14 84Z M86 46 L58 66 L86 84Z" fill="#c9a247" stroke="#120d1c" stroke-width="4"/>
  <path d="M14 84 L44 62 Q50 58 56 62 L86 84Z" fill="#e6c572" stroke="#120d1c" stroke-width="4"/>
  <circle cx="50" cy="66" r="13" fill="#8d1f2d" stroke="#120d1c" stroke-width="4"/>
  <path d="M50 58.500 L52.200 63.600 L57.600 64 L53.400 67.500 L54.800 72.800 L50 69.900 L45.200 72.800 L46.600 67.500 L42.400 64 L47.800 63.600Z" fill="#fbf5e4"/>`;

const meta: GameMeta = {
  id: 'most-likely',
  name: 'Most Likely To',
  blurb: 'Vote in secret, then open the envelope. The winner drinks.',
  rules: [
    'Every round is an award: who is most likely to do it? Everyone votes in secret.',
    'The ballots are read out one by one, then the envelope is opened.',
    'Most votes takes the award and drinks a sip per vote. On a tie, everyone tied drinks.',
    'If the whole table agrees, the winner takes a shot (5 sips if shots are off).',
    'You may vote for yourself, but it costs you 1 extra sip.',
    'Every 5th award is a twist: vote for who is LEAST likely.',
    'Use − and + to calm the questions down or turn them up. The number next to a name counts votes received.',
  ],
  minPlayers: 3,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: true,
  order: 30,
  icon,
};

export default meta;
