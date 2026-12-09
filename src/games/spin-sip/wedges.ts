import type { Prompt } from '../../drink/content';
import type { Drink } from '../../drink/drinks';

export type WedgeKind =
  | 'self'      // Spinner drinks {drink}
  | 'left'      // Left neighbour drinks {drink}
  | 'right'     // Right neighbour drinks {drink}
  | 'pick'      // Spinner picks someone via seatPicker, then WhoDrinks
  | 'everyone'  // All live players drink {drink}
  | 'both'      // Spinner + target {b} drink {drink}
  | 'target'    // Target {b} drinks {drink}
  | 'challenge' // Complete prompt/truth/dare or drink penalty
  | 'safe'      // No drinks, safe skip
  | 'double';   // Next drinking spin is 2x sips

export interface WedgePrompt extends Prompt {
  kind: WedgeKind;
  /** Short 1-3 word label drawn on the SVG wheel slice. */
  label: string;
  /** True for wedges that require shots (excluded when NightRules.shots is false). */
  shotsOnly?: boolean;
  /** For kind === 'pick': 'other' excludes spinner (default), 'any' allows spinner too. */
  pickRule?: 'other' | 'any';
}

const sip = (n: number): Drink => ({ k: 'sip', n });
const shot: Drink = { k: 'shot' };
const finish: Drink = { k: 'finish' };

export const WEDGES: readonly WedgePrompt[] = [
  // ================= LEVEL 1: CHILL (28 wedges) =================
  { id: 'w1-you-1', level: 1, kind: 'self', label: 'You drink', text: 'Wheel spoke! {a}, take {drink}.', drink: sip(2) },
  { id: 'w1-you-2', level: 1, kind: 'self', label: 'Sip & smile', text: 'Cheers to you, {a}! Take {drink} and flash your best smile.', drink: sip(1) },
  { id: 'w1-you-3', level: 1, kind: 'self', label: 'Tax time', text: 'Bar tax! {a}, pay {drink} to the party gods.', drink: sip(2) },
  { id: 'w1-left-1', level: 1, kind: 'left', label: 'Left drinks', text: 'Pass the love left! {left} drinks {drink}.', drink: sip(2) },
  { id: 'w1-left-2', level: 1, kind: 'left', label: 'Leftie sip', text: 'Lucky left seat! {left}, take {drink}.', drink: sip(1) },
  { id: 'w1-right-1', level: 1, kind: 'right', label: 'Right drinks', text: 'Right-hand rule! {right} drinks {drink}.', drink: sip(2) },
  { id: 'w1-right-2', level: 1, kind: 'right', label: 'Rightie sip', text: 'Hey {right}, the wheel picked you for {drink}.', drink: sip(1) },
  { id: 'w1-pick-1', level: 1, kind: 'pick', label: 'Pick someone', text: '{a} gets to pick anyone at the table to drink {drink}!', drink: sip(2), pickRule: 'other' },
  { id: 'w1-pick-2', level: 1, kind: 'pick', label: 'Gift a sip', text: 'Feeling generous, {a}? Hand out {drink} to someone.', drink: sip(2), pickRule: 'other' },
  { id: 'w1-all-1', level: 1, kind: 'everyone', label: 'Everyone!', text: 'Everyone drinks {drink}! Glasses in the air!', drink: sip(1) },
  { id: 'w1-all-2', level: 1, kind: 'everyone', label: 'Social! Cheers', text: 'Social! Cheers around the table — {all} takes {drink}.', drink: sip(2) },
  { id: 'w1-all-3', level: 1, kind: 'everyone', label: 'Table toast', text: '{a} makes a quick toast and {all} drinks {drink}!', drink: sip(1) },
  { id: 'w1-safe-1', level: 1, kind: 'safe', label: 'Safe!', text: 'Skip — you’re safe! Enjoy the free pass, {a}.' },
  { id: 'w1-safe-2', level: 1, kind: 'safe', label: 'Dry spell', text: 'Miracle dodge! No drinks for anyone this spin.' },
  { id: 'w1-dbl-1', level: 1, kind: 'double', label: '2× Next!', text: 'Double the next one! Whoever drinks on the next spin takes twice the sips.' },
  { id: 'w1-both-1', level: 1, kind: 'both', label: 'Cheers buddy', text: 'Clink glasses with {b}! You both drink {drink}.', drink: sip(2), min: 2 },
  { id: 'w1-both-2', level: 1, kind: 'both', label: 'Swap drinks', text: 'Swap drinks with {b} for a sip — you both take {drink}!', drink: sip(1), min: 2 },
  { id: 'w1-cat-1', level: 1, kind: 'pick', label: 'Categories', text: 'Categories! {a} names a category (e.g. pizza toppings). First to freeze drinks {drink}.', drink: sip(2), pickRule: 'any' },
  { id: 'w1-rhyme-1', level: 1, kind: 'pick', label: 'Rhyme time', text: 'Rhyme time! {a} drops a word — go round the table until someone stalls and drinks {drink}.', drink: sip(2), pickRule: 'any' },
  { id: 'w1-rule-1', level: 1, kind: 'challenge', label: 'Make a rule', text: 'Make a fun rule for the table (no pointing, say "cheers" first, etc.) — or drink {drink}.', drink: sip(2) },
  { id: 'w1-truth-1', level: 1, kind: 'challenge', label: 'Truth or drink', text: 'Truth or drink! Answer a fast question from {b}, or drink {drink}.', drink: sip(2) },
  { id: 'w1-truth-2', level: 1, kind: 'challenge', label: 'Hot seat Q', text: 'Tell the table your worst travel or work fail, or take {drink}.', drink: sip(2) },
  { id: 'w1-dare-1', level: 1, kind: 'challenge', label: 'Accent round', text: 'Speak in a fake accent until your next turn, or drink {drink} now.', drink: sip(2) },
  { id: 'w1-dare-2', level: 1, kind: 'challenge', label: 'Compliment', text: 'Give {b} an overly dramatic movie-trailer compliment, or drink {drink}.', drink: sip(2) },
  { id: 'w1-pick-tall', level: 1, kind: 'pick', label: 'Tallest sips', text: 'Tap the tallest person at the table — they drink {drink}.', drink: sip(2), pickRule: 'any' },
  { id: 'w1-pick-shoe', level: 1, kind: 'pick', label: 'Best kicks', text: 'Tap whoever has the freshest outfit or shoes tonight — cheers with {drink}!', drink: sip(1), pickRule: 'any' },
  { id: 'w1-target-1', level: 1, kind: 'target', label: 'Sniped!', text: 'Surprise! {b} catches a stray from the wheel and drinks {drink}.', drink: sip(2), min: 2 },
  { id: 'w1-dare-3', level: 1, kind: 'challenge', label: 'No hands!', text: 'Take a tiny sip with your non-dominant hand, or take {drink} normally.', drink: sip(2), tags: ['physical'] },

  // ================= LEVEL 2: ROWDY (28 wedges) =================
  { id: 'w2-you-1', level: 2, kind: 'self', label: 'Big gulp', text: 'Oof, bad spin! {a}, take {drink}.', drink: sip(3) },
  { id: 'w2-you-2', level: 2, kind: 'self', label: 'Spin penalty', text: 'The wheel demands tribute! {a} drinks {drink}.', drink: sip(4) },
  { id: 'w2-left-1', level: 2, kind: 'left', label: 'Left soaked', text: '{left} gets roasted by the wheel — drink {drink}!', drink: sip(3) },
  { id: 'w2-right-1', level: 2, kind: 'right', label: 'Right soaked', text: 'Sorry {right}, wrong seat! Drink {drink}.', drink: sip(3) },
  { id: 'w2-pick-1', level: 2, kind: 'pick', label: 'Target lock', text: '{a}, pick someone who’s been way too quiet and send them {drink}.', drink: sip(3), pickRule: 'other' },
  { id: 'w2-pick-2', level: 2, kind: 'pick', label: 'Roast & sip', text: 'Give a one-sentence roast to someone and tap them — they drink {drink}.', drink: sip(3), pickRule: 'other' },
  { id: 'w2-all-1', level: 2, kind: 'everyone', label: 'Waterfall!', text: 'Waterfall! {a} starts — nobody stops drinking until the person before them stops ({drink} min)!', drink: sip(3) },
  { id: 'w2-all-2', level: 2, kind: 'everyone', label: 'Group roast', text: 'Everyone who has ever texted an ex after midnight drinks {drink} — or just {all} cheers!', drink: sip(2) },
  { id: 'w2-dbl-1', level: 2, kind: 'double', label: '2× Stakes!', text: 'Double the next one! Next drink wedge hits twice as hard.' },
  { id: 'w2-both-1', level: 2, kind: 'both', label: 'Drink swap', text: 'Swap cups with {b} for the next 2 minutes and both take {drink}!', drink: sip(2), min: 2 },
  { id: 'w2-both-2', level: 2, kind: 'both', label: 'Eye contact', text: 'Hold unblinking eye contact with {b} while you both drink {drink}.', drink: sip(2), min: 2 },
  { id: 'w2-truth-1', level: 2, kind: 'challenge', label: 'Truth or drink', text: 'Name the pettiest reason you ever ghosted or ditched someone, or drink {drink}.', drink: sip(3) },
  { id: 'w2-truth-2', level: 2, kind: 'challenge', label: 'Search history', text: 'Read your last 3 search queries out loud, or drink {drink}!', drink: sip(3), tags: ['phone'] },
  { id: 'w2-truth-3', level: 2, kind: 'challenge', label: 'Last DM', text: 'Read the last non-work DM you sent out loud (no names needed), or take {drink}.', drink: sip(3), tags: ['phone'] },
  { id: 'w2-truth-4', level: 2, kind: 'challenge', label: 'Red flag', text: 'Admit your biggest dating red flag right now, or drink {drink}.', drink: sip(3) },
  { id: 'w2-dare-1', level: 2, kind: 'challenge', label: 'Text roulette', text: 'Send "we need to talk" to a group chat you’re in, or drink {drink}.', drink: sip(3), tags: ['phone', 'call'] },
  { id: 'w2-dare-2', level: 2, kind: 'challenge', label: 'Impression', text: 'Do a 10-second impression of {b} until someone guesses it, or drink {drink}.', drink: sip(3) },
  { id: 'w2-dare-3', level: 2, kind: 'challenge', label: 'Photo reveal', text: 'Show the 5th photo in your camera roll to the table, or drink {drink}.', drink: sip(3), tags: ['phone'] },
  { id: 'w2-dare-4', level: 2, kind: 'challenge', label: 'T-Rex arms', text: 'Keep your elbows glued to your ribs for two full turns, or drink {drink}.', drink: sip(3), tags: ['physical'] },
  { id: 'w2-cat-1', level: 2, kind: 'pick', label: 'Bad excuse', text: 'Round of bad excuses for calling in sick! Worst one (tapped by {a}) drinks {drink}.', drink: sip(3), pickRule: 'any' },
  { id: 'w2-cat-2', level: 2, kind: 'pick', label: 'Thumb war', text: 'Thumb war between {a} and {b}! Loser takes {drink} — tap who lost.', drink: sip(3), pickRule: 'any', tags: ['touching'] },
  { id: 'w2-safe-1', level: 2, kind: 'safe', label: 'Vip pass', text: 'VIP pass! Skip — you’re safe this round, {a}.' },
  { id: 'w2-rule-1', level: 2, kind: 'challenge', label: 'Table rule', text: 'Invent a forbidden word for the night (everyone who says it drinks), or take {drink}.', drink: sip(3) },
  { id: 'w2-target-1', level: 2, kind: 'target', label: 'Sniper!', text: 'The wheel locks onto {b}! Drink {drink}, {b}.', drink: sip(3), min: 2 },
  { id: 'w2-dare-5', level: 2, kind: 'challenge', label: 'Sing it!', text: 'Belt out the chorus of your guilty-pleasure song, or drink {drink}.', drink: sip(3) },
  { id: 'w2-pick-3', level: 2, kind: 'pick', label: 'Most chaotic', text: 'Tap whoever has the most chaotic energy tonight — they drink {drink}!', drink: sip(3), pickRule: 'any' },
  { id: 'w2-truth-5', level: 2, kind: 'challenge', label: 'Confession', text: 'Confess something petty you blamed on someone else, or drink {drink}.', drink: sip(3) },
  { id: 'w2-dare-6', level: 2, kind: 'challenge', label: 'Voice note', text: 'Send a dramatic 5-second voice note to a friend saying "they found out", or drink {drink}.', drink: sip(3), tags: ['phone', 'call'] },

  // ================= LEVEL 3: WASTED (26 wedges) =================
  { id: 'w3-shot-1', level: 3, kind: 'self', shotsOnly: true, label: 'Shot!', text: 'SHOT! {a}, knock back {drink}!', drink: shot },
  { id: 'w3-shot-2', level: 3, kind: 'pick', shotsOnly: true, label: 'Gift a shot', text: 'You’re the bartender! Pick someone to take {drink}!', drink: shot, pickRule: 'other' },
  { id: 'w3-shot-3', level: 3, kind: 'left', shotsOnly: true, label: 'Left shot!', text: 'Boom! {left} takes {drink}!', drink: shot },
  { id: 'w3-shot-4', level: 3, kind: 'right', shotsOnly: true, label: 'Right shot!', text: 'Boom! {right} takes {drink}!', drink: shot },
  { id: 'w3-finish-1', level: 3, kind: 'self', shotsOnly: true, label: 'Finish cup', text: 'Bottoms up, {a}! {drink} right now!', drink: finish },
  { id: 'w3-you-1', level: 3, kind: 'self', label: 'Heavy pour', text: 'No mercy from the wheel! {a} drinks {drink}.', drink: sip(5) },
  { id: 'w3-you-2', level: 3, kind: 'self', label: 'Four-count', text: 'Count to four while sipping — {a} takes {drink}.', drink: sip(4) },
  { id: 'w3-all-1', level: 3, kind: 'everyone', label: 'Mega cheers', text: 'Big social! Everyone at the table drinks {drink}!', drink: sip(3) },
  { id: 'w3-all-2', level: 3, kind: 'everyone', label: 'Chaos round', text: 'Raise ’em high! {all} takes {drink} right now.', drink: sip(4) },
  { id: 'w3-pick-1', level: 3, kind: 'pick', label: 'Heavy hit', text: '{a} picks a victim for {drink} — no whining!', drink: sip(5), pickRule: 'other' },
  { id: 'w3-pick-2', level: 3, kind: 'pick', label: 'Staring game', text: 'Staring contest between {a} and {b}! First to blink or laugh drinks {drink}.', drink: sip(4), pickRule: 'any' },
  { id: 'w3-both-1', level: 3, kind: 'both', label: 'Double down', text: 'You and {b} lock arms and both drink {drink}!', drink: sip(3), min: 2, tags: ['touching'] },
  { id: 'w3-both-2', level: 3, kind: 'both', label: 'Twin pours', text: 'Trade seats with {b} for the rest of the round and both take {drink}!', drink: sip(3), min: 2, tags: ['physical'] },
  { id: 'w3-dbl-1', level: 3, kind: 'double', label: '2× Chaos!', text: 'Double the next one! Next drink spin is doubled!' },
  { id: 'w3-truth-1', level: 3, kind: 'challenge', label: 'No filter', text: 'Who at this table would you trust least with a secret? Answer or drink {drink}.', drink: sip(4) },
  { id: 'w3-truth-2', level: 3, kind: 'challenge', label: 'Screen time', text: 'Show your phone’s weekly screen-time report to the table, or drink {drink}.', drink: sip(4), tags: ['phone'] },
  { id: 'w3-truth-3', level: 3, kind: 'challenge', label: 'Drunk story', text: 'Tell the most embarrassing night-out story you’ve kept quiet, or drink {drink}.', drink: sip(4) },
  { id: 'w3-dare-1', level: 3, kind: 'challenge', label: 'Mystery mix', text: 'Let {b} add a splash of any mixer on the table to your cup and sip it, or drink {drink} of yours.', drink: sip(4), tags: ['gross', 'messy'] },
  { id: 'w3-dare-2', level: 3, kind: 'challenge', label: 'Wall sit', text: 'Hold a wall sit for 20 seconds while the table counts, or drink {drink}.', drink: sip(4), tags: ['physical'] },
  { id: 'w3-dare-3', level: 3, kind: 'challenge', label: 'Bark outside', text: 'Step to the doorway/window and yell "I love Mondays!", or drink {drink}.', drink: sip(4), tags: ['outside'] },
  { id: 'w3-dare-4', level: 3, kind: 'challenge', label: 'Ice cube', text: 'Hold an ice cube in your mouth until it melts halfway, or drink {drink}.', drink: sip(4), tags: ['gross'] },
  { id: 'w3-dare-5', level: 3, kind: 'challenge', label: 'Prank call', text: 'Call a close friend and pitch them a fake MLM for 15 seconds, or drink {drink}.', drink: sip(4), tags: ['phone', 'call'] },
  { id: 'w3-cat-1', level: 3, kind: 'pick', label: 'Rapid fire', text: 'Rapid-fire drinks! Name 5 cocktails in 8 seconds or tap the loser for {drink}.', drink: sip(4), pickRule: 'any' },
  { id: 'w3-target-1', level: 3, kind: 'target', label: 'Direct hit', text: 'Direct hit on {b}! Take {drink}.', drink: sip(4), min: 2 },
  { id: 'w3-safe-1', level: 3, kind: 'safe', label: 'Breathe!', text: 'Lucky break — you’re safe this turn, {a}!' },
  { id: 'w3-dare-6', level: 3, kind: 'challenge', label: 'Sock swap', text: 'Swap one sock with {b} for 2 rounds, or both drink {drink}.', drink: sip(3), tags: ['gross', 'stripping'], min: 2 },

  // ================= LEVEL 4: DIRTY (26 wedges) =================
  { id: 'w4-kiss-1', level: 4, kind: 'challenge', label: 'Kiss or drink', text: 'Kiss someone at the table (consensually!) or drink {drink}.', drink: sip(4), tags: ['kissing'], min: 2 },
  { id: 'w4-kiss-2', level: 4, kind: 'challenge', label: 'Cheek kiss', text: 'Give {b} a slow kiss on the cheek or neck (if they’re down), or drink {drink}.', drink: sip(4), tags: ['kissing', 'touching'], min: 2 },
  { id: 'w4-kiss-3', level: 4, kind: 'challenge', label: '7 seconds', text: 'Make out with someone willing for 7 seconds, or take {drink}!', drink: sip(5), tags: ['kissing', 'sexual'], min: 2 },
  { id: 'w4-strip-1', level: 4, kind: 'challenge', label: 'Lose a layer', text: 'Take off one piece of clothing (down to underwear max), or drink {drink}.', drink: sip(4), tags: ['stripping'] },
  { id: 'w4-strip-2', level: 4, kind: 'challenge', label: 'Shirt off?', text: 'Flash an abs/chest check or lose a top layer for 2 rounds, or drink {drink}.', drink: sip(4), tags: ['stripping'] },
  { id: 'w4-touch-1', level: 4, kind: 'challenge', label: 'Lap dance', text: 'Give {b} a 10-second playful lap dance (if they consent!), or drink {drink}.', drink: sip(4), tags: ['touching', 'sexual'], min: 2 },
  { id: 'w4-touch-2', level: 4, kind: 'challenge', label: 'Massage', text: 'Give {b} a 15-second shoulder/neck massage while whispering a compliment, or drink {drink}.', drink: sip(3), tags: ['touching'], min: 2 },
  { id: 'w4-touch-3', level: 4, kind: 'challenge', label: 'Sit close', text: 'Sit on {b}’s lap (if they’re cool with it) until your next turn, or drink {drink}.', drink: sip(4), tags: ['touching'], min: 2 },
  { id: 'w4-sex-1', level: 4, kind: 'challenge', label: 'Dirty truth', text: 'Describe your best hookup in 5 words or less, or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'w4-sex-2', level: 4, kind: 'challenge', label: 'Turn-on', text: 'What is an instant turn-on for you that surprises people? Tell all or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'w4-sex-3', level: 4, kind: 'challenge', label: 'Wildest spot', text: 'Reveal the riskiest place you’ve ever hooked up, or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'w4-sex-4', level: 4, kind: 'challenge', label: 'Fantasies', text: 'Share a spicy fantasy you’d actually try, or take {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'w4-sex-5', level: 4, kind: 'challenge', label: 'Table crush', text: 'Pick who in this room looks the hottest tonight (no dodging!), or drink {drink}.', drink: sip(4), tags: ['sexual'], min: 2 },
  { id: 'w4-sex-6', level: 4, kind: 'challenge', label: 'Bedroom rating', text: 'Rate your own skills in bed 1–10 and defend it, or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'w4-sex-7', level: 4, kind: 'challenge', label: 'Last time', text: 'When and roughly how good was the last time you got lucky? Answer or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'w4-phone-1', level: 4, kind: 'challenge', label: 'Spicy text', text: 'Read the flirtiest text you sent this month out loud, or drink {drink}.', drink: sip(4), tags: ['phone', 'sexual'] },
  { id: 'w4-phone-2', level: 4, kind: 'challenge', label: 'Sext roulette', text: 'Send a single "👀🔥" text to someone you’re flirting with, or drink {drink}.', drink: sip(4), tags: ['phone', 'call', 'sexual'] },
  { id: 'w4-shot-1', level: 4, kind: 'self', shotsOnly: true, label: 'Body shot?', text: 'Take {drink} — bonus points if someone holds the lime!', drink: shot },
  { id: 'w4-pick-1', level: 4, kind: 'pick', label: 'Eye candy', text: 'Pick the person you’d most want to be handcuffed to for an hour — they drink {drink}!', drink: sip(4), tags: ['sexual'], pickRule: 'other' },
  { id: 'w4-pick-2', level: 4, kind: 'pick', label: 'Hottest take', text: 'Tap who you think has the wildest browser history — they drink {drink}.', drink: sip(4), tags: ['sexual'], pickRule: 'other' },
  { id: 'w4-both-1', level: 4, kind: 'both', label: 'Flirt toast', text: 'Look {b} up and down, drop a shameless pickup line, and both drink {drink}.', drink: sip(3), tags: ['sexual'], min: 2 },
  { id: 'w4-all-1', level: 4, kind: 'everyone', label: 'Dirty cheers', text: 'Everyone who’s hooked up on a first date drinks {drink} — actually {all} cheers!', drink: sip(3), tags: ['sexual'] },
  { id: 'w4-all-2', level: 4, kind: 'everyone', label: 'Skinny dip?', text: 'Raise your glass if you’d skinny dip tonight — {all} takes {drink}!', drink: sip(3), tags: ['sexual'] },
  { id: 'w4-dbl-1', level: 4, kind: 'double', label: '2× Heat!', text: 'Double the next one! Next drink spin hits for twice the sips.' },
  { id: 'w4-left-1', level: 4, kind: 'left', label: 'Left’s turn', text: '{left}, whisper a filthy compliment to {a} and drink {drink}!', drink: sip(4), tags: ['sexual'] },
  { id: 'w4-right-1', level: 4, kind: 'right', label: 'Right’s turn', text: '{right}, confess your biggest kink or drink {drink}!', drink: sip(4), tags: ['sexual'] },
];

export const WEDGE_BY_ID = new Map<string, WedgePrompt>(WEDGES.map((w) => [w.id, w]));
