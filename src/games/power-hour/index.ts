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
import meta from './meta';
import { createUI } from './ui';

const game: GameDef<PHState, PHAction, PHPub, PHPriv, PHSettings> = {
  ...meta,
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
