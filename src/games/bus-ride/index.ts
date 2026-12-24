import '@fontsource/overpass/latin-400.css';
import '@fontsource/overpass/latin-600.css';
import '@fontsource/overpass/latin-800.css';
import '@fontsource/overpass-mono/latin-600.css';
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
  type BusAction,
  type BusLen,
  type BusPriv,
  type BusPub,
  type BusSettings,
  type BusState,
  type PyramidOpt,
} from './engine';
import meta from './meta';
import { renderResults } from './results';
import { createUI } from './ui';

const game: GameDef<BusState, BusAction, BusPub, BusPriv, BusSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) => `${s.busLen} stops, ${s.pyramid === 'auto' ? 'automatic pyramid' : `${s.pyramid}-card pyramid`}${s.liar ? ', liar mode online' : ''}`,
    form(get, set, disabled) {
      const next = (patch: Partial<BusSettings>) => set({ ...get(), night: parseRules(get().night), ...patch });
      return h(
        'div',
        { class: 'settings-form' },
        segmented<BusLen>(
          'Stops on the bus (right guesses in a row)',
          [
            { value: 3, text: '3' },
            { value: 4, text: '4' },
            { value: 5, text: '5' },
          ],
          () => get().busLen,
          (v) => next({ busLen: v }),
          { disabled },
        ),
        segmented<PyramidOpt>(
          'Pyramid',
          [
            { value: 'auto', text: 'Auto' },
            { value: 10, text: '10 cards' },
            { value: 15, text: '15 cards' },
          ],
          () => get().pyramid,
          (v) => next({ pyramid: v }),
          { disabled },
        ),
        toggle('Liar mode', () => get().liar, (v) => next({ liar: v }), {
          disabled,
          hint: 'Only when everyone has their own phone: hands are secret and you may bluff a match.',
        }),
      );
    },
  },
  engine,
  createUI,
  renderHero,
  renderResults,
};

export default game;
