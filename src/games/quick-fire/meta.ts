/** Name, rules and icon: the light part of the game, loaded with the home screen. */
import type { GameMeta } from '../types';

/** Home-card icon: a matchbox with a bomb on the label, and a lit match. */
const icon = `
  <g transform="rotate(-6 46 56)"><path d="M10 26H78V88H10Z" fill="#c9341f" stroke="#120d1c" stroke-width="4"/><path d="M17 33H71V81H17Z" fill="#f6e7c4"/><circle cx="43" cy="61" r="15" fill="#26407c"/><path d="M38 41H48V48H38Z" fill="#26407c"/><path d="M34 58Q36 51 41 50" stroke="#f6e7c4" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M10 80H78V88H10Z" fill="#5b2f26" stroke="#120d1c" stroke-width="3"/></g>
  <g transform="translate(80 36) rotate(18)"><path d="M-3.500 0H3.500V56H-3.500Z" fill="#e4c58c" stroke="#120d1c" stroke-width="3"/><path d="M0 -30C16 -12 15 4 9 10C5 15 -5 15 -9 10C-16 2 -11 -10 0 -30Z" fill="#f2b632" stroke="#120d1c" stroke-width="3.500" stroke-linejoin="round"/></g>`;

const meta: GameMeta = {
  id: 'quick-fire',
  name: 'Quick Fire',
  blurb: 'Five fast games in one tin. Strike the match, keep your nerve, don’t get burnt.',
  rules: [
    'Every round opens a new matchbox. Strike the match to start; whoever loses the round gets burnt and drinks.',
    'Hot Potato: say something that fits, then pass the bomb. The fuse is a secret. Whoever holds it when it blows drinks 3.',
    'Buzz Count: count round the table, one number each. Say “Buzz” instead of multiples of the number, and of numbers with it inside.',
    'Word Clash: five seconds to name something that fits. Freeze or repeat and drink 2.',
    'Reflex: wait for the flame, then tap. The slowest drinks 2, a tap too early costs 3. On one phone it is a challenge for the whole table.',
    'Rhyme Chain: keep rhyming. The first to run dry drinks 2.',
    'Anyone who drinks can take water instead. The night is won by whoever keeps the most boxes unburnt.',
  ],
  minPlayers: 2,
  maxPlayers: 16,
  passAndPlay: true,
  hiddenInfo: false,
  order: 90,
  icon,
};

export default meta;
