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
];

export const DARE_BY_ID: ReadonlyMap<string, SipDare> = new Map(DARES.map((p) => [p.id, p]));
