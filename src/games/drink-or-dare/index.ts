import '@fontsource/anton/latin-400.css';
import '@fontsource/archivo/latin-500.css';
import '@fontsource/archivo/latin-800.css';
import './theme.css';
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
import { renderHero } from './hero';
import meta from './meta';
import { renderResults } from './results';
import { createUI } from './ui';

const game: GameDef<DoDState, DoDAction, DoDPub, DoDPriv, DoDSettings> = {
  ...meta,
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
  renderHero,
  renderResults,
};

export default game;
