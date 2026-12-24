import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented } from '../../ui/widgets';
import type { GameDef } from '../types';
import { DEFAULT_SETTINGS, engine, parseSettings, type DeckOpt, type RorAction, type RorPriv, type RorPub, type RorSettings, type RorState } from './engine';
import type { Preset } from './rules';
import meta from './meta';
import { createUI } from './ui';

const game: GameDef<RorState, RorAction, RorPub, RorPriv, RorSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) => `${s.preset === 'wild' ? 'Wild' : 'Classic'} rules · ${s.deck === 26 ? 'quick 26 cards' : 'full 52 cards'}`,
    form(get, set, disabled) {
      return h(
        'div',
        { class: 'settings-form' },
        segmented<Preset>(
          'Rule set',
          [
            { value: 'classic', text: 'Classic', sub: 'the standard rules' },
            { value: 'wild', text: 'Wild', sub: 'heavier, with extra dares' },
          ],
          () => get().preset,
          (v) => set({ ...get(), night: parseRules(get().night), preset: v }),
          { disabled },
        ),
        segmented<DeckOpt>(
          'Deck',
          [
            { value: 52, text: '52', sub: 'full deck' },
            { value: 26, text: '26', sub: 'quick' },
          ],
          () => get().deck,
          (v) => set({ ...get(), night: parseRules(get().night), deck: v }),
          { disabled },
        ),
      );
    },
  },
  engine,
  createUI,
};

export default game;
