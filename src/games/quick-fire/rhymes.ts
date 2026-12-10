import type { Prompt } from '../../drink/content';
import type { Level, Tag } from '../../drink/night';

/** Starting words for Rhyme Chain and physical-reflex challenges. Ids are `rhy-<level>-<n>` / `ref-<level>-<n>`. */
type Entry = string | [string, Tag[]];

const R1: string[] = [
  'cat', 'night', 'tree', 'blue', 'moon', 'beer', 'time', 'stone', 'play', 'light', 'door', 'ground', 'cake', 'rain', 'sky',
  'bean', 'hat', 'wall', 'fun', 'ball', 'sing', 'dance', 'cheese', 'boat', 'train',
  'day', 'star', 'sun', 'bell', 'ring', 'gold', 'song', 'book', 'lock', 'park', 'road', 'coat', 'ship', 'band', 'snow',
];
const R2: string[] = [
  'cheers', 'pint', 'mate', 'burp', 'cool', 'fool', 'chat', 'glass', 'beat', 'laugh', 'shout', 'party', 'snack', 'pizza', 'bold',
  'crowd', 'prank', 'taste', 'jam', 'bar', 'mess', 'round', 'toast', 'joke', 'roar',
  'dash', 'slam', 'boom', 'yell', 'kick', 'grab', 'snap', 'grin', 'flip', 'duck', 'bump', 'fake', 'ride', 'rock', 'brag',
];
const R3: string[] = [
  'shot', 'drunk', 'wine', 'spin', 'sway', 'wild', 'loud', 'dizzy', 'fall', 'stagger', 'tequila', 'lime', 'chug', 'cup', 'late',
  'cheer', 'stuck', 'swear', 'rum', 'hurl', 'gin', 'clink', 'last', 'pour', 'brew',
  'sip', 'drop', 'crash', 'spill', 'blur', 'daze', 'shake', 'mug', 'tank', 'groan', 'scream', 'lean', 'crawl', 'booze', 'drain',
];
const R4: Entry[] = [
  ['bed', ['sexual']], ['kiss', ['kissing']], ['hot', ['sexual']], ['bare', ['sexual']], ['tease', ['sexual']],
  ['sweet', ['sexual']], ['lips', ['kissing']], ['bite', ['sexual']], ['skin', ['sexual']], ['wink', ['sexual']],
  ['close', ['sexual']], ['heat', ['sexual']], ['touch', ['touching']], ['moan', ['sexual']], ['sheet', ['sexual']],
  ['dare', ['sexual']], ['sin', ['sexual']], ['thrill', ['sexual']], ['purr', ['sexual']], ['crush', ['sexual']],
  ['flirt', ['sexual']], ['sultry', ['sexual']], ['tight', ['sexual']], ['neck', ['kissing']], ['steam', ['sexual']],
  ['lust', ['sexual']], ['lace', ['stripping', 'sexual']], ['glow', ['sexual']], ['blush', ['sexual']], ['squeeze', ['touching', 'sexual']],
  ['strip', ['stripping']], ['cheek', ['kissing']], ['thigh', ['sexual']], ['hug', ['touching']], ['spank', ['sexual', 'touching']],
  ['flame', ['sexual']], ['nude', ['stripping', 'sexual']], ['lick', ['sexual']], ['date', ['sexual']], ['chest', ['sexual']],
];

const SRC: Record<Level, Entry[]> = { 1: R1, 2: R2, 3: R3, 4: R4 };

export const RHYME_WORDS: Prompt[] = ([1, 2, 3, 4] as Level[]).flatMap((level) =>
  SRC[level].map((e, i): Prompt => {
    const text = typeof e === 'string' ? e : e[0];
    const tags = typeof e === 'string' ? [] : e[1];
    return { id: `rhy-${level}-${i + 1}`, level, text, ...(tags.length ? { tags } : {}) };
  }),
);

/** Physical reflex challenges for one phone: "last one to ... drinks". */
const C1: Entry[] = [
  'Last to touch their nose', 'Last to raise a hand', 'Last to stand up', 'Last to put a finger on the table',
  'Last to point at the ceiling', 'Last to cover their eyes', 'Last to touch their toes', 'Last to say "cheers" out loud',
  'Last to pat their head', 'Last to clap twice',
  'Last to touch both ears', 'Last to snap their fingers', 'Last to cross their arms', 'Last to point at the door',
  'Last to rub their belly', 'Last to put both hands on their head', 'Last to touch their chin', 'Last to whistle or hum a note',
  'Last to tap their own knee', 'Last to hold up three fingers', 'Last to look at the floor', 'Last to say their own name',
  'Last to shrug both shoulders', 'Last to pinch their own cheek', 'Last to knock twice on the table', 'Last to make a peace sign',
  'Last to put a thumb up on their chin', 'Last to point at a window', 'Last to touch their left shoulder', 'Last to smile with teeth',
];
const C2: Entry[] = [
  'Last to make a duck face', 'Last to stick out their tongue', 'Last to touch an elbow to the table', 'Last to stand on one leg',
  'Last to do a little dance', 'Last to stand up and sit back down', 'Last to give a thumbs up', 'Last to make a monkey noise',
  'Last to cross their eyes', 'Last to wave at the phone',
  'Last to puff out their cheeks', 'Last to wink both eyes one after the other', 'Last to salute like a captain', 'Last to do jazz hands',
  'Last to meow like a cat', 'Last to point at the person on their left', 'Last to make finger guns', 'Last to pretend to row a boat',
  'Last to pull a silly scary face', 'Last to touch their nose with a pinky', 'Last to shout "booyah"', 'Last to air-high-five the centre',
  'Last to wiggle their eyebrows', 'Last to curl their lip like Elvis', 'Last to put both elbows on their knees', 'Last to yell a food name',
  'Last to drum on the table', 'Last to clap behind their back', 'Last to give themselves a hug', 'Last to strike a superhero pose',
];
const C3: Entry[] = [
  'Last to put a coaster on their head', 'Last to spin around three times', 'Last to touch the floor',
  'Last to hold a plank position for a second', 'Last to hug the person on their right', 'Last to do a fake sneeze',
  'Last to do a victory dance', 'Last to hop on one foot', 'Last to lie down on the floor', 'Last to bark like a dog',
  'Last to do two jumping jacks', 'Last to touch a wall in the room', 'Last to crouch down low', 'Last to balance on tiptoes',
  'Last to do a quick squat', 'Last to high-five the person across from them', 'Last to roar like a lion', 'Last to touch their heel to their seat',
  'Last to hold a wall-sit pose for two seconds', 'Last to swap seats with a neighbour', 'Last to flap their arms like a chicken',
  'Last to march on the spot for five steps', 'Last to bow deeply to the table', 'Last to balance a napkin on their palm',
  'Last to touch both hands behind their back', 'Last to shout "last orders"', 'Last to jump once in the air',
  'Last to touch their forehead to the table edge', 'Last to pretend to swim freestyle', 'Last to freeze in a karate stance',
];
const C4: Entry[] = [
  ['Last to blow a kiss to the table', ['kissing']], ['Last to wink at someone', ['sexual']],
  ['Last to say "ooh la la" in a sexy voice', ['sexual']], ['Last to strike a pin-up pose', ['sexual']],
  ['Last to give the person on their left a compliment on their looks', ['sexual']], ['Last to do a slow sultry hair flip', ['sexual']],
  ['Last to take off one sock', ['stripping']], ['Last to show off a flexed muscle', ['sexual']],
  ['Last to blow a kiss to someone across the table', ['kissing']], ['Last to whisper something cheeky to a neighbour', ['sexual']],
  ['Last to lick their lips dramatically', ['sexual']], ['Last to trace their own collarbone with one finger', ['sexual']],
  ['Last to give a sultry "how you doin\'" look', ['sexual']], ['Last to kiss the back of their own hand', ['kissing']],
  ['Last to undo or adjust a jacket, hoodie, or collar dramatically', ['stripping']], ['Last to point at the best-dressed person here', ['sexual']],
  ['Last to mouth a silent "call me" to the table', ['sexual']], ['Last to hold hands with a willing neighbour', ['touching']],
  ['Last to tilt their chin up and model-pout', ['sexual']], ['Last to pat the seat beside them invitingly', ['sexual']],
  ['Last to say "gorgeous" in their deepest voice', ['sexual']], ['Last to do a slow hip sway from their seat', ['physical', 'sexual']],
  ['Last to take off one shoe or accessory', ['stripping']], ['Last to high-five or squeeze a neighbour\'s shoulder gently', ['touching']],
  ['Last to flash a cheeky eyebrow raise across the table', ['sexual']], ['Last to blow a kiss into the air', ['kissing']],
  ['Last to purr like a cat', ['sexual']], ['Last to drape an arm over the back of a neighbour\'s chair (if cool)', ['touching']],
  ['Last to pretend to fan themselves from the heat', ['sexual']], ['Last to drop a one-word flirtatious toast', ['sexual']],
];
const CSRC: Record<Level, Entry[]> = { 1: C1, 2: C2, 3: C3, 4: C4 };

export const CHALLENGES: Prompt[] = ([1, 2, 3, 4] as Level[]).flatMap((level) =>
  CSRC[level].map((e, i): Prompt => {
    const text = typeof e === 'string' ? e : e[0];
    const tags = typeof e === 'string' ? [] : e[1];
    const tg: Tag[] = level >= 3 && level < 4 ? ['physical', ...tags] : tags;
    return { id: `ref-${level}-${i + 1}`, level, text, ...(tg.length ? { tags: tg } : {}) };
  }),
);

export const ITEM_BY_ID: ReadonlyMap<string, Prompt> = new Map([...RHYME_WORDS, ...CHALLENGES].map((p) => [p.id, p]));
