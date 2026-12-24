import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented } from '../../ui/widgets';
import type { GameDef } from '../types';
import {
  DEFAULT_SETTINGS,
  engine,
  MINI_IDS,
  MINI_NAMES,
  parseSettings,
  type Difficulty,
  type MiniId,
  type QFAction,
  type QFPriv,
  type QFPub,
  type QFSettings,
  type QFState,
  type RoundsOpt,
} from './engine';
import meta from './meta';
import { createUI } from './ui';

const game: GameDef<QFState, QFAction, QFPub, QFPriv, QFSettings> = {
  ...meta,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) => `${s.rounds} rounds · ${s.minis.length === MINI_IDS.length ? 'all minis' : `${s.minis.length} minis`} · ${s.difficulty}`,
    form(get, set, disabled) {
      const toggles = h('div', { class: 'field' }, h('div', { class: 'field-label', text: 'Mini-games in the mix' }));
      const row = h('div', { class: 'segmented', attrs: { role: 'group', 'aria-label': 'Mini-games' }, });
      row.style.flexWrap = 'wrap';
      const draw = () => {
        row.replaceChildren(
          ...MINI_IDS.map((id: MiniId) => {
            const on = get().minis.includes(id);
            const b = h('button', {
              class: `seg${on ? ' on' : ''}`,
              text: MINI_NAMES[id],
              attrs: { type: 'button', 'aria-pressed': String(on) },
              on: {
                click: () => {
                  const cur = get().minis;
                  const next = on ? cur.filter((m) => m !== id) : MINI_IDS.filter((m) => m === id || cur.includes(m));
                  // Never allow an empty mix.
                  if (next.length === 0) return;
                  set({ ...get(), night: parseRules(get().night), minis: next });
                  draw();
                },
              },
            });
            b.disabled = disabled;
            return b;
          }),
        );
      };
      draw();
      toggles.append(row);
      return h(
        'div',
        { class: 'settings-form' },
        toggles,
        segmented<RoundsOpt>(
          'Rounds',
          [
            { value: 5, text: '5' },
            { value: 10, text: '10' },
            { value: 20, text: '20' },
          ],
          () => get().rounds,
          (v) => set({ ...get(), night: parseRules(get().night), rounds: v }),
          { disabled },
        ),
        segmented<Difficulty>(
          'Difficulty',
          [
            { value: 'normal', text: 'Normal', sub: 'Long fuse, buzz on 7' },
            { value: 'hard', text: 'Hard', sub: 'Short fuse, random buzz number' },
          ],
          () => get().difficulty,
          (v) => set({ ...get(), night: parseRules(get().night), difficulty: v }),
          { disabled },
        ),
      );
    },
  },
  engine,
  createUI,
};

export default game;
