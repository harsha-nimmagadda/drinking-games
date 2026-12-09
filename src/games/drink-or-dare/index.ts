import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented, toggle } from '../../ui/widgets';
import type { GameDef } from '../types';
import {
  DEFAULT_SETTINGS,
  engine,
  parseSettings,
  type CheersOpt,
  type DoDAction,
  type DoDPriv,
  type DoDPub,
  type DoDSettings,
  type DoDState,
  type RoundsOpt,
} from './engine';
import { createUI } from './ui';

/** Home-card icon: clinking pint glass and shot glass with foam & dark #120d1c outlines. */
const icon = `
  <rect x="20" y="28" width="32" height="52" rx="7" transform="rotate(-10 36 54)" fill="#ffb627" stroke="#120d1c" stroke-width="4"/>
  <path d="M18 32 c-2-10 8-16 18-11 c6-8 18-6 18 5 c5 4 1 11-6 9 c-4 5-12 5-16 0 c-6 4-14 2-14-3z" transform="rotate(-10 36 32)" fill="#fff8e7" stroke="#120d1c" stroke-width="3.5" stroke-linejoin="round"/>
  <polygon points="56,42 84,42 79,80 61,80" transform="rotate(10 70 61)" fill="#ff2e93" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/>
  <path d="M52 16 l4 9 l9 4 l-9 4 l-4 9 l-4-9 l-9-4 l9-4z" fill="#b8ff3c" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>`;

const game: GameDef<DoDState, DoDAction, DoDPub, DoDPriv, DoDSettings> = {
  id: 'drink-or-dare',
  name: 'Drink or Dare',
  blurb: 'Take turns picking Truth or Dare — refuse and drink the penalty.',
  rules: [
    'Turns go round the table: pick Truth, Dare, or Surprise me.',
    'Complete the card or tap Drink instead to take the drink penalty (water swaps always count 0).',
    'Group cards hit everyone who did it; Round of Cheers hits the whole table.',
    'Levels climb from Chill up to your Tonight max — or nudge it with Turn it up / Calm down.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 10,
  icon,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) =>
      `${s.rounds === 'endless' ? 'Endless' : `${s.rounds} rounds`} · ${s.ramp ? 'ramps up' : 'full level'}${s.cheersEvery > 0 ? ` · cheers / ${s.cheersEvery}` : ''}`,
    form(get, set, disabled) {
      return h(
        'div',
        { class: 'settings-form' },
        segmented<RoundsOpt>(
          'Rounds (turns per player)',
          [
            { value: 3, text: '3' },
            { value: 5, text: '5' },
            { value: 10, text: '10' },
            { value: 'endless', text: 'Endless' },
          ],
          () => get().rounds,
          (v) => set({ ...get(), night: parseRules(get().night), rounds: v }),
          { disabled },
        ),
        toggle(
          'Ramp up the level',
          () => get().ramp,
          (v) => set({ ...get(), night: parseRules(get().night), ramp: v }),
          { disabled, hint: 'Starts at Chill and climbs evenly to your Tonight max level' },
        ),
        segmented<CheersOpt>(
          'Round of Cheers',
          [
            { value: 0, text: 'Off' },
            { value: 8, text: '8 turns' },
            { value: 12, text: '12 turns' },
            { value: 20, text: '20 turns' },
          ],
          () => get().cheersEvery,
          (v) => set({ ...get(), night: parseRules(get().night), cheersEvery: v }),
          { disabled },
        ),
      );
    },
  },
  engine,
  createUI,
};

export default game;
