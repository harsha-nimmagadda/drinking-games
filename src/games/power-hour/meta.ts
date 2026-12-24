/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: a record with the minute running round its edge, and the arm on the last groove. */
const icon = `
  <circle cx="46" cy="54" r="40" fill="#11181d" stroke="#120d1c" stroke-width="4"/>
  <circle cx="46" cy="54" r="35" fill="none" stroke="#dfe5e6" stroke-width="4.5"/>
  <path d="M46 19A35 35 0 1 1 13 66" fill="none" stroke="#ff5b2e" stroke-width="6" stroke-linecap="round"/>
  <circle cx="46" cy="54" r="21" fill="#ff5b2e"/>
  <path d="M46 42V54L55 60" fill="none" stroke="#120d1c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M86 15L84 52L72 72" fill="none" stroke="#120d1c" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M86 15L84 52L72 72" fill="none" stroke="#dfe5e6" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="86" cy="14" r="9" fill="#8d9a9f" stroke="#120d1c" stroke-width="4"/>`;

const meta: GameMeta = {
  id: 'power-hour',
  name: 'Power Hour',
  blurb: 'One sip a minute, one record long. Twists drop in along the way.',
  rules: [
    'Everyone takes one sip when the record scratches: once a round, 60 rounds of 60 seconds for the classic hour.',
    'Every tenth round is water for everyone. Those are the split bars in the waveform.',
    'About every fifth round a twist slides in. Tap who it hits; tap again if you got it wrong. It is settled at the next chime.',
    'Rather have water? Press Water and your sips become water until you switch back.',
    'Anyone can pause. The host can skip a twist or end the game.',
    'Put your own playlist on and change the song every round.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 80,
  icon,
};

export default meta;
