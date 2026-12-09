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
import { createUI } from './ui';

/** Home-card icon: a lit bomb with a lightning bolt. */
const icon = `
  <circle cx="44" cy="58" r="28" fill="#2a2144" stroke="#120d1c" stroke-width="4"/>
  <ellipse cx="34" cy="48" rx="8" ry="5" fill="#6b5aa8" transform="rotate(-30 34 48)"/>
  <rect x="58" y="22" width="14" height="14" rx="3" fill="#8a8a9a" stroke="#120d1c" stroke-width="4" transform="rotate(35 65 29)"/>
  <path d="M68 28 q10-12 18-6" fill="none" stroke="#ffb627" stroke-width="4" stroke-linecap="round"/>
  <path d="M86 12 l3 8 l8 3 l-8 3 l-3 8 l-3-8 l-8-3 l8-3z" fill="#ff5a36" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>
  <path d="M50 44 l-12 18 h10 l-4 16 l16-22 h-10 l5-12z" fill="#b8ff3c" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>`;

const game: GameDef<QFState, QFAction, QFPub, QFPriv, QFSettings> = {
  id: 'quick-fire',
  name: 'Quick Fire',
  blurb: 'Fast mini-games: pass the bomb, count and buzz, name it, react. Loser drinks.',
  rules: [
    'Each round is a different mini-game; the loser drinks.',
    'Hot Potato Bomb: name things in the category and pass the phone. The hidden fuse decides who holds it when it blows (3 sips).',
    'Buzz Count: count round the table, saying "Buzz" on multiples of the number or numbers containing it.',
    'Category Clash: 5 seconds to name something. Repeat or freeze and you drink.',
    'Reflex: wait for green, then tap. Last one drinks, early tappers drink more. On one phone it is a physical challenge.',
    'Rhyme Chain: keep rhyming; the first to dry up drinks.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 90,
  icon,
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
