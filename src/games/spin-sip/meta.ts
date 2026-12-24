/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: the big wheel under its red pointer, with bulbs round the rim. */
const icon = `
  <path d="M36 76L26 96M64 76L74 96" stroke="#2c0f0a" stroke-width="7" stroke-linecap="round"/>
  <circle cx="50" cy="52" r="41" fill="#4a1d14" stroke="#2c0f0a" stroke-width="3"/>
  <g stroke="#4a1d14" stroke-width="2.2" stroke-linejoin="round">
    <path d="M50 52L50 21A31 31 0 0 1 71.9 30.100Z" fill="#d63a2f"/><path d="M50 52L71.9 30.100A31 31 0 0 1 81 52Z" fill="#fff3d6"/>
    <path d="M50 52L81 52A31 31 0 0 1 71.9 73.900Z" fill="#1c8f8a"/><path d="M50 52L71.9 73.900A31 31 0 0 1 50 83Z" fill="#fff3d6"/>
    <path d="M50 52L50 83A31 31 0 0 1 28.1 73.900Z" fill="#f0a422"/><path d="M50 52L28.1 73.900A31 31 0 0 1 19 52Z" fill="#fff3d6"/>
    <path d="M50 52L19 52A31 31 0 0 1 28.1 30.100Z" fill="#1c8f8a"/><path d="M50 52L28.1 30.100A31 31 0 0 1 50 21Z" fill="#fff3d6"/>
  </g>
  <g fill="#ffd66b"><circle cx="63.7" cy="18.9" r="2.7"/><circle cx="83.1" cy="38.3" r="2.7"/><circle cx="83.1" cy="65.7" r="2.7"/><circle cx="63.7" cy="85.1" r="2.7"/><circle cx="36.3" cy="85.1" r="2.7"/><circle cx="16.9" cy="65.7" r="2.7"/><circle cx="16.9" cy="38.3" r="2.7"/><circle cx="36.3" cy="18.9" r="2.7"/></g>
  <circle cx="50" cy="52" r="8" fill="#f0a422" stroke="#4a1d14" stroke-width="3"/>
  <path d="M40 4H60L50 30Z" fill="#d63a2f" stroke="#2c0f0a" stroke-width="3.5" stroke-linejoin="round"/>`;

const meta: GameMeta = {
  id: 'spin-sip',
  name: 'Spin & Sip',
  blurb: 'A fairground stall with a big wheel, a bottle on a barrel and six mystery glasses.',
  rules: [
    'Big wheel: flick it on your turn. The wedge says who drinks, or sets you a challenge to do instead.',
    'Bottle: spin it, and whoever it points at does the card or drinks.',
    'Mystery glasses: six on the shelf, one is loaded. Safe is a sip, loaded is a shot (5 sips with shots off), then the shelf is refilled.',
    'Anyone can swap a drink for water. It never counts as a drink.',
    'Nobody wins by drinking. The luckiest streak gets the top prize.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 60,
  icon,
};

export default meta;
