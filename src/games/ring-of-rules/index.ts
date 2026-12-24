import '@fontsource/grenze-gotisch/latin-600.css';
import '@fontsource/alegreya/latin-400.css';
import '@fontsource/alegreya/latin-700.css';
import './theme.css';
import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented } from '../../ui/widgets';
import type { GameDef } from '../types';
import { renderHero } from './art';
import { DEFAULT_SETTINGS, engine, parseSettings, type DeckOpt, type RorAction, type RorPriv, type RorPub, type RorSettings, type RorState } from './engine';
import type { Preset } from './rules';
import meta from './meta';
import { renderResults } from './results';
import { createUI } from './ui';

const game: GameDef<RorState, RorAction, RorPub, RorPriv, RorSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) => `${s.preset === 'wild' ? 'Wild' : 'Classic'} rules · ${s.deck === 26 ? '26 cards' : '52 cards'}`,
    form(get, set, disabled) {
      return h(
        'div',
        { class: 'settings-form' },
        segmented<Preset>(
          'Rule set',
          [
            { value: 'classic', text: 'Classic', sub: 'the rules you know' },
            { value: 'wild', text: 'Wild', sub: 'bigger drinks, extra dares' },
          ],
          () => get().preset,
          (v) => set({ ...get(), night: parseRules(get().night), preset: v }),
          { disabled },
        ),
        segmented<DeckOpt>(
          'Deck',
          [
            { value: 52, text: '52 cards', sub: 'a long night' },
            { value: 26, text: '26 cards', sub: 'quick, all four kings' },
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
  renderHero,
  renderResults,
};

export default game;
