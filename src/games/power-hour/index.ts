import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented, toggle } from '../../ui/widgets';
import type { GameDef } from '../types';
import {
  DEFAULT_SETTINGS,
  engine,
  parseSettings,
  type IntervalOpt,
  type PHAction,
  type PHPriv,
  type PHPub,
  type PHSettings,
  type PHState,
  type RoundsOpt,
} from './engine';
import { createUI } from './ui';

/** Home-card icon: a stopwatch with a beer-foam top and a drop of gold. */
const icon = `
  <rect x="42" y="8" width="16" height="9" rx="3" fill="#8a7fa8" stroke="#120d1c" stroke-width="4"/>
  <circle cx="50" cy="56" r="34" fill="#fff8e7" stroke="#120d1c" stroke-width="4.5"/>
  <circle cx="50" cy="56" r="26" fill="#ffb627" stroke="#120d1c" stroke-width="3"/>
  <path d="M50 56 L50 36" stroke="#120d1c" stroke-width="5" stroke-linecap="round"/>
  <path d="M50 56 L64 64" stroke="#ff2e93" stroke-width="5" stroke-linecap="round"/>
  <circle cx="50" cy="56" r="4.5" fill="#120d1c"/>
  <path d="M76 20 l5-5 m-4 9 l6-1" stroke="#120d1c" stroke-width="4" stroke-linecap="round"/>
  <path d="M30 22 c-3-6 4-10 9-6 c4-6 12-3 11 3 c-5 1-12 3-20 3z" fill="#fff8e7" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>`;

const game: GameDef<PHState, PHAction, PHPub, PHPriv, PHSettings> = {
  id: 'power-hour',
  name: 'Power Hour',
  blurb: 'A big timer, a sip every minute, and twist cards that shake up the table.',
  rules: [
    'Everyone takes a sip when the chime goes, once per round: 60 rounds of 60 seconds is the classic hour.',
    'Every few rounds a twist card appears. Tap the players it hits, or everyone takes it automatically.',
    'Feeling it? Tap "I\'m on water" next to your name and your sips stop counting.',
    'Anyone can pause (bathroom break!). The host can skip a twist or end the game.',
    'Put your own playlist on and change the song every round for the classic feel.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 80,
  icon,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) => `${s.rounds} rounds · every ${s.interval}s · ${Math.round((s.rounds * s.interval) / 60)} min${s.twists ? ' · twists' : ''}`,
    form(get, set, disabled) {
      const upd = (p: Partial<PHSettings>) => set({ ...get(), night: parseRules(get().night), ...p });
      return h(
        'div',
        { class: 'settings-form' },
        segmented<IntervalOpt>(
          'Time between sips',
          [30, 45, 60, 90].map((v) => ({ value: v as IntervalOpt, text: `${v}s` })),
          () => get().interval,
          (v) => upd({ interval: v }),
          { disabled },
        ),
        segmented<RoundsOpt>(
          'Rounds',
          [30, 60, 100].map((v) => ({ value: v as RoundsOpt, text: String(v) })),
          () => get().rounds,
          (v) => upd({ rounds: v }),
          { disabled },
        ),
        toggle('Twist cards', () => get().twists, (v) => upd({ twists: v }), { disabled, hint: 'A surprise rule or challenge about every fifth round' }),
      );
    },
  },
  engine,
  createUI,
};

export default game;
