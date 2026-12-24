import '@fontsource/chango/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import './theme.css';
import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented, toggle } from '../../ui/widgets';
import type { GameDef } from '../types';
import { renderHero } from './art';
import {
  DEFAULT_SETTINGS,
  engine,
  MODE_LABELS,
  parseSettings,
  type RoundsOpt,
  type SpinAction,
  type SpinMode,
  type SpinPriv,
  type SpinPub,
  type SpinSettings,
  type SpinState,
} from './engine';
import meta from './meta';
import { renderResults } from './results';
import { createUI } from './ui';

const game: GameDef<SpinState, SpinAction, SpinPub, SpinPriv, SpinSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) =>
      `${MODE_LABELS[s.mode]} · ${s.rounds === 'endless' ? 'Endless' : `${s.rounds} turns each`} · ${s.ramp ? 'ramps up' : 'full level'}`,
    form(get, set, disabled) {
      return h(
        'div',
        { class: 'settings-form' },
        segmented<SpinMode>(
          'Attraction',
          [
            { value: 'wheel', text: 'Big wheel' },
            { value: 'bottle', text: 'Bottle' },
            { value: 'roulette', text: 'Mystery glasses' },
          ],
          () => get().mode,
          (v) => set({ ...get(), night: parseRules(get().night), mode: v }),
          { disabled },
        ),
        segmented<RoundsOpt>(
          'Turns each',
          [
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
          { disabled, hint: 'Starts at Chill and climbs to tonight’s maximum level' },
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
