/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: the Boss's hat over two bone dice on a split pulp cover. */
const pips = (pts: [number, number][]) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="#7c1d1a"/>`).join('');

const icon = `
  <path d="M8 10H92V90H8Z" fill="#7c1d1a" stroke="#120d1c" stroke-width="4"/>
  <path d="M10 12H70L34 88H10Z" fill="#e0a526"/>
  <g transform="translate(33 66) rotate(-12)"><rect x="-17" y="-17" width="34" height="34" rx="7" fill="#f2e3c2" stroke="#120d1c" stroke-width="4"/>${pips([[-8, -8], [8, -8], [0, 0], [-8, 8], [8, 8]])}</g>
  <g transform="translate(70 64) rotate(14)"><rect x="-17" y="-17" width="34" height="34" rx="7" fill="#f2e3c2" stroke="#120d1c" stroke-width="4"/>${pips([[-7, -7], [7, 7]])}</g>
  <path d="M20 39Q50 47 80 39Q82 35 77 35L69 34L65 18Q62 13 56 16Q50 19 44 16Q38 13 35 18L31 34L23 35Q18 35 20 39Z" fill="#120d1c" stroke="#f2e3c2" stroke-width="2.500" stroke-linejoin="round"/>
  <path d="M33 29Q50 34 67 29L68 34Q50 39 32 34Z" fill="#d8392f"/>`;

const meta: GameMeta = {
  id: 'sip-dice',
  name: 'Sip Dice',
  blurb: 'Roll two dice: sevens, doubles and threes decide who drinks. Take the Boss’s hat.',
  rules: [
    'The first to roll a 3 is the Boss and wears the hat. Then turns go round: keep rolling while something happens, up to four times.',
    'Every 3 makes the Boss drink. Roll 1 + 2 and the hat is yours.',
    'Sum 7: the player on your left drinks 2. Sum 11: the one on your right drinks 2, and you drink 1.',
    'Sum 9: everyone drinks 1, or you pick one player to drink 2.',
    'Doubles: hand out that many sips. Double 1 (snake eyes): make a house rule, or draw a dare at Dirty.',
    'Nothing happens? That is a dud: drink 1 and pass the dice. Hardcore doubles every drink.',
    'Anyone who drinks can take water instead. Whoever wears the hat longest gets the front cover.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 70,
  icon,
};

export default meta;
