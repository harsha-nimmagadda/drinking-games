import type { Prompt } from '../../drink/content';
import type { Level, Tag } from '../../drink/night';

/**
 * Categories for Hot Potato Bomb and Category Clash ("name things that..."). Ids are `cat-<level>-<position>`:
 * append to the arrays, never reorder.
 */
type Entry = string | [string, Tag[]];

const L1: Entry[] = [
  'Beer brands', 'Things in a kitchen', 'Pizza toppings', 'Cocktails', 'Things you take on a beach trip',
  'Types of pasta', 'Movie snacks', 'Things with wheels', 'Famous duos', 'Fruits that are red',
  'Things you find in a bathroom', 'Breakfast foods', 'Card games', 'Things that are yellow', 'Ice cream flavours',
  'Things in a pub', 'Board games', 'Reasons to celebrate', 'Hot drinks', 'Things at a wedding',
  'Cheeses', 'Things you can wear on your head', 'Animals at a zoo', 'Songs you sing in the shower', 'Party snacks',
  'Things in a gym', 'Types of dance', 'Fast food chains', 'Things that are round', 'Holiday destinations',
  'Words for a friend', 'Sports played with a ball', 'Things you pack for a festival', 'Cartoon characters', 'Pub quiz topics',
  'Things in a toolbox', 'Chocolate bars', 'Things that fly', 'Wine varieties', 'Things on a barbecue',
  'Ways to cook an egg', 'Things in a handbag', 'Musical instruments', 'Spirits you can order at a bar', 'Things you do on a lazy Sunday',
  'Superheroes', 'Things in a classroom', 'Soft drinks', 'Things that are sticky', 'Reasons to call in sick',
  'Dog breeds', 'Ice lollies and frozen treats', 'Countries in Europe', 'Things in a cinema', 'Pizza places or burger chains',
  'Boardwalk or fairground rides', 'Green vegetables', 'Famous movie villains', 'Things on a desk', 'Video game consoles',
  'Flavours of crisps', 'Things in a garden', 'Dances from the 90s or 2000s', 'Types of sandwich', 'Things you keep in a car boot',
  'Musical genres', 'Olympic sports', 'Things you plug into a wall', 'Books everyone had to read at school', 'Famous landmarks',
];

const L2: Entry[] = [
  'Excuses for being late', 'Things you say when you are lying', 'Embarrassing things to be caught singing', 'Bad first date ideas',
  'Worst jobs', 'Things you should never do at a wedding', 'Hangover cures', 'Reasons to dump someone',
  'Things you hide when guests come round', 'Awful pick-up lines', 'Things people lie about on a CV', 'Worst things to find in your food',
  'Things a bad boss says', 'Terrible gifts', 'Cheesy love songs', 'Things you do when nobody is watching',
  'Worst haircuts', 'Things you pretend to like', 'Things that make you cry for no reason', 'Nicknames you would hate',
  'Things you say to get out of a plan', 'Reality TV clichés', 'Things drunk people say', 'Regrettable tattoo ideas',
  'Awkward things to say to your in-laws', 'Awkward things to say in an elevator', 'Things that smell terrible', 'Ways to ruin a party',
  'Dating app red flags', 'Things to shout at a karaoke bar', 'Insults that are actually compliments', 'Guilty pleasures',
  'Things your mum would not approve of', 'Worst fancy dress costumes', 'Things you panic-buy', 'Signs you had too much',
  'Things you do to look busy at work', 'Things in your search history you would hide', 'Awkward group chat moments', 'Embarrassing ringtones',
  'Things said at the end of a bad night out', 'Worst festival experiences', 'Dad jokes', 'Things you can fake',
  'Terrible roommates habits', 'Things you do on public transport you should not', 'Ridiculous celebrity baby names', 'Things only a drunk person orders',
  'Silly things to argue about', 'Worst things to hear from a taxi driver',
  'Weird things people collect', 'Things you blame on the Wi-Fi', 'Worst flavours for toothpaste', 'Passive-aggressive office phrases',
  'Things you do when you forget someone name', 'Annoying habits in a shared kitchen', 'Bad excuses for not replying to a text', 'Things you regret buying at 2am online',
  'Terrible superhero powers', 'Things you should not say to a hairdresser', 'Songs that get stuck in your head forever', 'Reasons people get banned from group chats',
  'Awkward things to say at a funeral', 'Worst toppings on a pizza', 'Things parents do that embarrass you', 'Silly phobias',
  'Things you complain about when it rains', 'Worst advice you have ever been given', 'Useless things people keep in a junk drawer', 'Trends everyone regrets wearing',
];

const L3: Entry[] = [
  'Things you do at 3am', 'Drinking game rules', 'Shots you regret', 'Things you text when drunk',
  'Worst hangover symptoms', 'Things to yell at a referee', 'Cocktails that taste like regret', 'Excuses for another round',
  'Things you wake up with after a big night', 'Last-orders announcements', 'Toasts', 'Things you lose on a night out',
  'Things you eat at 2am', 'Dance moves you do when drunk', 'Reasons to take a shot right now', 'Things you promise yourself the morning after',
  'Bar tricks', 'Things a bouncer says', 'Ways to say you are drunk', 'Terrible karaoke songs',
  'Things you say to the bartender', 'Things a drunk friend confesses', 'Places you have fallen asleep', 'Things in a messy flat after a party',
  'Dares from a party', 'Cheap spirits', 'Pub names', 'Things you say after one drink too many',
  'Chasers', 'Things shouted on a dancefloor', 'Reasons you are the designated hype man', 'Things you do when the music is too loud',
  'Words you cannot pronounce after a few', 'Phone numbers you should not have saved', 'Things that go wrong at a house party', 'Beers from around the world',
  'Things you bargain with at 4am', 'Famous drunken mistakes', 'Things people do to hide being drunk', 'Rounds you have owed',
  'Craziest things in a bar', 'Names for a hangover', 'Things you say before a shot', 'Late-night snacks you swear by',
  ['Smells you get on the last tube home', ['gross']], ['Things found in a club toilet', ['gross']], 'Reasons you ran away from the bar',
  'Things you never say sober', 'Things that happen when the lights come on at the club', 'Ways to get kicked out of a bar',
  'Things you spill on yourself at a party', 'Reasons the DJ ignored your song request', 'Things you shout from a balcony or doorway', 'Drinks that look radioactive',
  'Excuses for losing your friends at a festival', 'Things in a kebab shop at midnight', 'Songs that make the whole bar sing', 'Things people leave behind at pre-drinks',
  'Weird places to find a missing shoe', 'Reasons a night out ended way too early', 'Drinks you refuse to order again', 'Things you say to convince people to stay out',
  'Items in a hangover survival kit', 'Games people invent with plastic cups', 'Moments you check your bank balance in fear', 'Things you swear you saw in the smoking area',
  'Excuses for ordering a double', 'Classic pre-drinks playlists or artists', 'Things you drop on the dancefloor', 'Ways to tell it is time for water',
];

const L4: Entry[] = [
  'Things you say in bed', 'Pet names for a partner', 'Worst pick-up lines', 'Date night outfits',
  'Things that are sexy', 'Songs to slow dance to', 'Flirty emojis', 'Things you whisper in someone ear',
  'Turn-offs', 'Turn-ons', 'Things people lie about in the bedroom', 'Awkward things to hear through a wall',
  'Things you find in a nightstand', 'Ways to say you are tipsy and flirty', 'Romantic movies', 'Words for a kiss',
  'Things you do before a date', 'Ways to get someone number', 'Things said on a first date that ruin it', 'Excuses for staying the night',
  'Things on a dating profile', 'Places to have a first kiss', 'Ways to say goodnight reluctantly', 'Sexy foods',
  'Cringey compliments', 'Reasons to be jealous', 'Things in a hotel room for two', 'Walk of shame essentials',
  'Names for a crush', 'Things a flirty bartender says', 'Spicy texts you should not send', 'Ways to say you are interested',
  'Romantic gestures', 'Things you regret doing in a hot tub', 'Songs with sexy lyrics', 'Perfumes and colognes',
  'Things to do under the mistletoe', 'Ways to break the ice at a bar', 'Honeymoon destinations', 'Fantasy date locations',
  'Things people do when they fancy someone', 'Ways to say you want a kiss', 'Things that make you blush', 'Reasons to swipe right',
  'Chat-up lines that actually work', 'Cheeky nicknames for body parts', 'Things you wear to impress', 'Things you tell a bad kisser',
  'Things you do to sneak out quietly', 'Moves on the dance floor that are a bit much',
  'Reasons to swipe left immediately', 'Things you hide when a date comes over', 'Places you should not hook up', 'Flirty truths you hope nobody asks',
  'Things that kill the mood instantly', 'Songs for a steamy night in', 'Things you notice first about a crush', 'Awkward interruptions during a hookup',
  'Ways to hint you want to go home together', 'Cheeky dares for a date night', 'Things in a spicy group chat', 'Body parts people compliment most',
  'Worst places to bump into an ex', 'Things people pretend to like in bed', 'Flirty dares involving ice or drinks', 'Signs someone is totally into you',
  'Things you text the morning after', 'Secret spots at a house party', 'Compliments that sound dirty out of context', 'Things you pack for a weekend getaway with a crush',
];

const SOURCE: Record<Level, Entry[]> = { 1: L1, 2: L2, 3: L3, 4: L4 };

export const CATEGORIES: Prompt[] = ([1, 2, 3, 4] as Level[]).flatMap((level) =>
  SOURCE[level].map((e, i): Prompt => {
    const text = typeof e === 'string' ? e : e[0];
    let tags: Tag[] = typeof e === 'string' ? [] : e[1];
    if (level === 4) {
      tags = [...new Set<Tag>([...tags, 'sexual', ...(/kiss/i.test(text) ? (['kissing'] as Tag[]) : [])])];
    }
    return { id: `cat-${level}-${i + 1}`, level, text, ...(tags.length ? { tags } : {}) };
  }),
);

export const CATEGORY_BY_ID: ReadonlyMap<string, Prompt> = new Map(CATEGORIES.map((p) => [p.id, p]));
