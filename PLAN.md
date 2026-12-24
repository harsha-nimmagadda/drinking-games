# Bottoms Up: plan and architecture

Drinking games for a **group of adults of legal drinking age** (2-16 players). Every game can be played:

- **One phone on the table** (`mode: 'pass'`): pass & play. Most drinking games are a **shared screen** everyone
  looks at (`summary.passTo` null); the "pass the phone" curtain is only used for secret votes.
- **Everyone's phone** (`mode: 'online'`): the PeerJS star room from the other collections (room code / invite link,
  text chat + voice), up to 16 phones.

Adults only: an **age gate** on first visit ("of legal drinking age"). Content is filtered by the night's **level**
(Chill, Rowdy, Wasted, Dirty) and the categories the group switched off (**nope** list). A **drink tally** follows the
crew across games all night (who drank what, "most wasted" leaderboard).

Vite + TypeScript, DOM UI, no framework. Shell, net layer, chat/voice, dialogs, synth, service worker and the party
kit come from `../party games` (big rooms / gossip mesh removed, like `../couple games` did). PeerJS prefix
`bottomsup-`, storage prefix `bu.`. Dev port 5230.

## Polish pass (status, 2026-12-24)

Goal: every game feels like its own standalone app (own art, fonts, colours, sounds, start and results screens).
Reference: `../notebook games` (read only). Claude only, no agy. One game at a time.

- **Step 1, review and directions: approved by the user on 2026-12-24.** `docs/art-direction.html` holds one
  direction per game, the shell fixes, the bugs found per game and the polishing order. Also approved: nobody "wins"
  for drinking most; Power Hour is 1 sip a round with a water round every 10; npm fonts and CC0 assets are allowed.
- **Step 2, shared shell fixes: done (2026-12-24).** What games can use now (types in `src/games/types.ts`):
  - `html[data-game="<id>"]` is set on a game's page, lobby and match (`src/shell/theme.ts`): scope each `theme.css` under it.
  - `renderHero()` and `renderResults(ctx)` on the GameDef; `SampleBank` (`src/audio/samples.ts`) for sound files.
  - Each game is its own chunk. `meta.ts` (name, rules, icon) is loaded with the home screen, `index.ts` on demand.
  - Outcomes: `title`, plus `{seat:N}` tokens in title and text (`src/games/outcome.ts`). Leave `winners` empty when the
    result is only "drank most".
  - `ctx.requestEnd` is set only on one phone or for the online host: show End only then. The host drops a guest's `end`.
  - `engine.skip` lets the online host move on from an idle player after 25 s.
    Power Hour has none: it runs on its timer.
  - `summary.quiet` (no "Your turn!" banner), `lingerMs` (hold the view before the curtain), `counts` (shots, finishes and
    waters for the tally; every game still has to supply them during its own polish).
  - Landscape phones: board left, prompt and buttons right. Large pieces (cards, wheel, dice, timer ring) still need
    their own landscape sizes in each game's polish.
- Family kit: `src/kits/say-it/` (`FitText`, `LevelControl`, `DrinkSheet`, `calm()`). Structure only; each game styles `si-*`.
- Kenney blocks automated downloads and there is no audio or image converter here, so sounds are synthesised and
  textures are drawn in SVG/CSS. Fonts come from `@fontsource/*` (import only the `latin-*` files).
- Status per game (each game edits only its own line):
  - Drink or Dare: done (2026-12-24). Posters are built in `poster.ts`; `pub.wall` holds the last 6 cards and `pub.best` each
    player's boldest one for the results. An exhausted deck is recycled, oldest half first. Not tried: real phones, sounds by ear.
  - Never Have I Ever: done (2026-12-24). Line-up with a height chart, drawn suspects, staged reveal, case file; five rule bugs fixed.
  - Most Likely To: done (2026-12-24). Awards night: ballots read one by one, then the envelope; programme as results. If a player
    leaves mid-vote everyone's ballot reopens, so the public view never hints who voted for them. Not tried: real phones, sounds by ear.
  - Bus Ride: done (2026-12-24). Night bus: cards in lit windows, a route line for the streak, the pyramid as a timetable, a travel
    ticket as results. Drinks count only once taken, so every one can be water. Not tried: real phones, sounds by ear.
  - Ring of Rules: done (2026-12-24). Oak tavern table: touch any card in the ring to pull it, a tankard fills with every king, house
    rules are carved on a board you can always open. The host may tap for a player who is away. Only the slots left in the ring are
    public, never the order of the deck. Not tried: real phones, sounds by ear.
  - Spin & Sip: done (2026-12-24). Fairground stall: new `spinning` phase (host-timed, so no screen shows the result early), swipe sets the
    spin's look only, card slides over the attraction, prize board with the longest lucky streak; shorter wedge names, rule bugs fixed.
  - Sip Dice: done (2026-12-25). CSS 3D dice (swipe, shake or button), the hat flies to a new Boss. A Boss who rolls 1+2 keeps the hat; every drinker picks water on their own phone (`water` action); skipping a new Boss leaves them the hat. Results star the longest-serving Boss.
  - Quick Fire: done (2026-12-25). A tin of matchboxes, one label per mini-game, swipe the match to start. Phones report their own
    reflex time and the host caps it to what is believable; turn actions name their turn, so late taps never hit the next player; only the
    player whose turn it is (or the next one, for a repeat) can call a mistake. Results: burnt boxes and a row of matches each.
  - Power Hour: done (2026-12-25). Turntable: the countdown on the label, the arm steps once a second, the hour as a waveform. One sip a round at
    every pace, water every tenth round; twist amounts still follow the pace. A round is settled when it closes, so wrong taps can be undone.
    Online you tap only yourself, the host anybody. Rounds that pass while the host phone sleeps count as missed, not as sips. The clock is
    sent again every 10 s. Not tried: real phones, sounds by ear.
- Family: Drink or Dare, Never Have I Ever, Most Likely To (small shared prompt kit). The rest stand alone.
- Order (ask before each next game): shell fixes, Drink or Dare, Never Have I Ever, Most Likely To, Bus Ride, Ring of Rules, Spin & Sip,
  Sip Dice, Quick Fire, Power Hour.
- No game has bots, so testing is pass & play plus online in two tabs.

## Games

All names, rule wording and content are original (genre games, never branded names / text).

| id | Game | What | Players | order |
|---|---|---|---|---|
| `drink-or-dare` | Drink or Dare (REFERENCE) | Truth or dare; refuse = drink the card's penalty | 2-16 | 10 |
| `never-have-i` | Never Have I Ever | Prompt; everyone who has done it drinks; "guiltiest" tally | 2-16 | 20 |
| `most-likely` | Most Likely To | Secret vote on who's most likely to...; most votes drinks | 3-16 | 30 |
| `ring-of-rules` | Ring of Rules | Draw from a virtual deck around the circle; every rank is a rule; last king = finish the cup | 2-16 | 40 |
| `bus-ride` | Bus Ride | Four guessing rounds, then a pyramid where you hand out drinks; whoever drank the most rides the bus | 2-10 | 50 |
| `spin-sip` | Spin & Sip | Spin a wheel / a bottle / shot-glass roulette that decides who drinks what | 2-16 | 60 |
| `sip-dice` | Sip Dice | Roll two dice; combos give / hand out drinks; a "Boss" role passes around | 2-16 | 70 |
| `power-hour` | Power Hour | A sip every minute for an hour (or 30 / 100) with chimes and twist cards | 2-16 | 80 |
| `quick-fire` | Quick Fire | Mini-games: hot-potato bomb, buzz counting, categories, reflex; loser drinks | 2-16 | 90 |

## The drink kit (src/drink) — every game uses it

| module | what |
|---|---|
| `night.ts` | `Night` (tonight's crew + rules), `NightRules`, defaults, `parseNight` / `parseRules` (validate untrusted JSON, never throw), load/save (`bu.night.v1`), `LEVELS`, `TAGS`, `PACES` metadata. |
| `drinks.ts` | `Drink` type, `scaleDrink(d, rules)`, `drinkText(d)`, `drinkUnits(d)` (for the tally). |
| `content.ts` | `Prompt` type, `eligible(prompts, rules, opts)`, `fill(text, ctx)` templating, `pickPrompt(rng, pool, avoidIds)`. |
| `tally.ts` | Night tally (`bu.tally.v1`): per-name units / shots / finishes / waters, `record`, `reset`, `leaderboard()`, `wastedTitle(units)`. Plus `TallyTracker` the shell uses to turn `summary.drinks` deltas into tally records. |
| `cards.ts` | Playing cards: `Card` (rank 1-13, suit), `newDeck(rng)`, `rankName`, `isRed`, `cardFace(card, size)` DOM/SVG face (and a card back), `flipIn` animation. Used by Ring of Rules and Bus Ride. |
| `gate.ts` | Age gate shown before anything on first visit (`bu.age.v1`). |
| `nightScreen.ts` | The "Tonight" screen: crew names, level, pace, shots, nope chips, water breaks; and the tally leaderboard. |
| `ui.ts` | Shared widgets: `levelBadge`, `drinkChip`, `DrinkCard` (flip-in card with level colour + drink chip), `WhoDrinks` (avatars + drinks + "Cheers" button), `Timer` (circular countdown), `seatPicker` (tap a player). |

```ts
type Level = 1 | 2 | 3 | 4;                 // 1 Chill, 2 Rowdy, 3 Wasted, 4 Dirty (sexual)
type Pace = 'light' | 'normal' | 'heavy';   // sip multiplier 0.5 (min 1) / 1 / 2
type Tag = 'sexual' | 'kissing' | 'touching' | 'stripping' | 'gross' | 'outside' | 'phone' | 'messy' | 'physical' | 'call';
interface NightRules {
  level: Level;        // the MAX level; games may ramp up to it
  pace: Pace;
  shots: boolean;      // false: shots / finish-your-drink become sips
  nope: Tag[];         // prompts with any of these tags never appear
  water: boolean;      // occasional water-break cards in games that draw cards
}
interface Night extends NightRules { crew: string[] }   // 0..16 names, the default pass & play seats

type Drink =
  | { k: 'sip'; n: number }    // n = 1..10 base sips (before pace)
  | { k: 'shot' }
  | { k: 'finish' }            // finish your drink
  | { k: 'water' };            // drink some water (0 units)
// scaleDrink: sips * pace (round, min 1, max 20); shots off -> shot = 4 sips, finish = 6 sips (then pace).
// drinkUnits: sip = n, shot = 4, finish = 6, water = 0.   drinkText: "3 sips", "a shot", "finish your drink", "water"

interface Prompt {
  id: string;                  // stable, unique per game
  level: Level;
  text: string;                // template, see fill()
  tags?: Tag[];
  drink?: Drink;               // the penalty / amount (games define the default)
  min?: number;                // needs at least this many players
}
```

Templating (`fill(text, { names, actor, target?, drink?, rules })`): `{a}` actor name, `{b}` target name (or a
random other player picked by the game), `{left}` / `{right}` neighbours of the actor (seat order = around the
table), `{drink}` the scaled drink text, `{all}` "everyone". Unknown tokens stay as-is.

**Levels**: 1 Chill (social, light, safe for any party), 2 Rowdy (embarrassing, crude humour, roasting),
3 Wasted (heavier drinking, shots, messy and physical challenges), 4 Dirty (sexual questions, kissing, flirting,
stripping to underwear max; tagged; consensual, playful, never coercive). Levels are cumulative.

**Settings plumbing**: the shell merges the night's rules into every match: `settings.night` is always a valid
`NightRules` when `engine.init` runs (pass & play: this device's Night; online: the host's). Game settings parse it
with `parseRules` and keep it. Pass & play seat names default to `night.crew`.

**Drink tally plumbing**: `ViewSummary.drinks?: number[]` = per-seat cumulative drink **units** this match (after
pace scaling; water = 0). The shell's `TallyTracker` records deltas into the night tally by player name on every
device (each device keeps the whole table's tally). Engines just keep a `drinks: number[]` in state and bump it when
someone drinks (on confirmation, e.g. "Cheers" / "Done", or automatically when the rule says so).

**Safety (light, never preachy)**: the gate says "know your limits, look after your mates, never drink and drive";
every drink card can be swapped for water by the drinker with a small "💧" button (counts 0 units, no penalty);
optional water-break cards; no content about drunk driving, drugs, dangerous stunts, alcohol-poisoning feats,
minors, non-consent, real people, or anything illegal. Dirty level stays consensual and opt-in (nope tags).

## Architecture (inherited from Party Games)

```
src/games/types.ts        THE GAME CONTRACT (read first). GameDef = engine + split views + settings + UI.
src/games/registry.ts     auto-discovers src/games/<id>/meta.ts and loads index.ts on demand (never edit it to add a game).
src/games/rng.ts          seeded RNG + shuffle (keep rng state in your game state).
src/games/util.ts         validation helpers + cleanText / normalizeWord / sameWord for free text.
src/games/<id>/           one folder per game: meta.ts (name, rules, icon), index.ts (GameDef), engine.ts, ui.ts, prompts.ts (content).
src/games/drink-or-dare/  REFERENCE GAME: copy it.
src/drink/                DRINK KIT (above).
src/party/                party kit: PartyScreen, promptCard, VoteGrid, TextEntry, Countdown, avatar, confetti...
src/shell/                runner, match screen, online room, app (home, game page, local setup).
src/net/                  PeerJS star rooms, voice.
src/ui/                   h(), dialogs, toasts, chat, widgets.
tests/                    Vitest. tests/drink-or-dare.test.ts is the pattern.
```

Online model: host-authoritative; guests send actions, receive `{pub, priv}` (shared view + only their own
secrets). Pass & play: `summary(pub).passTo` drives the curtain; `passTo: null` = shared screen, the UI acts with
`ctx.act(action, seat)` (on one phone every seat is local: the UI must let people pick who acts / who drank).

Views carry no clock: timed phases put `{ limitMs, counter }` in the public view (Countdown / kit Timer).
Budgets: public view <= 24 KB at 16 players, private view <= 4 KB, action <= 4 KB.

## Writing a game (checklist)

1. Copy `src/games/drink-or-dare/` to `src/games/<id>/`. Everything lives in that folder (+ `tests/<id>.test.ts`).
2. Engine pure and deterministic (seeded rng in state, `now` not `Date.now()`), `apply` returns null if illegal,
   never mutates, `leave` implemented (a vanished player is skipped; the game never stalls).
3. Views: secrets (secret votes before reveal) only in `privateView`; after the match `publicView` reveals.
   `parseView` validates everything.
4. Content as `Prompt[]` with **stable unique ids**, spread over all 4 levels, tagged honestly. Original writing:
   funny, social, party energy. `{drink}` in text where the amount matters.
5. Settings: `defaults`, `parse` (clamp, never throw, keep `night` via `parseRules`), `form`, `summary`.
6. UI with the party kit + drink kit, 360 px wide portrait first, big touch targets, readable from across a table
   (big text on the shared screen), the bar palette (`var(--accent)` etc.). Show the level badge on prompt cards and
   the drink chip on every "who drinks" moment. Keep `summary.drinks` up to date.
7. Flags: `minPlayers`, `maxPlayers` (<= 16), `passAndPlay: true`, `hiddenInfo` only if there are secret votes,
   `order`, original inline SVG icon (viewBox 0 0 100 100, bright fills, dark `#120d1c` outlines: glasses, dice,
   bottles, cards).
8. Tests: rules, filters respected (level / nope never violated over many seeds), drinks counted correctly,
   illegal actions, redaction, parseView/parseAction rejection, full simulated matches via `MatchRunner` at 2 / 6 /
   16 players, size budgets, content sanity (unique ids, every level non-empty, only known tokens).
9. `npx tsc --noEmit`, `npx vitest run`, `npx vite build` pass.
