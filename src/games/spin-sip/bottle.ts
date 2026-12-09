import type { Prompt } from '../../drink/content';
import type { Drink } from '../../drink/drinks';

export type BottleKind = 'drink' | 'truth' | 'dare' | 'both';

export interface BottlePrompt extends Prompt {
  kind: BottleKind;
  /** True for cards that require shots (excluded when NightRules.shots is false). */
  shotsOnly?: boolean;
  /** True when refusing the card makes both the spinner ({a}) and pointed-at player ({b}) drink. */
  bothOnRefuse?: boolean;
}

const sip = (n: number): Drink => ({ k: 'sip', n });
const shot: Drink = { k: 'shot' };

export const BOTTLE_PROMPTS: readonly BottlePrompt[] = [
  // ================= LEVEL 1: CHILL (22 cards) =================
  { id: 'b1-drink-1', level: 1, kind: 'drink', text: 'The bottle chose {b}! Drink {drink}.', drink: sip(2) },
  { id: 'b1-drink-2', level: 1, kind: 'drink', text: 'Bullseye on {b}! Take {drink} and keep the party rolling.', drink: sip(1) },
  { id: 'b1-drink-3', level: 1, kind: 'drink', text: '{a} spun straight to {b}! Drink {drink}.', drink: sip(2) },
  { id: 'b1-drink-4', level: 1, kind: 'drink', text: 'Cheers, {b}! Knock back {drink} with a wink at {a}.', drink: sip(2) },
  { id: 'b1-truth-1', level: 1, kind: 'truth', text: 'Truth or drink, {b}: what’s the worst impulse purchase you’ve made this year? Or drink {drink}.', drink: sip(2) },
  { id: 'b1-truth-2', level: 1, kind: 'truth', text: 'Truth or drink, {b}: what’s one weird food combo you secretly love? Or drink {drink}.', drink: sip(2) },
  { id: 'b1-truth-3', level: 1, kind: 'truth', text: 'Truth or drink, {b}: who at this table would survive the longest in a zombie apocalypse? Explain or drink {drink}.', drink: sip(2) },
  { id: 'b1-truth-4', level: 1, kind: 'truth', text: 'Truth or drink, {b}: what’s the pettiest hill you’ll die on? Or drink {drink}.', drink: sip(2) },
  { id: 'b1-truth-5', level: 1, kind: 'truth', text: 'Truth or drink, {b}: what’s a lie you told as a kid that your family still believes? Or drink {drink}.', drink: sip(2) },
  { id: 'b1-truth-6', level: 1, kind: 'truth', text: 'Truth or drink, {b}: if you had to swap lives with someone at this table for a week, who and why? Or drink {drink}.', drink: sip(2) },
  { id: 'b1-truth-7', level: 1, kind: 'truth', text: 'Truth or drink, {b}: what’s your most embarrassing autocorrect fail? Or drink {drink}.', drink: sip(2) },
  { id: 'b1-dare-1', level: 1, kind: 'dare', text: 'Dare or drink, {b}: let {a} invent a brand-new nickname for you for the next 3 rounds, or drink {drink}.', drink: sip(2) },
  { id: 'b1-dare-2', level: 1, kind: 'dare', text: 'Dare or drink, {b}: do your best 10-second slow-motion action walk across the room, or drink {drink}.', drink: sip(2), tags: ['physical'] },
  { id: 'b1-dare-3', level: 1, kind: 'dare', text: 'Dare or drink, {b}: give {a} a dramatic Oscar acceptance speech thanking them for everything, or drink {drink}.', drink: sip(2) },
  { id: 'b1-dare-4', level: 1, kind: 'dare', text: 'Dare or drink, {b}: hold your drink with both pinkies up like royalty for 2 turns, or drink {drink}.', drink: sip(2) },
  { id: 'b1-dare-5', level: 1, kind: 'dare', text: 'Dare or drink, {b}: let the table pick one emoji you must react with on your next text, or drink {drink}.', drink: sip(2), tags: ['phone'] },
  { id: 'b1-dare-6', level: 1, kind: 'dare', text: 'Dare or drink, {b}: whistle or hum a song until {a} guesses it (15 s max), or drink {drink}.', drink: sip(2) },
  { id: 'b1-dare-7', level: 1, kind: 'dare', text: 'Dare or drink, {b}: say "cheers, darling" in a posh voice before every sip for 2 rounds, or drink {drink} now.', drink: sip(2) },
  { id: 'b1-both-1', level: 1, kind: 'both', bothOnRefuse: true, text: '{b} and {a} must invent a secret handshake in 10 seconds — fail and both drink {drink}!', drink: sip(2), tags: ['touching'] },
  { id: 'b1-both-2', level: 1, kind: 'both', bothOnRefuse: true, text: 'Rock-paper-scissors showdown between {b} and {a}! Tie or refuse = both drink {drink}!', drink: sip(2) },
  { id: 'b1-truth-8', level: 1, kind: 'truth', text: 'Truth or drink, {b}: what’s a movie or show you pretend to have seen? Or drink {drink}.', drink: sip(2) },
  { id: 'b1-dare-8', level: 1, kind: 'dare', text: 'Dare or drink, {b}: balance a coaster or napkin on your head until the next spin, or drink {drink}.', drink: sip(2), tags: ['physical'] },

  // ================= LEVEL 2: ROWDY (22 cards) =================
  { id: 'b2-drink-1', level: 2, kind: 'drink', text: 'Direct hit on {b}! Drink {drink}.', drink: sip(3) },
  { id: 'b2-drink-2', level: 2, kind: 'drink', text: 'No dodging the bottle, {b}! Take {drink}.', drink: sip(3) },
  { id: 'b2-drink-3', level: 2, kind: 'drink', text: '{a} sends {drink} straight across the table to {b}!', drink: sip(4) },
  { id: 'b2-truth-1', level: 2, kind: 'truth', text: 'Truth or drink, {b}: what’s the worst text you’ve ever sent to the wrong person? Or drink {drink}.', drink: sip(3) },
  { id: 'b2-truth-2', level: 2, kind: 'truth', text: 'Truth or drink, {b}: who in this room makes the worst decisions after 11 PM? Point and explain, or drink {drink}.', drink: sip(3) },
  { id: 'b2-truth-3', level: 2, kind: 'truth', text: 'Truth or drink, {b}: what’s a petty argument you started just to prove a point? Or drink {drink}.', drink: sip(3) },
  { id: 'b2-truth-4', level: 2, kind: 'truth', text: 'Truth or drink, {b}: what’s the cringiest phase you went through in high school or college? Or drink {drink}.', drink: sip(3) },
  { id: 'b2-truth-5', level: 2, kind: 'truth', text: 'Truth or drink, {b}: who’s someone you stalk on social media that you barely know? Or drink {drink}.', drink: sip(3) },
  { id: 'b2-truth-6', level: 2, kind: 'truth', text: 'Truth or drink, {b}: what’s the strangest excuse you’ve used to bail on plans? Or drink {drink}.', drink: sip(3) },
  { id: 'b2-truth-7', level: 2, kind: 'truth', text: 'Truth or drink, {b}: tell {a} the honest first impression you had of them, or drink {drink}.', drink: sip(3) },
  { id: 'b2-dare-1', level: 2, kind: 'dare', text: 'Dare or drink, {b}: let {a} scroll through your recent emojis and roast your mood, or drink {drink}.', drink: sip(3), tags: ['phone'] },
  { id: 'b2-dare-2', level: 2, kind: 'dare', text: 'Dare or drink, {b}: send a one-word "hey" to the 4th contact in your recent chats, or drink {drink}.', drink: sip(3), tags: ['phone', 'call'] },
  { id: 'b2-dare-3', level: 2, kind: 'dare', text: 'Dare or drink, {b}: read your most embarrassing saved note or reminder out loud, or drink {drink}.', drink: sip(3), tags: ['phone'] },
  { id: 'b2-dare-4', level: 2, kind: 'dare', text: 'Dare or drink, {b}: roast everyone in the room in 15 seconds like a stand-up comic, or drink {drink}.', drink: sip(3) },
  { id: 'b2-dare-5', level: 2, kind: 'dare', text: 'Dare or drink, {b}: do 10 jumping jacks while shouting your own hype chant, or drink {drink}.', drink: sip(3), tags: ['physical'] },
  { id: 'b2-dare-6', level: 2, kind: 'dare', text: 'Dare or drink, {b}: let {a} pick a new lock-screen wallpaper photo from your gallery for 10 minutes, or drink {drink}.', drink: sip(3), tags: ['phone'] },
  { id: 'b2-dare-7', level: 2, kind: 'dare', text: 'Dare or drink, {b}: talk like a sports commentator narrating everything {a} does for 2 turns, or drink {drink}.', drink: sip(3) },
  { id: 'b2-dare-8', level: 2, kind: 'dare', text: 'Dare or drink, {b}: show the last screenshot you took, or drink {drink}.', drink: sip(3), tags: ['phone'] },
  { id: 'b2-both-1', level: 2, kind: 'both', bothOnRefuse: true, text: '{b} and {a} must hold a straight face staring at each other for 15 seconds — laugh or skip = both drink {drink}!', drink: sip(2) },
  { id: 'b2-both-2', level: 2, kind: 'both', bothOnRefuse: true, text: 'Thumb war: {b} vs {a}! Or chicken out and both drink {drink}.', drink: sip(2), tags: ['touching'] },
  { id: 'b2-truth-8', level: 2, kind: 'truth', text: 'Truth or drink, {b}: what’s the worst gift you’ve ever pretended to love? Or drink {drink}.', drink: sip(3) },
  { id: 'b2-dare-9', level: 2, kind: 'dare', text: 'Dare or drink, {b}: trade shoes with {a} for the next 2 turns, or drink {drink}.', drink: sip(3), tags: ['stripping'] },

  // ================= LEVEL 3: WASTED (22 cards) =================
  { id: 'b3-drink-1', level: 3, kind: 'drink', shotsOnly: true, text: 'Bottle’s verdict: {b} takes {drink}!', drink: shot },
  { id: 'b3-drink-2', level: 3, kind: 'drink', text: 'Heavy pour for {b}! Drink {drink}.', drink: sip(5) },
  { id: 'b3-drink-3', level: 3, kind: 'drink', text: 'Spin fate hits {b} hard — drink {drink}!', drink: sip(4) },
  { id: 'b3-truth-1', level: 3, kind: 'truth', text: 'Truth or drink, {b}: what’s the wildest thing you’ve ever gotten away with at work or school? Or drink {drink}.', drink: sip(4) },
  { id: 'b3-truth-2', level: 3, kind: 'truth', text: 'Truth or drink, {b}: who’s an ex you’d block in real life if you saw them on the street? Or drink {drink}.', drink: sip(4) },
  { id: 'b3-truth-3', level: 3, kind: 'truth', text: 'Truth or drink, {b}: what’s the drunkest text you woke up regretting? Or drink {drink}.', drink: sip(4) },
  { id: 'b3-truth-4', level: 3, kind: 'truth', text: 'Truth or drink, {b}: reveal the most dramatic thing you ever did out of jealousy, or drink {drink}.', drink: sip(4) },
  { id: 'b3-truth-5', level: 3, kind: 'truth', text: 'Truth or drink, {b}: show your top 3 most-played songs or most-used apps right now, or drink {drink}.', drink: sip(4), tags: ['phone'] },
  { id: 'b3-truth-6', level: 3, kind: 'truth', text: 'Truth or drink, {b}: if someone at this table had to bail you out at 3 AM, who is least reliable? Answer or drink {drink}.', drink: sip(4) },
  { id: 'b3-dare-1', level: 3, kind: 'dare', text: 'Dare or drink, {b}: let {a} send one harmless GIF to anyone in your recent messages, or drink {drink}.', drink: sip(4), tags: ['phone', 'call'] },
  { id: 'b3-dare-2', level: 3, kind: 'dare', text: 'Dare or drink, {b}: do a 15-second plank while {a} quizzes you on multiplication, or drink {drink}.', drink: sip(4), tags: ['physical'] },
  { id: 'b3-dare-3', level: 3, kind: 'dare', text: 'Dare or drink, {b}: take a sip without using your hands (cup on the table!), or drink {drink} normally.', drink: sip(4), tags: ['messy', 'physical'] },
  { id: 'b3-dare-4', level: 3, kind: 'dare', text: 'Dare or drink, {b}: step outside and howl at the sky for 3 seconds, or drink {drink}.', drink: sip(4), tags: ['outside'] },
  { id: 'b3-dare-5', level: 3, kind: 'dare', text: 'Dare or drink, {b}: let {a} pour a splash of any mixer or condiment into a spoon for you, or drink {drink}.', drink: sip(4), tags: ['gross'] },
  { id: 'b3-dare-6', level: 3, kind: 'dare', text: 'Dare or drink, {b}: call a friend and tell them "I’m starting a band, you’re on triangle", or drink {drink}.', drink: sip(4), tags: ['phone', 'call'] },
  { id: 'b3-dare-7', level: 3, kind: 'dare', text: 'Dare or drink, {b}: swap shirts or hoodies with {a} for 2 rounds, or drink {drink}.', drink: sip(4), tags: ['stripping'] },
  { id: 'b3-dare-8', level: 3, kind: 'dare', text: 'Dare or drink, {b}: spin in a circle 5 times and walk a straight line back to your seat, or drink {drink}.', drink: sip(4), tags: ['physical'] },
  { id: 'b3-both-1', level: 3, kind: 'both', bothOnRefuse: true, text: '{b} and {a} must link arms and take a sip together — skip and both drink {drink}!', drink: sip(3), tags: ['touching'] },
  { id: 'b3-both-2', level: 3, kind: 'both', bothOnRefuse: true, text: '{b} gives {a} a piggyback or shoulder carry for 5 seconds (if safe & willing), or both drink {drink}!', drink: sip(4), tags: ['physical', 'touching'] },
  { id: 'b3-truth-7', level: 3, kind: 'truth', text: 'Truth or drink, {b}: what’s a secret you swore you’d never tell anyone in this room? Spill or drink {drink}.', drink: sip(5) },
  { id: 'b3-dare-9', level: 3, kind: 'dare', text: 'Dare or drink, {b}: hold an ice cube in your hand until it completely melts, or drink {drink}.', drink: sip(4), tags: ['messy'] },
  { id: 'b3-drink-4', level: 3, kind: 'drink', shotsOnly: true, text: 'Double trouble! {b} takes {drink} right now.', drink: shot },

  // ================= LEVEL 4: DIRTY (22 cards) =================
  { id: 'b4-kiss-1', level: 4, kind: 'both', bothOnRefuse: true, text: 'Kiss the spinner! {b}, kiss {a} (consensually!) or both of you drink {drink}.', drink: sip(4), tags: ['kissing'] },
  { id: 'b4-kiss-2', level: 4, kind: 'both', bothOnRefuse: true, text: 'Seven-second kiss between {b} and {a} (if both are down) — or both drink {drink}!', drink: sip(5), tags: ['kissing', 'sexual'] },
  { id: 'b4-kiss-3', level: 4, kind: 'dare', text: 'Dare or drink, {b}: give {a} a slow kiss on the neck or cheek (if they want it), or drink {drink}.', drink: sip(4), tags: ['kissing', 'touching'] },
  { id: 'b4-kiss-4', level: 4, kind: 'both', bothOnRefuse: true, text: 'Lock eyes and share a quick lip kiss with {a} (with consent), or both drink {drink}!', drink: sip(4), tags: ['kissing'] },
  { id: 'b4-strip-1', level: 4, kind: 'dare', text: 'Dare or drink, {b}: take off one item of clothing (down to underwear max), or drink {drink}.', drink: sip(4), tags: ['stripping'] },
  { id: 'b4-strip-2', level: 4, kind: 'both', bothOnRefuse: true, text: '{b} and {a}: each lose one outer layer of clothing (underwear max) — or both drink {drink}!', drink: sip(4), tags: ['stripping'] },
  { id: 'b4-touch-1', level: 4, kind: 'dare', text: 'Dare or drink, {b}: give {a} a 15-second playful lap dance (consensual!), or drink {drink}.', drink: sip(4), tags: ['touching', 'sexual'] },
  { id: 'b4-touch-2', level: 4, kind: 'dare', text: 'Dare or drink, {b}: trace {a}’s jawline with one finger while holding eye contact for 5 seconds, or drink {drink}.', drink: sip(3), tags: ['touching'] },
  { id: 'b4-touch-3', level: 4, kind: 'dare', text: 'Dare or drink, {b}: sit in {a}’s lap (if they’re cool with it) until the next spin, or drink {drink}.', drink: sip(4), tags: ['touching'] },
  { id: 'b4-sex-1', level: 4, kind: 'truth', text: 'Truth or drink, {b}: tell {a} the hottest thing about them in one brutally honest sentence, or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'b4-sex-2', level: 4, kind: 'truth', text: 'Truth or drink, {b}: what’s your favourite move in the bedroom? Spill or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'b4-sex-3', level: 4, kind: 'truth', text: 'Truth or drink, {b}: what’s the wildest place you’ve ever fooled around? Or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'b4-sex-4', level: 4, kind: 'truth', text: 'Truth or drink, {b}: have you ever had a spicy dream about someone in this room? Yes/no + details or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'b4-sex-5', level: 4, kind: 'truth', text: 'Truth or drink, {b}: lights on or lights off, and what’s one kink you’re curious about? Answer or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'b4-sex-6', level: 4, kind: 'truth', text: 'Truth or drink, {b}: describe your ideal one-night stand in three words, or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'b4-sex-7', level: 4, kind: 'truth', text: 'Truth or drink, {b}: who at this table would you most want to wake up next to? Answer or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'b4-sex-8', level: 4, kind: 'truth', text: 'Truth or drink, {b}: what’s the shortest time it took you to hook up after meeting someone? Or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'b4-phone-1', level: 4, kind: 'dare', text: 'Dare or drink, {b}: read the spiciest text in your inbox (no names needed), or drink {drink}.', drink: sip(4), tags: ['phone', 'sexual'] },
  { id: 'b4-phone-2', level: 4, kind: 'dare', text: 'Dare or drink, {b}: send a flirty "wish you were here 😘" to your crush or partner, or drink {drink}.', drink: sip(4), tags: ['phone', 'call', 'sexual'] },
  { id: 'b4-dare-1', level: 4, kind: 'dare', text: 'Dare or drink, {b}: whisper something filthy in {a}’s ear and watch them try not to blush, or drink {drink}.', drink: sip(4), tags: ['sexual'] },
  { id: 'b4-drink-1', level: 4, kind: 'drink', shotsOnly: true, text: 'Spicy shot! {b}, take {drink} while staring straight at {a}.', drink: shot },
  { id: 'b4-drink-2', level: 4, kind: 'drink', text: 'Dirty pour! {b} drinks {drink} — slow and dramatic.', drink: sip(5), tags: ['sexual'] },
];

export const BOTTLE_BY_ID = new Map<string, BottlePrompt>(BOTTLE_PROMPTS.map((b) => [b.id, b]));
