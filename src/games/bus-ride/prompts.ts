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
  // Expansion: +24 -> 40 at level 4
  { id: 'br-d17', level: 4, text: 'Give {left} a slow, dramatic wink across the table and hold it for three seconds.', tags: ['sexual'] },
  { id: 'br-d18', level: 4, text: 'Describe your dream romantic getaway in three spicy words.', tags: ['sexual'] },
  { id: 'br-d19', level: 4, text: 'Trace a tiny heart on {right}\'s palm with one finger (only if they are cool with it).', tags: ['touching', 'sexual'] },
  { id: 'br-d20', level: 4, text: 'Read the last three emojis in your recents and invent a steamy meaning for them.', tags: ['phone', 'sexual'] },
  { id: 'br-d21', level: 4, text: 'Reveal the boldest place you have ever snuck away to kiss someone.', tags: ['kissing', 'sexual'] },
  { id: 'br-d22', level: 4, text: 'Strike a five-second glamour-magazine pose right where you sit.', tags: ['physical', 'sexual'] },
  { id: 'br-d23', level: 4, text: 'Tell the table your biggest dating turn-off in the bedroom (keep it fun).', tags: ['sexual'] },
  { id: 'br-d24', level: 4, text: 'Take off one accessory, belt, or sock slowly like you are on stage. Underwear stays on!', tags: ['stripping'] },
  { id: 'br-d25', level: 4, text: 'Give {b} a dramatic soap-opera confession of secret love for ten seconds.', tags: ['sexual'] },
  { id: 'br-d26', level: 4, text: 'Kiss {right}\'s cheek softly — only if they say yes first!', tags: ['kissing', 'touching'] },
  { id: 'br-d27', level: 4, text: 'Name one thing someone can wear that immediately turns your head.', tags: ['sexual'] },
  { id: 'br-d28', level: 4, text: 'Show the contact name of the last person you flirted with by text (or admit if it was nobody).', tags: ['phone', 'sexual'] },
  { id: 'br-d29', level: 4, text: 'Give {left} a playful ten-second hand or forearm massage (with permission).', tags: ['touching'] },
  { id: 'br-d30', level: 4, text: 'Tell the group the worst pickup line that actually worked on you.', tags: ['sexual'] },
  { id: 'br-d31', level: 4, text: 'Whisper a cheeky compliment to {right} that makes them smile without telling the table what you said.', tags: ['sexual'] },
  { id: 'br-d32', level: 4, text: 'Share whether you prefer lights on, lights off, or mood lighting — and why.', tags: ['sexual'] },
  { id: 'br-d33', level: 4, text: 'Swap a jacket, cardigan, or hat with {b} for the rest of the round (if both agree).', tags: ['stripping'] },
  { id: 'br-d34', level: 4, text: 'Send a single winking emoji to your crush or partner right now.', tags: ['phone', 'call', 'sexual'] },
  { id: 'br-d35', level: 4, text: 'Tell the table the most embarrassing thing you have ever blurted out mid-flirt.', tags: ['sexual'] },
  { id: 'br-d36', level: 4, text: 'Hold unblinking eye contact with {b} while taking your next sip as dramatically as possible.', tags: ['sexual'] },
  { id: 'br-d37', level: 4, text: 'Name three things that put you instantly in a flirty mood.', tags: ['sexual'] },
  { id: 'br-d38', level: 4, text: 'Stand up and give the room a five-second runway walk with a wink at the end.', tags: ['physical', 'sexual'] },
  { id: 'br-d39', level: 4, text: 'Admit the funniest or weirdest song that has ever played during a hookup.', tags: ['sexual'] },
  { id: 'br-d40', level: 4, text: 'Pick who at the table has the smoothest voice and repeat their last sentence in your sultriest tone.', tags: ['sexual'] },
];

export const DARE_BY_ID: ReadonlyMap<string, Prompt> = new Map(DARES.map((p) => [p.id, p]));
