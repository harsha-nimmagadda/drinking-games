import type { Prompt } from '../../drink/content';
import type { Level, Tag } from '../../drink/night';

/** Starting words for Rhyme Chain and physical-reflex challenges. Ids are `rhy-<level>-<n>` / `ref-<level>-<n>`. */
type Entry = string | [string, Tag[]];

const R1: string[] = [
  'cat', 'night', 'tree', 'blue', 'moon', 'beer', 'time', 'stone', 'play', 'light', 'door', 'ground', 'cake', 'rain', 'sky',
  'bean', 'hat', 'wall', 'fun', 'ball', 'sing', 'dance', 'cheese', 'boat', 'train',
];
const R2: string[] = [
  'cheers', 'pint', 'mate', 'burp', 'cool', 'fool', 'chat', 'glass', 'beat', 'laugh', 'shout', 'party', 'snack', 'pizza', 'bold',
  'crowd', 'prank', 'taste', 'jam', 'bar', 'mess', 'round', 'toast', 'joke', 'roar',
];
const R3: string[] = [
  'shot', 'drunk', 'wine', 'spin', 'sway', 'wild', 'loud', 'dizzy', 'fall', 'stagger', 'tequila', 'lime', 'chug', 'cup', 'late',
  'cheer', 'stuck', 'swear', 'rum', 'hurl', 'gin', 'clink', 'last', 'pour', 'brew',
];
const R4: Entry[] = [
  ['bed', ['sexual']], ['kiss', ['kissing']], ['hot', ['sexual']], ['bare', ['sexual']], ['tease', ['sexual']],
  ['sweet', ['sexual']], ['lips', ['kissing']], ['bite', ['sexual']], ['skin', ['sexual']], ['wink', ['sexual']],
  ['close', ['sexual']], ['heat', ['sexual']], ['touch', ['touching']], ['moan', ['sexual']], ['sheet', ['sexual']],
  ['dare', ['sexual']], ['sin', ['sexual']], ['thrill', ['sexual']], ['purr', ['sexual']], ['crush', ['sexual']],
  ['flirt', ['sexual']], ['sultry', ['sexual']], ['tight', ['sexual']], ['neck', ['kissing']], ['steam', ['sexual']],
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
];
const C2: Entry[] = [
  'Last to make a duck face', 'Last to stick out their tongue', 'Last to touch an elbow to the table', 'Last to stand on one leg',
  'Last to do a little dance', 'Last to stand up and sit back down', 'Last to give a thumbs up', 'Last to make a monkey noise',
  'Last to cross their eyes', 'Last to wave at the phone',
];
const C3: Entry[] = [
  'Last to put a coaster on their head', 'Last to spin around three times', 'Last to touch the floor',
  'Last to hold a plank position for a second', 'Last to hug the person on their right', 'Last to do a fake sneeze',
  'Last to do a victory dance', 'Last to hop on one foot', 'Last to lie down on the floor', 'Last to bark like a dog',
];
const C4: Entry[] = [
  ['Last to blow a kiss to the table', ['kissing']], ['Last to wink at someone', ['sexual']],
  ['Last to say "ooh la la" in a sexy voice', ['sexual']], ['Last to strike a pin-up pose', ['sexual']],
  ['Last to give the person on their left a compliment on their looks', ['sexual']], ['Last to do a slow sultry hair flip', ['sexual']],
  ['Last to take off one sock', ['stripping']], ['Last to show off a flexed muscle', ['sexual']],
  ['Last to blow a kiss to someone across the table', ['kissing']], ['Last to whisper something cheeky to a neighbour', ['sexual']],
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
