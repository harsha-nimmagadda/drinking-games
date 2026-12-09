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
import { createUI } from './ui';

/** Home-card icon: two chunky dice (a six and a five) with dark outlines. */
const pips = (cx: number, cy: number, pts: [number, number][], fill: string) =>
  pts.map(([x, y]) => `<circle cx="${cx + x}" cy="${cy + y}" r="4.2" fill="${fill}"/>`).join('');
const icon = `
  <rect x="10" y="30" width="46" height="46" rx="10" transform="rotate(-12 33 53)" fill="#fff8e7" stroke="#120d1c" stroke-width="4"/>
  <g transform="rotate(-12 33 53)">${pips(33, 53, [[-11, -11], [11, -11], [-11, 0], [11, 0], [-11, 11], [11, 11]], '#120d1c')}</g>
  <rect x="48" y="22" width="42" height="42" rx="9" transform="rotate(14 69 43)" fill="#ff2e93" stroke="#120d1c" stroke-width="4"/>
  <g transform="rotate(14 69 43)">${pips(69, 43, [[-10, -10], [10, -10], [0, 0], [-10, 10], [10, 10]], '#fff8e7')}</g>
  <path d="M78 8 l2.5 6 l6 2.5 l-6 2.5 l-2.5 6 l-2.5-6 l-6-2.5 l6-2.5z" fill="#b8ff3c" stroke="#120d1c" stroke-width="2.5" stroke-linejoin="round"/>`;

const game: GameDef<SipState, SipAction, SipPub, SipPriv, SipSettings> = {
  id: 'sip-dice',
  name: 'Sip Dice',
  blurb: 'Roll two dice: sevens, doubles and threes decide who drinks. Take the Boss crown.',
  rules: [
    'First to roll a 3 on either die is the Boss. Then turns go round: tap Roll and keep rolling while something happens.',
    'Each 3 makes the Boss drink. 7: left drinks 2. 11: right drinks 2. 9: Social (everyone drinks) or point at someone. 1+2: take the Boss crown.',
    'Doubles: hand out that many sips as you like. Snake eyes (1+1): make a new rule, or at Dirty, draw a dare. 5+6: High roller.',
    'Nothing happens? Dud: you drink 1 and the dice move on. Hardcore doubles every drink.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 70,
  icon,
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
