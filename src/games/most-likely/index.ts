import '@fontsource/limelight/latin-400.css';
import '@fontsource/jost/latin-400.css';
import '@fontsource/jost/latin-600.css';
import './theme.css';
import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented, toggle } from '../../ui/widgets';
import type { GameDef } from '../types';
import { renderHero } from './art';
import {
  DEFAULT_SETTINGS,
  engine,
  parseSettings,
  type MLAction,
  type MLPriv,
  type MLPub,
  type MLSettings,
  type MLState,
  type RoundsOpt,
  type VoteTimerOpt,
} from './engine';
import meta from './meta';
import { renderResults } from './results';
import { createUI } from './ui';

const game: GameDef<MLState, MLAction, MLPub, MLPriv, MLSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) =>
      `${s.rounds === 'endless' ? 'Endless' : `${s.rounds} awards`} · ${s.ramp ? 'ramps up' : 'full level'} · ${s.voteTimerSec}s vote`,
    form(get, set, disabled) {
      return h(
        'div',
        { class: 'settings-form' },
        segmented<RoundsOpt>(
          'Awards',
          [
            { value: 10, text: '10' },
            { value: 15, text: '15' },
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
          { disabled, hint: 'Starts at Chill and climbs to tonight’s maximum level' },
        ),
        segmented<VoteTimerOpt>(
          'Vote timer (online)',
          [
            { value: 20, text: '20s' },
            { value: 30, text: '30s' },
            { value: 60, text: '60s' },
          ],
          () => get().voteTimerSec,
          (v) => set({ ...get(), night: parseRules(get().night), voteTimerSec: v }),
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
