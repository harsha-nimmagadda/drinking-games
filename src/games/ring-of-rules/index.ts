import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented } from '../../ui/widgets';
import type { GameDef } from '../types';
import { DEFAULT_SETTINGS, engine, parseSettings, type DeckOpt, type RorAction, type RorPriv, type RorPub, type RorSettings, type RorState } from './engine';
import type { Preset } from './rules';
import { createUI } from './ui';

/** Home-card icon: a fan of cards around a cup. */
const icon = `
  <rect x="14" y="22" width="30" height="44" rx="5" transform="rotate(-24 29 44)" fill="#fff8e7" stroke="#120d1c" stroke-width="4"/>
  <rect x="56" y="22" width="30" height="44" rx="5" transform="rotate(24 71 44)" fill="#ff2e93" stroke="#120d1c" stroke-width="4"/>
  <rect x="35" y="14" width="30" height="44" rx="5" fill="#fff8e7" stroke="#120d1c" stroke-width="4"/>
  <path d="M50 24 c-6 6-11 10-11 15 c0 4 3 6 6 6 c2 0 4-1 5-3 c1 2 3 3 5 3 c3 0 6-2 6-6 c0-5-5-9-11-15z" fill="#d9264e" stroke="#120d1c" stroke-width="2.5" stroke-linejoin="round"/>
  <polygon points="26,60 74,60 66,92 34,92" fill="#ffb627" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/>
  <rect x="30" y="60" width="40" height="8" fill="#fff8e7" stroke="#120d1c" stroke-width="3"/>`;

const game: GameDef<RorState, RorAction, RorPub, RorPriv, RorSettings> = {
  id: 'ring-of-rules',
  name: 'Ring of Rules',
  blurb: 'Draw cards round the Cup: every rank is a rule, and the fourth king drinks it all.',
  rules: [
    'Players draw in turn from the ring of face-down cards around the Cup. Each rank is a rule shown under the card.',
    'Floor, Sky, Rhyme, Categories and Questions: tap who lost and they drink. Drinking mates drink along, even in chains.',
    '5 makes a Thumb Boss and 10 a Quiz Master until the next one is drawn; use the buttons when they strike.',
    'A Jack lets you type a house rule that stays on screen all game. Each King fills the Cup; the 4th king drinks it (a big finish).',
    'Wild turns the dial up, and Dirty level unlocks kissing and stripping rules (tagged, so your nope list is respected).',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 40,
  icon,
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
