import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented } from '../../ui/widgets';
import type { GameDef } from '../types';
import {
  DEFAULT_SETTINGS,
  engine,
  parseSettings,
  type RoundsOpt,
  type RuleSet,
  type SipAction,
  type SipPriv,
  type SipPub,
  type SipSettings,
  type SipState,
} from './engine';
import meta from './meta';
import { createUI } from './ui';

const game: GameDef<SipState, SipAction, SipPub, SipPriv, SipSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) => `${s.rounds === 'endless' ? 'Endless' : `${s.rounds} rounds`} · ${s.ruleSet === 'hardcore' ? 'Hardcore' : 'Classic'}`,
    form(get, set, disabled) {
      return h(
        'div',
        { class: 'settings-form' },
        segmented<RoundsOpt>(
          'Length (rounds, one turn each)',
          [
            { value: 5, text: '5' },
            { value: 10, text: '10' },
            { value: 20, text: '20' },
            { value: 'endless', text: 'Endless' },
          ],
          () => get().rounds,
          (v) => set({ ...get(), night: parseRules(get().night), rounds: v }),
          { disabled },
        ),
        segmented<RuleSet>(
          'Rule set',
          [
            { value: 'classic', text: 'Classic', sub: 'as written' },
            { value: 'hardcore', text: 'Hardcore', sub: 'double drinks' },
          ],
          () => get().ruleSet,
          (v) => set({ ...get(), night: parseRules(get().night), ruleSet: v }),
          { disabled },
        ),
      );
    },
  },
  engine,
  createUI,
};

export default game;
