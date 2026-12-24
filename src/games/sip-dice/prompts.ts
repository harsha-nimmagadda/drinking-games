import type { Drink } from '../../drink/drinks';
import type { Prompt } from '../../drink/content';

/**
 * Snake-eyes dare cards (only offered at the Dirty level). Doing the dare is free; refusing costs the card's drink.
 * `{a}` is the roller, `{b}` a random other player, `{left}` / `{right}` the roller's neighbours.
 */
export interface SipDare extends Prompt {
  drink: Drink;
}

const d = (id: string, level: SipDare['level'], text: string, tags: SipDare['tags'] = [], drink: Drink = { k: 'sip', n: 3 }): SipDare => ({
  id: `sd-${id}`,
  level,
  text,
  tags,
  drink,
});

export const DARES: readonly SipDare[] = [
  // Level 1 and 2: safe for a mixed crowd
  d('c1', 1, '{a}: tell the group your most embarrassing nickname and who gave it to you.', []),
  d('c2', 1, '{a}: swap seats with {b} and play the next round as them, voice and all.', ['physical']),
  d('c3', 1, '{a}: give {b} a heartfelt, over-the-top compliment lasting at least 15 seconds.', []),
  d('r1', 2, '{a}: let {b} post one harmless, funny status from your phone.', ['phone']),
  d('r2', 2, '{a}: do your best impression of {left} until someone guesses it is them.', []),
  d('r3', 2, '{a}: read your most recent text message out loud (the whole table can see you do it).', ['phone']),
  d('r4', 2, '{a}: hum a song and make {b} guess it. Everyone else drinks 1 if they get it right.', []),
  d('r5', 2, '{a}: show the group the weirdest photo in your camera roll.', ['phone']),
  // Level 3
  d('w1', 3, '{a}: drink your next sip from {b}\'s cup without using your hands (their cup, their rules, a spill means one more sip).', ['gross', 'physical', 'messy'], { k: 'sip', n: 4 }),
  d('w2', 3, '{a}: confess your worst date, and {b} grades it out of ten. Under 5 means you drink 3.', []),
  d('w3', 3, '{a}: do a slow, dramatic dance for 20 seconds. {right} is the judge and the DJ.', ['physical']),
  d('w4', 3, '{a}: let {b} draw something on your arm with a pen. No take-backs.', ['messy', 'touching']),
  d('w5', 3, '{a}: call a friend and tell them you finally found out what happened to their missing sock. Keep going 30 seconds.', ['call', 'phone']),
  d('w6', 3, '{a}: finish the sentence "The most illegal-feeling thing I have done in public is..." (keep it legal).', []),
  d('w7', 3, '{a}: say something nice and something petty about every person on your left, then {left} gets to reply.', []),
  // Level 4: Dirty (consensual, playful; kissing / stripping to underwear max)
  d('d1', 4, '{a}: whisper your most shameless guilty pleasure to {b}. They decide if it stays secret (or you drink 3).', ['sexual']),
  d('d2', 4, '{a}: give {b} your best bedroom-eyes look for 10 seconds without laughing.', ['sexual']),
  d('d3', 4, '{a}: describe your ideal first-date kiss in detail. {b} rates the performance.', ['sexual', 'kissing']),
  d('d4', 4, '{a}: swap one clothing item with {b}. Both of you wear it until your next turn.', ['stripping']),
  d('d5', 4, '{a}: take off one piece of clothing (socks count, but only once per game).', ['stripping'], { k: 'sip', n: 3 }),
  d('d6', 4, '{a}: give {b} a slow shoulder massage for 20 seconds, while the table votes on the "client\'s" noises.', ['touching', 'sexual']),
  d('d7', 4, '{a}: kiss the cheek of whoever you would most like to be stuck in a lift with (if they are up for it).', ['kissing', 'sexual'], { k: 'sip', n: 4 }),
  d('d8', 4, '{a}: rank everyone at the table by who you would most want to flirt with. No names for last place, just "everyone else".', ['sexual']),
  d('d9', 4, '{a}: tell the table your wildest "we should not have done it here" story. Skip it and drink 4.', ['sexual'], { k: 'sip', n: 4 }),
  d('d10', 4, '{a}: let {b} choose a body part. You must say something flirty about it, with a straight face.', ['sexual']),
  d('d11', 4, '{a}: whisper a dirty pun into {b}\'s ear. If they laugh, {b} drinks 2.', ['sexual', 'touching']),
  d('d12', 4, '{a}: lose a layer of clothing, down to underwear at the very most, if you are happy to. Or drink 5.', ['stripping', 'sexual'], { k: 'sip', n: 5 }),
  d('d13', 4, '{a}: pick someone and trade a long, dramatic, daytime-soap-opera kiss (cheek or hand is fine too, their choice).', ['kissing', 'sexual']),
  d('d14', 4, '{a}: send a flirty-but-clean "thinking of you" message to a contact {b} picks.', ['phone', 'sexual']),
  d('d15', 4, '{a}: reveal which person here is the best kisser, in your honest opinion. Or drink 3.', ['kissing', 'sexual']),
  d('d16', 4, '{a}: pose like a calendar model for 10 seconds while {right} narrates.', ['sexual', 'physical']),
  // Expansion: Level 1 (+12 -> 15)
  d('c4', 1, '{a}: invent a ridiculous toast to {right} and make everyone clink glasses.', []),
  d('c5', 1, '{a}: speak in a dramatic movie-trailer voice until your next roll.', []),
  d('c6', 1, '{a}: confess the strangest snack combo you genuinely enjoy.', []),
  d('c7', 1, '{a}: let {b} pick one word you have to sneak into your next sentence.', []),
  d('c8', 1, '{a}: balance a coaster or napkin on your head until your next turn.', ['physical']),
  d('c9', 1, '{a}: tell the group the worst film you ever paid to see in a cinema.', []),
  d('c10', 1, '{a}: high-five every player at the table while yelling your own hype slogan.', ['touching', 'physical']),
  d('c11', 1, '{a}: do your best slow-motion victory run around your chair.', ['physical']),
  d('c12', 1, '{a}: name three things {left} would definitely pack for a desert island.', []),
  d('c13', 1, '{a}: show the table the last meme or photo you saved.', ['phone']),
  d('c14', 1, '{a}: talk only in rhymes until the dice get back to {right}.', []),
  d('c15', 1, '{a}: tell everyone the pettiest argument you still stand by.', []),
  // Expansion: Level 2 (+10 -> 15)
  d('r6', 2, '{a}: read out the last three searches in your browser history.', ['phone']),
  d('r7', 2, '{a}: tell {b} the honest first impression you had when you met them.', []),
  d('r8', 2, '{a}: send a completely context-free "we need to talk" or waving emoji to a group chat.', ['phone', 'call']),
  d('r9', 2, '{a}: let {right} scroll through your recently used emojis and explain the weirdest one.', ['phone']),
  d('r10', 2, '{a}: confess the lamest excuse you ever used to cancel plans last minute.', []),
  d('r11', 2, '{a}: belt out the chorus of your guiltiest-pleasure pop song right now.', []),
  d('r12', 2, '{a}: hold an intense staring contest with {b} for 15 seconds — blink first and drink.', []),
  d('r13', 2, '{a}: pitch {left} on a fake startup idea for 20 seconds without laughing.', []),
  d('r14', 2, '{a}: admit the cringiest phase you went through in school.', []),
  d('r15', 2, '{a}: show your weekly phone screen-time total to the table.', ['phone']),
  // Expansion: Level 3 (+8 -> 15)
  d('w8', 3, '{a}: hold a 20-second plank on the floor while {b} counts down.', ['physical'], { k: 'sip', n: 4 }),
  d('w9', 3, '{a}: step outside or lean out the door and shout "I am the dice legend!"', ['outside'], { k: 'sip', n: 4 }),
  d('w10', 3, '{a}: take a tiny spoonful of whatever condiment {b} chooses from the table or fridge.', ['gross'], { k: 'sip', n: 4 }),
  d('w11', 3, '{a}: let {b} send one harmless GIF from your phone to a friend in your recent chats.', ['phone', 'call'], { k: 'sip', n: 4 }),
  d('w12', 3, '{a}: confess the drunkest impulse purchase you woke up surprised to find.', [], { k: 'sip', n: 4 }),
  d('w13', 3, '{a}: spin around five times and walk a straight line back to your seat.', ['physical'], { k: 'sip', n: 4 }),
  d('w14', 3, '{a}: swap drinks with {left} for your next two sips (if they agree).', ['gross'], { k: 'sip', n: 3 }),
  d('w15', 3, '{a}: tell the table a secret rule-break from work or school you got away with.', [], { k: 'sip', n: 4 }),
  // Expansion: Level 4 (+9 -> 25)
  d('d17', 4, '{a}: trace a tiny heart on {b}\'s palm while holding straight-faced eye contact (if they are cool with it).', ['touching', 'sexual']),
  d('d18', 4, '{a}: tell the table your biggest turn-on in five words or fewer.', ['sexual']),
  d('d19', 4, '{a}: read the flirtiest text you sent this month out loud (names hidden).', ['phone', 'sexual']),
  d('d20', 4, '{a}: drop your smoothest chat-up line on {right} like you actually mean it.', ['sexual']),
  d('d21', 4, '{a}: sit in {b}\'s lap until the next roll finishes, only if both of you are up for it.', ['touching', 'sexual'], { k: 'sip', n: 4 }),
  d('d22', 4, '{a}: kiss {b}\'s hand like an old-fashioned royal suitor (with permission).', ['kissing', 'touching']),
  d('d23', 4, '{a}: describe your dream midnight getaway in three spicy words.', ['sexual']),
  d('d24', 4, '{a}: trade shirts or hoodies with {left} for two rounds, if both are comfortable.', ['stripping'], { k: 'sip', n: 4 }),
  d('d25', 4, '{a}: rate your own flirting style 1 to 10 and back it up with your best move on {b}.', ['sexual']),
];

export const DARE_BY_ID: ReadonlyMap<string, SipDare> = new Map(DARES.map((p) => [p.id, p]));

/** Ready-made house rules for snake eyes, for tables that cannot think of one. Harmless at every level. */
export const RULE_IDEAS: readonly string[] = [
  'No first names. Slip up: 1 sip.',
  'Drink with your other hand only.',
  'No pointing. Slip up: 1 sip.',
  'Nobody says “drink”.',
  'Thank the Boss before every sip.',
  'No swearing. Slip up: 1 sip.',
  'Speak to the roller in a whisper.',
  'Elbows off the table.',
  'Last to clap after a double drinks 1.',
  'Questions get answered with a question.',
  'Tip an imaginary hat before you roll.',
  'Nobody may say yes or no.',
  'Glasses go down without a sound.',
  'Cross your arms while the dice roll.',
  'Call the Boss “Boss”, always.',
  'Compliment whoever hands you a drink.',
];
