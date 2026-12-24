import '@fontsource/dm-mono/latin-400.css';
import '@fontsource/dm-mono/latin-500.css';
import '@fontsource/unbounded/latin-800.css';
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
  type IntervalOpt,
  type PHAction,
  type PHPriv,
  type PHPub,
  type PHSettings,
  type PHState,
  type RoundsOpt,
} from './engine';
import meta from './meta';
import { renderResults } from './results';
import { createUI } from './ui';

const game: GameDef<PHState, PHAction, PHPub, PHPriv, PHSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) => `${s.rounds} rounds · ${s.interval} seconds each · ${Math.round((s.rounds * s.interval) / 60)} min${s.twists ? ' · twists' : ''}`,
    form(get, set, disabled) {
      const upd = (p: Partial<PHSettings>) => set({ ...get(), night: parseRules(get().night), ...p });
      return h(
        'div',
        { class: 'settings-form' },
        segmented<IntervalOpt>(
          'Seconds between chimes',
          [30, 45, 60, 90].map((v) => ({ value: v as IntervalOpt, text: String(v) })),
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
        toggle('Twist cards', () => get().twists, (v) => upd({ twists: v }), { disabled, hint: 'A rule or a challenge about every fifth round' }),
      );
    },
  },
  engine,
  createUI,
  renderHero,
  renderResults,
};

export default game;
