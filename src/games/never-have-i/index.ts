import '@fontsource/archivo-narrow/latin-500.css';
import '@fontsource/archivo-narrow/latin-700.css';
import '@fontsource/special-elite/latin-400.css';
import './theme.css';
import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented, toggle } from '../../ui/widgets';
import type { GameDef } from '../types';
import {
  DEFAULT_SETTINGS,
  engine,
  parseSettings,
  type NHAction,
  type NHPriv,
  type NHPub,
  type NHSettings,
  type NHState,
  type RoundsOpt,
  type TimerOpt,
} from './engine';
import meta from './meta';
import { renderHero } from './art';
import { renderResults } from './results';
import { createUI } from './ui';

const game: GameDef<NHState, NHAction, NHPub, NHPriv, NHSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) =>
      `${s.rounds === 'endless' ? 'Endless' : `${s.rounds} rounds`} · ${s.ramp ? 'ramps up' : 'full level'} · ${s.answerTimer === 0 ? 'no timer' : `${s.answerTimer}s timer`}`,
    form(get, set, disabled) {
      return h(
        'div',
        { class: 'settings-form' },
        segmented<RoundsOpt>(
          'Rounds',
          [
            { value: 10, text: '10' },
            { value: 20, text: '20' },
            { value: 30, text: '30' },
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
        segmented<TimerOpt>(
          'Answer timer (online only)',
          [
            { value: 20, text: '20s' },
            { value: 30, text: '30s' },
            { value: 60, text: '60s' },
            { value: 0, text: 'Off' },
          ],
          () => get().answerTimer,
          (v) => set({ ...get(), night: parseRules(get().night), answerTimer: v }),
          { disabled },
        ),
      );
    },
  },
  engine,
  createUI,
  renderHero,
  renderResults,
};

export default game;
