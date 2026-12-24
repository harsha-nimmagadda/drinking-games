import type { Prompt } from '../../drink/content';
import type { Drink } from '../../drink/drinks';
import type { Level, Tag } from '../../drink/night';

/**
 * Twist cards, shown on roughly every fifth round.
 *  - 'all'  : everyone (not on water) takes the card's drink.
 *  - 'pick' : tap the people it hits; each tapped player takes the card's drink. Taps can be undone until the chime.
 *  - 'free' : a rule or a challenge, no drinks counted.
 * `{a}` / `{b}` are two random players picked when the card appears, `{left}` / `{right}` are {a}'s neighbours.
 */
export type TwistKind = 'all' | 'pick' | 'free';

export interface Twist extends Prompt {
  kind: TwistKind;
}

type Extra = { tags?: Tag[]; min?: number };
const sip = (n: number): Drink => ({ k: 'sip', n });
const shot: Drink = { k: 'shot' };

const all = (id: string, level: Level, text: string, drink: Drink, extra: Extra = {}): Twist => ({ id, kind: 'all', level, text, drink, ...extra });
const pk = (id: string, level: Level, text: string, drink: Drink, extra: Extra = {}): Twist => ({ id, kind: 'pick', level, text, drink, ...extra });
const fr = (id: string, level: Level, text: string, extra: Extra = {}): Twist => ({ id, kind: 'free', level, text, ...extra });

// ============================================================================
// LEVEL 1: CHILL
// ============================================================================
export const TWISTS_1: Twist[] = [
  fr('w1-01', 1, 'Swap seats with the person on your left. Everyone, now.', { tags: ['physical'] }),
  fr('w1-02', 1, 'Toast to {a}. Make it heartfelt and about thirty seconds too long.'),
  fr('w1-03', 1, 'Starting with {a}, everyone says one thing they are weirdly grateful for tonight.'),
  all('w1-04', 1, 'Mini waterfall! Everyone drinks together while {a} counts down from five, then everybody stops. Take {drink}.', sip(2)),
  fr('w1-05', 1, 'Compliment round: everyone gives {a} one honest compliment. No half-hearted ones.'),
  pk('w1-06', 1, 'Fake accents only until the next chime. Tap anyone who slips: they take {drink}.', sip(1)),
  pk('w1-07', 1, 'Touch your nose. Last one to do it takes {drink}. Ready... go!', sip(1)),
  pk('w1-08', 1, 'Everybody stand up. Last one on their feet takes {drink}.', sip(1)),
  pk('w1-09', 1, 'Everyone wearing black takes {drink} extra.', sip(1)),
  pk('w1-10', 1, 'Anyone wearing socks takes {drink}. Bare feet are smug and safe.', sip(1)),
  pk('w1-11', 1, 'The lowest phone battery at the table takes {drink}. Show your percentage.', sip(1), { tags: ['phone'] }),
  pk('w1-12', 1, 'Tallest person takes {drink}. Gravity does the rest.', sip(1)),
  fr('w1-13', 1, 'Before your next sip, say cheers in a language that is not your own. Gibberish counts if you commit.'),
  all('w1-14', 1, 'Group hug of glasses: clink with everyone you can reach, then take {drink} for morale.', sip(1)),
  pk('w1-15', 1, 'Raise your hand if you have eaten cereal for dinner. Everyone with a hand up takes {drink}.', sip(1)),
  pk('w1-16', 1, 'No first names until the next chime. Use "chief" or "darling". Tap anyone who slips: {drink}.', sip(1)),
  fr('w1-17', 1, 'Everybody strikes a dramatic movie-poster pose for ten seconds. {b} judges the best one.'),
  pk('w1-18', 1, 'Anyone who has missed a flight, a train or a bus takes {drink}. Tales encouraged.', sip(1)),
  pk('w1-19', 1, 'Anyone who ate breakfast today takes {drink}. Coffee does not count, nice try.', sip(1)),
  pk('w1-20', 1, 'The last person to send a text takes {drink}. Show the proof.', sip(1), { tags: ['phone'] }),
  pk('w1-21', 1, '{a} names a category. Go round the table, first to stall or repeat takes {drink}.', sip(2)),
  fr('w1-22', 1, 'Everyone drinks with their other hand until the next chime. Spills are free entertainment.'),
  pk('w1-23', 1, 'Anyone with a pet takes {drink}. Show a picture of your best one first.', sip(1), { tags: ['phone'] }),
  pk('w1-24', 1, '{a} gives {b} a nickname. Until the next chime, anyone who forgets to use it takes {drink}.', sip(1), { min: 2 }),
  pk('w1-25', 1, 'Staring contest between {a} and {b}. The loser (tap them) takes {drink}.', sip(2), { min: 2 }),
  fr('w1-26', 1, 'Switch drinks with the person on your right for the next sip. Trust is a beautiful thing.', { tags: ['gross'] }),
  all('w1-27', 1, 'Everyone names their current favourite song, then takes {drink}. Judging is mandatory.', sip(1)),
  pk('w1-28', 1, 'Whoever has the most browser tabs open takes {drink}. Count them honestly.', sip(1), { tags: ['phone'] }),
  fr('w1-29', 1, 'Everyone gives a one-word review of the night so far. {a} reads them out like a food critic.'),
  // Expansion (+16 -> 45)
  fr('w1-30', 1, 'High-five both neighbours and cheer like you just won a trophy.', { tags: ['touching'], min: 3 }),
  fr('w1-31', 1, 'Speak in a dramatic whisper until the next chime. {a} gives out zero points for giggling.'),
  fr('w1-32', 1, 'Everyone shows their phone lock screen to the table for three seconds.', { tags: ['phone'] }),
  fr('w1-33', 1, 'Starting with {a}, name one song that instantly fixes a bad mood.'),
  fr('w1-34', 1, 'Hold your drink like a medieval goblet with both hands until the next chime.'),
  all('w1-35', 1, 'Cheers to whoever hosted or brought snacks tonight — {all} takes {drink}!', sip(1)),
  all('w1-36', 1, 'Rapid round-the-table clink: touch glasses with {a} and take {drink}.', sip(1)),
  pk('w1-37', 1, 'Anyone wearing glasses or contacts takes {drink}. Clear vision tax.', sip(1)),
  pk('w1-38', 1, 'Anyone who drank coffee today takes {drink}. Hydration counts as balance.', sip(1)),
  pk('w1-39', 1, 'Whoever has the brightest shirt at the table takes {drink}. Stand out, drink up.', sip(1)),
  pk('w1-40', 1, 'Anyone who has travelled outside the country this year takes {drink}.', sip(1)),
  pk('w1-41', 1, 'Freeze! Last person to freeze like a statue takes {drink}. Tap them.', sip(1), { tags: ['physical'] }),
  pk('w1-42', 1, 'Anyone with unread text messages over 10 takes {drink}. Check your badge!', sip(1), { tags: ['phone'] }),
  pk('w1-43', 1, 'Alphabet race: {a} names a letter, first to shout an animal? Slowest person takes {drink}.', sip(1)),
  pk('w1-44', 1, 'Anyone who owns a houseplant (alive or barely hanging on) takes {drink}.', sip(1)),
  pk('w1-45', 1, 'Raise a hand if you have ever waved back at someone who was waving behind you. Take {drink}.', sip(1)),
];

// ============================================================================
// LEVEL 2: ROWDY
// ============================================================================
export const TWISTS_2: Twist[] = [
  pk('w2-01', 2, 'Everyone wearing black drinks double: take {drink}.', sip(2)),
  pk('w2-02', 2, 'Last to stand up takes {drink} and gets a round of boos.', sip(2)),
  all('w2-03', 2, 'Waterfall! Everyone starts together, {a} stops first, then the next person stops, all the way round. Take {drink}.', sip(3)),
  fr('w2-04', 2, 'Swap seats with the person across from you. Take their drink for a sip and tell them it is better.', { tags: ['physical'] }),
  fr('w2-05', 2, 'Toast to {b} in the style of a very dramatic wedding speech.'),
  pk('w2-06', 2, 'Everyone points at the person most likely to cry at a wedding. Whoever gets the most fingers takes {drink}.', sip(2)),
  pk('w2-07', 2, 'Quick, three-two-one, point at the worst driver of the group. Most fingers takes {drink}.', sip(2)),
  pk('w2-08', 2, 'Anyone who has ever sent a text to the wrong person takes {drink}.', sip(2), { tags: ['phone'] }),
  pk('w2-09', 2, 'Anyone who has cried at an advert takes {drink}. Be honest, it was the dog one.', sip(2)),
  pk('w2-10', 2, 'Anyone who has been fired, dumped or ghosted takes {drink}. Hold your head high.', sip(2)),
  pk('w2-11', 2, 'Rule of the round: no pointing, ever. Use your elbow or your nose. Anyone who breaks it takes {drink}.', sip(2)),
  pk('w2-12', 2, 'Anyone who has pretended to know a song they did not takes {drink}.', sip(2)),
  pk('w2-13', 2, 'Open your photo gallery and show the 20th picture. {a} and {b} decide who has the weirdest one, who takes {drink}.', sip(2), { tags: ['phone'] }),
  fr('w2-14', 2, 'Act out your most recent argument in total silence. The group guesses what it was about.', { tags: ['physical'] }),
  all('w2-15', 2, 'Everyone loudly declares their worst habit, then takes {drink}. No dodging, no "I do not have any".', sip(2)),
  pk('w2-16', 2, 'Anyone who has lied about their age takes {drink}. Younger or older, doesn\'t matter.', sip(2)),
  pk('w2-17', 2, 'Anyone who has ever fallen asleep in public takes {drink}.', sip(2)),
  pk('w2-18', 2, '{a} is the Question Master until the next chime. Anyone who answers a question from {a} takes {drink}. Dodge like a pro.', sip(1)),
  pk('w2-19', 2, 'Speed rhyme: {a} says a word, the table rhymes round in turn. First to fail takes {drink}.', sip(2)),
  pk('w2-20', 2, 'Everyone shows their last three emojis used. Anyone with a questionable one takes {drink}.', sip(2), { tags: ['phone'] }),
  fr('w2-21', 2, 'Everyone switches phones with the person on their left for 30 seconds, no snooping. Hold it like a baby.', { tags: ['phone'] }),
  pk('w2-22', 2, 'Anyone whose drink is nearly empty takes {drink} to celebrate being honest.', sip(1)),
  pk('w2-23', 2, 'Anyone who has been in a fight over a parking spot or a queue takes {drink}.', sip(2)),
  pk('w2-24', 2, 'Everyone whispers until the next chime. Anyone who raises their voice takes {drink}.', sip(2)),
  pk('w2-25', 2, 'Anyone who has re-gifted a present takes {drink}. Bonus if it was returned to the original giver.', sip(2)),
  all('w2-26', 2, 'Sudden group chant: everyone yells the name of the person on their left, then takes {drink}.', sip(2)),
  pk('w2-27', 2, 'Anyone who has blamed a fart on someone else takes {drink}. Pets do not count as someone else.', sip(2), { tags: ['gross'] }),
  pk('w2-28', 2, 'Vote for the worst dancer at the table on three. Most votes takes {drink} and shows a move.', sip(2), { tags: ['physical'] }),
  pk('w2-29', 2, 'Thumb-master: {a} silently puts a thumb on the table whenever they like until the next chime. Last to copy takes {drink}, tap them.', sip(1)),
  // Expansion (+16 -> 45)
  fr('w2-30', 2, 'Stand up and swap seats with whoever is wearing the closest colour to you.', { tags: ['physical'] }),
  fr('w2-31', 2, 'Everyone puts on their best customer-service smile until the next chime. Break character and face the jeers.'),
  fr('w2-32', 2, 'Starting with {b}, everyone confesses the last show they binge-watched in one sitting.'),
  fr('w2-33', 2, '{a} leads a ten-second silent disco — everybody grooves to zero music until the beat drops.'),
  all('w2-34', 2, 'Everyone points out their favourite person’s weirdest habit, then {all} takes {drink}!', sip(2)),
  all('w2-35', 2, 'Toast to bad decisions that made good stories! Everyone takes {drink}.', sip(2)),
  pk('w2-36', 2, 'Anyone who has stalked an ex on social media this year takes {drink}.', sip(2), { tags: ['phone'] }),
  pk('w2-37', 2, 'Anyone who has left a friend on "read" for more than two days this week takes {drink}.', sip(2), { tags: ['phone'] }),
  pk('w2-38', 2, 'On three, point at who would survive the shortest in the wild. Most fingers takes {drink}.', sip(2)),
  pk('w2-39', 2, 'Anyone who has ordered takeaway twice in the same day takes {drink}.', sip(2)),
  pk('w2-40', 2, 'Last one to put both elbows on the table takes {drink}. Move!', sip(2), { tags: ['physical'] }),
  pk('w2-41', 2, 'Anyone who has sent a voice note over two minutes long takes {drink}.', sip(2), { tags: ['phone'] }),
  pk('w2-42', 2, 'Categories blitz: {a} picks a topic, go round fast — first to repeat or stall takes {drink}.', sip(2)),
  pk('w2-43', 2, 'Anyone who still watches cartoons or kids’ movies alone takes {drink}.', sip(2)),
  pk('w2-44', 2, 'Anyone who has faked a phone call to escape an awkward chat takes {drink}.', sip(2), { tags: ['phone'] }),
  pk('w2-45', 2, 'Point at the most dramatic storyteller at the table. Winner of the fingers takes {drink}.', sip(2)),
];

// ============================================================================
// LEVEL 3: WASTED
// ============================================================================
export const TWISTS_3: Twist[] = [
  all('w3-01', 3, 'Full waterfall! Everyone starts together and nobody stops until {a} stops. Take {drink} and keep it sensible.', sip(4)),
  pk('w3-02', 3, 'Everyone wearing black takes a double: {drink}.', sip(4)),
  pk('w3-03', 3, 'Last one to stand up takes {drink}. Go!', sip(3)),
  pk('w3-04', 3, '{a} and {b} arm wrestle. The loser (tap them) takes {drink}.', sip(4), { min: 2, tags: ['physical'] }),
  fr('w3-05', 3, 'Everyone swaps seats at random, {a} calls the new order. Fastest to settle is crowned and hands out nothing but glory.', { tags: ['physical'] }),
  pk('w3-06', 3, 'Rock paper scissors tournament between {a} and {b}. The loser (tap them) takes {drink}.', sip(3), { min: 2 }),
  pk('w3-07', 3, 'Anyone who has thrown up in a car, taxi or bush takes {drink}. Honour the survivors.', sip(3), { tags: ['gross'] }),
  pk('w3-08', 3, 'Anyone who has woken up somewhere with no memory of getting there takes {drink}.', sip(3)),
  pk('w3-09', 3, 'Anyone who has a screenshot they should never have taken takes {drink}.', sip(3), { tags: ['phone'] }),
  all('w3-10', 3, 'Cheers to the table: everyone clinks, says one nice thing to the person on their left, and takes {drink}.', sip(3)),
  pk('w3-11', 3, 'Sip race: {a} and {b} race to finish one big sip each. The slower one (tap them) takes {drink}.', sip(3), { min: 2 }),
  fr('w3-12', 3, 'Everyone talks like a nature documentary narrator until the next chime. {a} judges the worst one.'),
  pk('w3-13', 3, 'Anyone who has ever cried in a bar bathroom takes {drink}. Group hug is not required.', sip(3)),
  pk('w3-14', 3, 'Speed-naming: the table names ten countries going round. The person who stalls takes {drink}.', sip(3)),
  fr('w3-15', 3, '{a} and {b} swap drinks and clothes items (a hat, a scarf or a shoe) until the next chime.', { min: 2, tags: ['physical'] }),
  all('w3-16', 3, 'Everyone takes {drink} and then says the most embarrassing thing they did this month, in one sentence.', sip(3)),
  pk('w3-17', 3, 'Bad dancing contest. Everyone has ten seconds. The group votes, the worst takes {drink}.', sip(3), { tags: ['physical'] }),
  pk('w3-18', 3, 'Anyone who has blamed their phone or their friend for a message they sent takes {drink}.', sip(3), { tags: ['phone'] }),
  pk('w3-19', 3, 'Whoever has the highest screen time this week takes {drink}. Show your shame.', sip(3), { tags: ['phone'] }),
  pk('w3-20', 3, 'When {a} says "chime", everyone puts a finger on their nose. Last finger takes {drink}.', sip(3)),
  pk('w3-21', 3, 'Anyone who has stolen a pint glass or a bar towel takes {drink}.', sip(3)),
  fr('w3-22', 3, 'Trade shoes with {b}. Wear them until the next chime and walk a lap of the room.', { tags: ['physical'] }),
  pk('w3-23', 3, 'Everyone declares their guilty pleasure in one word. {a} picks the worst. That person takes {drink}.', sip(3)),
  all('w3-24', 3, 'A shot-sized toast! Everyone raises a glass to {b}, then takes {drink}.', shot),
  pk('w3-25', 3, 'Anyone who has fallen over in public tonight or this week takes {drink}. Demo encouraged.', sip(3), { tags: ['physical'] }),
  pk('w3-26', 3, 'Tongue twister time: {a} chooses one. {b} says it three times fast. Mess up and take {drink}.', sip(3), { min: 2 }),
  pk('w3-27', 3, 'Compliment battle between {a} and {b}: the first to run out of compliments takes {drink} (tap them).', sip(3), { min: 2 }),
  pk('w3-28', 3, 'Anyone who has stayed up for a whole night because of a party takes {drink}. Tell your best story.', sip(3)),
  pk('w3-29', 3, 'Anyone who has ever got lost in their own town takes {drink}.', sip(3)),
  // Expansion (+16 -> 45)
  fr('w3-30', 3, 'Everybody speaks in third person about themselves until the next chime. "{a} approves."'),
  fr('w3-31', 3, 'Floor check! Everyone touches a shoe to someone else’s shoe until the next chime, if comfortable.', { tags: ['touching', 'physical'] }),
  fr('w3-32', 3, 'Nobody can say the word "drink" or "sip" until the next chime. Catch someone slipping and make them cheer twice.'),
  all('w3-33', 3, 'Double-fist cheer! Hold your cup with both hands and {all} drinks {drink}.', sip(3)),
  all('w3-34', 3, 'Big table salute to {a}! Everyone takes {drink} right on beat.', sip(4)),
  pk('w3-35', 3, 'Anyone who has texted someone "on my way" while still in bed takes {drink}.', sip(3), { tags: ['phone'] }),
  pk('w3-36', 3, 'Whoever has the most unread emails on their phone right now takes {drink}. Inbox zero is a myth.', sip(3), { tags: ['phone'] }),
  pk('w3-37', 3, 'Balance check: everyone stands on one leg for ten seconds. First to wobble takes {drink}.', sip(3), { tags: ['physical'] }),
  pk('w3-38', 3, 'Anyone who has crashed on a friend’s sofa without a blanket takes {drink}.', sip(3)),
  pk('w3-39', 3, 'Speed-clap duel between {a} and {b}: first to miss the beat takes {drink}. Tap them.', sip(3), { min: 2 }),
  pk('w3-40', 3, 'Anyone who has eaten food off the floor using the five-second rule this month takes {drink}.', sip(3), { tags: ['gross'] }),
  pk('w3-41', 3, 'Point at the person most likely to start a group chant at 2 AM. Most votes takes {drink}.', sip(3)),
  pk('w3-42', 3, 'Anyone who has ever forgotten where they put their coat at a venue takes {drink}.', sip(3)),
  pk('w3-43', 3, 'Blink battle between {a} and {b}: first to blink takes {drink}. Tap the blinker.', sip(3), { min: 2 }),
  pk('w3-44', 3, 'Anyone who has sung karaoke at the top of their lungs and regretted nothing takes {drink}.', sip(3)),
  pk('w3-45', 3, 'Last person to touch their forehead to the back of their own hand takes {drink}. Go!', sip(3), { tags: ['physical'] }),
];

// ============================================================================
// LEVEL 4: DIRTY (consensual, playful: nothing past kissing and underwear; every card is tagged)
// ============================================================================
export const TWISTS_4: Twist[] = [
  pk('w4-01', 4, 'Kiss the person on your right (cheek counts) or take {drink}. Tap whoever backs out.', sip(4), { tags: ['kissing'], min: 2 }),
  pk('w4-02', 4, 'Anyone who has ever dressed up just to catch one particular person\'s eye takes {drink}. Name the outfit.', sip(3), { tags: ['sexual'] }),
  pk('w4-03', 4, 'Anyone who has ever sent a flirty text to the wrong person takes {drink}.', sip(3), { tags: ['sexual', 'phone'] }),
  pk('w4-04', 4, 'Anyone who has kissed someone at this table takes {drink}. Eyes up, no names needed.', sip(3), { tags: ['kissing', 'sexual'] }),
  fr('w4-05', 4, '{a} gives {b} a slow, ridiculous compliment about their best feature. Make them blush. Eye contact required.', { tags: ['sexual'], min: 2 }),
  pk('w4-06', 4, 'Anyone who has ever had a crush on a friend\'s partner takes {drink}.', sip(3), { tags: ['sexual'] }),
  pk('w4-07', 4, 'Anyone who has ever slid into someone\'s DMs takes {drink}. Read the best line out loud.', sip(3), { tags: ['sexual', 'phone'] }),
  fr('w4-08', 4, '{a} sits in {b}\'s lap for one whole sip, with consent. Both can say no, no questions asked.', { tags: ['touching', 'physical'], min: 2 }),
  pk('w4-09', 4, 'Take off one item of clothing (a sock counts) or take {drink}. Tap who chose the drink.', sip(3), { tags: ['stripping'] }),
  all('w4-10', 4, 'Everybody whispers their guiltiest crush to the person on their left, then takes {drink}.', sip(3), { tags: ['sexual'] }),
  pk('w4-11', 4, 'Anyone who has had a dream about someone at this table takes {drink}. Do not elaborate.', sip(3), { tags: ['sexual'] }),
  pk('w4-12', 4, '{a} gives {b} a shoulder massage for one full sip. Either of them can skip it and take {drink} instead.', sip(2), { tags: ['touching'], min: 2 }),
  pk('w4-13', 4, 'Anyone who has ever sent or received a spicy photo takes {drink}. No photos on the table, thank you.', sip(3), { tags: ['sexual', 'phone'] }),
  pk('w4-14', 4, 'Anyone who has kissed in a taxi, a club toilet or a car takes {drink}.', sip(3), { tags: ['kissing', 'sexual'] }),
  pk('w4-15', 4, '{a} whispers a pick-up line to {b}. If {b} laughs, {b} takes {drink} and returns serve.', sip(3), { tags: ['sexual'], min: 2 }),
  pk('w4-16', 4, 'Anyone who has used a pick-up line that actually worked takes {drink}. Recite it.', sip(3), { tags: ['sexual'] }),
  pk('w4-17', 4, 'Strip poker rules, but only for hats, socks and jewellery. Last to remove an item takes {drink}.', sip(3), { tags: ['stripping'] }),
  pk('w4-18', 4, 'Everyone votes on who is the best kisser at the table. The winner takes {drink} and a bow.', sip(3), { tags: ['kissing', 'sexual'] }),
  fr('w4-19', 4, 'Everyone gives the person on their right a one-sentence sexy nickname. They have to wear it until the next chime.', { tags: ['sexual'], min: 3 }),
  pk('w4-20', 4, 'Anyone who has ever dated a coworker takes {drink}. Keep names out of it.', sip(3), { tags: ['sexual'] }),
  pk('w4-21', 4, 'Anyone who has done the walk of shame in last night\'s outfit takes {drink}.', sip(3), { tags: ['sexual'] }),
  fr('w4-22', 4, 'Compliment the person on your left with the filthiest line you can say with a straight face. Consent is not optional, laughter is.', { tags: ['sexual'], min: 3 }),
  pk('w4-23', 4, 'Anyone who has been caught kissing by a parent takes {drink}.', sip(3), { tags: ['kissing'] }),
  pk('w4-24', 4, 'On three, everyone points at the biggest flirt at the table. Most fingers takes {drink}.', sip(3), { tags: ['sexual'] }),
  all('w4-25', 4, 'Everyone takes {drink} and has to describe their ideal date in five words. Spicy words encouraged.', sip(3), { tags: ['sexual'] }),
  pk('w4-26', 4, '{a} and {b} share a dramatic, slow-motion movie kiss on the cheek or hand. Consent only: either can swap it for {drink}.', sip(2), { tags: ['kissing', 'physical'], min: 2 }),
  pk('w4-27', 4, 'Anyone who has ever been told they are a bad kisser takes {drink}. The brave can explain.', sip(3), { tags: ['kissing', 'sexual'] }),
  pk('w4-28', 4, 'Anyone who still has an ex in their phone takes {drink}. Show the contact name.', sip(3), { tags: ['phone', 'sexual'] }),
  pk('w4-29', 4, 'Everyone describes their love language in a sentence. {a} picks the one they would try tonight. That person takes {drink}.', sip(3), { tags: ['sexual'] }),
  // Expansion (+16 -> 45)
  fr('w4-30', 4, '{a} and {b} hold hands across the table until the next chime, only if both are keen.', { tags: ['touching', 'sexual'], min: 2 }),
  fr('w4-31', 4, 'Everyone shares the boldest text opener they’ve ever received. {a} crowns the smoothest one.', { tags: ['phone', 'sexual'] }),
  fr('w4-32', 4, 'Give the person on your right a slow, theatrical wink while taking your next sip.', { tags: ['sexual'], min: 3 }),
  fr('w4-33', 4, 'Everyone drops one PG-13 truth about their ideal midnight snack or midnight rendezvous.', { tags: ['sexual'] }),
  all('w4-34', 4, 'Raise your glass if you’ve ever snuck out before sunrise — actually {all} drinks {drink}!', sip(3), { tags: ['sexual'] }),
  all('w4-35', 4, 'Cheers to terrible pickup lines that somehow worked! Everyone takes {drink}.', sip(3), { tags: ['sexual'] }),
  pk('w4-36', 4, 'Anyone who has kissed more than one person in the same night takes {drink}.', sip(3), { tags: ['kissing', 'sexual'] }),
  pk('w4-37', 4, 'Anyone who has hooked up on a holiday or trip abroad takes {drink}.', sip(3), { tags: ['sexual'] }),
  pk('w4-38', 4, 'Take off one ring, watch, or sock slowly — or tap yourself and take {drink}.', sip(3), { tags: ['stripping'] }),
  pk('w4-39', 4, 'Anyone who has ever sent a risky text while tipsy takes {drink}.', sip(3), { tags: ['phone', 'sexual'] }),
  pk('w4-40', 4, 'On three, point at who gives the best hugs or cuddles. Most fingers takes {drink}!', sip(3), { tags: ['touching'] }),
  pk('w4-41', 4, 'Anyone who has gone skinny dipping takes {drink}. Bonus cheers if it was freezing.', sip(3), { tags: ['sexual'] }),
  pk('w4-42', 4, '{a} gives {b} a dramatic hand kiss like royalty (consent first!). Either can skip and take {drink}.', sip(3), { tags: ['kissing', 'touching'], min: 2 }),
  pk('w4-43', 4, 'Anyone who has dated someone solely because they were hot takes {drink}.', sip(3), { tags: ['sexual'] }),
  pk('w4-44', 4, 'Anyone who has ever caught feelings after saying "nothing serious" takes {drink}.', sip(3), { tags: ['sexual'] }),
  pk('w4-45', 4, 'Point at the biggest heartbreaker at the table. Most fingers takes {drink} and a smirk.', sip(3), { tags: ['sexual'] }),
];

export const TWISTS: Twist[] = [...TWISTS_1, ...TWISTS_2, ...TWISTS_3, ...TWISTS_4];
export const TWIST_BY_ID: ReadonlyMap<string, Twist> = new Map(TWISTS.map((t) => [t.id, t]));
