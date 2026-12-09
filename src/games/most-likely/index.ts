import { parseRules } from '../../drink/night';
import { h } from '../../ui/dom';
import { segmented, toggle } from '../../ui/widgets';
import type { GameDef } from '../types';
import {
  DEFAULT_SETTINGS,
  engine,
  parseSettings,
  type MLAction,
  type MLPriv,
  type MLPub,
  type MLSettings,
  type MLState,
  type RoundsOpt,
  type VoteTimerOpt,
} from './engine';
import { createUI } from './ui';

/** Home-card icon: ballot card with question mark, crown/star spotlight, and shot glass. */
const icon = `
  <rect x="16" y="22" width="46" height="58" rx="9" transform="rotate(-8 39 51)" fill="#4fd1c5" stroke="#120d1c" stroke-width="4"/>
  <path d="M33 42 c0-7 13-8 13-1 c0 5-6 6-6 11" fill="none" stroke="#120d1c" stroke-width="5" stroke-linecap="round"/>
  <circle cx="40" cy="61" r="3.2" fill="#120d1c"/>
  <polygon points="56,36 86,36 80,78 62,78" transform="rotate(8 71 57)" fill="#ffb627" stroke="#120d1c" stroke-width="4" stroke-linejoin="round"/>
  <path d="M58 50 h24" transform="rotate(8 71 57)" stroke="#fff8e7" stroke-width="4" stroke-linecap="round"/>
  <path d="M62 14 l4 8 l9 3 l-9 3 l-4 8 l-4-8 l-9-3 l9-3z" fill="#ff2e93" stroke="#120d1c" stroke-width="3" stroke-linejoin="round"/>`;

const game: GameDef<MLState, MLAction, MLPub, MLPriv, MLSettings> = {
  id: 'most-likely',
  name: 'Most Likely To',
  blurb: 'Vote secretly on who fits the prompt — most votes drinks, unanimous takes a shot.',
  rules: [
    'Each round shows a "Who’s most likely to ...?" prompt — everyone votes secretly for one player.',
    'Self-voting is allowed, but adds a +1 sip "self-aware tax".',
    'The player(s) with the most votes drink sips equal to the votes they got (ties: all tied drink).',
    'Unanimous vote = "Unanimous!" — they take a shot (or 5 sips if shots are off).',
    'Every 5 rounds is a Hot take ("Who’s the LEAST likely to ...?") — most votes still drinks!',
  ],
  minPlayers: 3,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: true,
  order: 30,
  icon,
  settings: {
    defaults: DEFAULT_SETTINGS,
    parse: parseSettings,
    summary: (s) =>
      `${s.rounds === 'endless' ? 'Endless' : `${s.rounds} rounds`} · ${s.ramp ? 'ramps up' : 'full level'} · ${s.voteTimerSec}s vote`,
    form(get, set, disabled) {
      return h(
        'div',
        { class: 'settings-form' },
        segmented<RoundsOpt>(
          'Rounds',
          [
            { value: 10, text: '10' },
            { value: 15, text: '15' },
            { value: 20, text: '20' },
            { value: 30, text: '30' },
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
        segmented<VoteTimerOpt>(
          'Vote timer (online)',
          [
            { value: 20, text: '20s' },
            { value: 30, text: '30s' },
            { value: 60, text: '60s' },
          ],
          () => get().voteTimerSec,
          (v) => set({ ...get(), night: parseRules(get().night), voteTimerSec: v }),
          { disabled },
        ),
      );
    },
  },
  engine,
  createUI,
};

export default game;
