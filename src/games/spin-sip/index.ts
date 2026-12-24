import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented, toggle } from '../../ui/widgets';
import type { GameDef } from '../types';
import {
  DEFAULT_SETTINGS,
  engine,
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
import { createUI } from './ui';

const MODE_LABELS: Record<SpinMode, string> = {
  wheel: 'Wheel',
  bottle: 'Bottle',
  roulette: 'Roulette',
};

const game: GameDef<SpinState, SpinAction, SpinPub, SpinPriv, SpinSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) =>
      `${MODE_LABELS[s.mode]} · ${s.rounds === 'endless' ? 'Endless' : `${s.rounds} rounds`} · ${s.ramp ? 'ramps up' : 'full level'}`,
    form(get, set, disabled) {
      return h(
        'div',
        { class: 'settings-form' },
        segmented<SpinMode>(
          'Game mode',
          [
            { value: 'wheel', text: '🎡 Wheel' },
            { value: 'bottle', text: '🍾 Bottle' },
            { value: 'roulette', text: '🥃 Roulette' },
          ],
          () => get().mode,
          (v) => set({ ...get(), night: parseRules(get().night), mode: v }),
          { disabled },
        ),
        segmented<RoundsOpt>(
          'Rounds (spins per player)',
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
          { disabled, hint: 'Starts at Chill and climbs evenly to your Tonight max level' },
        ),
      );
    },
  },
  engine,
  createUI,
};

export default game;
