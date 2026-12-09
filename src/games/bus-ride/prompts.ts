import type { Prompt } from '../../drink/content';

/**
 * Optional "or do a dare" flavour offered at the Dirty level when a guess is wrong. The core rules never depend on
 * these: taking the dare simply swaps the drink. Consensual, playful, tagged honestly.
 */
export const DARES: Prompt[] = [
  { id: 'br-d01', level: 4, text: 'Whisper something filthy-but-flattering to {left}. Ears only.', tags: ['sexual'] },
  { id: 'br-d02', level: 4, text: 'Give {right} your best slow, smouldering stare for ten seconds without laughing.' },
  { id: 'br-d03', level: 4, text: 'Describe your most memorable kiss in three sentences.', tags: ['sexual'] },
  { id: 'br-d04', level: 4, text: 'Take off one sock, one shoe, or one piece of jewellery in the sexiest way you can.', tags: ['stripping'] },
  { id: 'br-d05', level: 4, text: 'Give {b} a shoulder rub for thirty seconds (if they are up for it).', tags: ['touching'] },
  { id: 'br-d06', level: 4, text: 'Blow a kiss to the person you find most attractive at the table.', tags: ['kissing'] },
  { id: 'br-d07', level: 4, text: 'Confess your guiltiest flirting technique and demonstrate it on {b}.', tags: ['sexual'] },
  { id: 'br-d08', level: 4, text: 'Do your best sultry voice reading the back of your drink label.' },
  { id: 'br-d09', level: 4, text: 'Show the group the most flirty message in your phone (name hidden).', tags: ['phone', 'sexual'] },
  { id: 'br-d10', level: 4, text: 'Give {b} a compliment so cheesy it hurts, with full eye contact.' },
  { id: 'br-d11', level: 4, text: 'Take off your top layer: a jacket, hoodie, or shirt over another shirt. Underwear stays on!', tags: ['stripping'] },
  { id: 'br-d12', level: 4, text: 'Tell the table your best (or worst) chat-up line, then use it on {right}.' },
  { id: 'br-d13', level: 4, text: 'Kiss the back of {left}\'s hand like an old-time film star (with permission).', tags: ['kissing', 'touching'] },
  { id: 'br-d14', level: 4, text: 'Rate everyone at the table out of ten for kissability. Brave honesty only.', tags: ['sexual', 'kissing'] },
  { id: 'br-d15', level: 4, text: 'Do a ten-second seductive dance from your seat.', tags: ['physical'] },
  { id: 'br-d16', level: 4, text: 'Name the celebrity crush you will never admit to your friends.', tags: ['sexual'] },
];

export const DARE_BY_ID: ReadonlyMap<string, Prompt> = new Map(DARES.map((p) => [p.id, p]));
