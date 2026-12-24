/**
 * GAME CONTRACT for Bottoms Up. Every game lives in src/games/<id>/ and default-exports a GameDef from
 * src/games/<id>/index.ts, with its name, rules and icon in meta.ts. The registry (src/games/registry.ts) discovers games automatically: adding a game never
 * touches shared files. src/games/drink-or-dare/ is the reference implementation: copy it.
 *
 * Model: host-authoritative, 2-16 players (one phone on the table or everyone's phone online).
 *  - The ENGINE is pure and deterministic: (state, seat, action, now) -> new state. No DOM, no Math.random
 *    (use the seeded rng in src/games/rng.ts and keep its state in your game state), no Date.now() (use `now`).
 *    It runs on the host (online) or locally (pass & play). Guests never run it.
 *  - VIEWS ARE SPLIT in two:
 *      publicView(s)        -> P   what EVERYONE may see (scores, phase, prompt, who voted, timers...).
 *      privateView(s, seat) -> Q   small per-seat secrets (your secret votes before reveal...). null when the
 *                                  seat has no secret right now.
 *    A UI always receives `{ pub, priv }` (PartyView). Spectators and the end-of-match screen get `priv: null`,
 *    so once the match is over publicView must REVEAL everything relevant.
 *    Both parts travel as JSON and are validated with parseView on arrival.
 *  - The UI renders a view and turns taps into actions. It never mutates state.
 *
 * SIZE BUDGETS (JSON.stringify length; tests should check them at the game's max player count):
 *  - publicView  <= 24 KB at maxPlayers
 *  - privateView <= 4 KB
 *  - an action   <= 4 KB
 *
 * FREE TEXT from players (answers, clues, guesses, names) is untrusted: clean it in parseAction with cleanText()
 * from src/games/util.ts (strips control chars, caps length) and render it with textContent only (never innerHTML).
 * Compare guesses with normalizeWord()/sameWord().
 */
import type { BotLevel } from '../net/api';

export type { BotLevel };
export type Seat = number;

export interface PlayerInfo {
  seat: Seat;
  name: string;
  kind: 'human' | 'bot';
  botLevel?: BotLevel;
}

/** What a UI receives. `priv` is null for spectators, the end screen and the shared pass-and-play screen. */
export interface PartyView<P, Q> {
  pub: P;
  priv: Q | null;
}

export interface Outcome {
  /** Winning seats (several = shared win). Empty = nobody wins. Never list someone just for drinking the most. */
  winners: Seat[];
  /** Results headline, replacing the automatic "X wins!". May contain `{seat:N}` tokens (src/games/outcome.ts). */
  title?: string;
  /** One line shown under the title. May contain `{seat:N}` tokens; the shell fills in the names. */
  text?: string;
}

/** Cheap facts about the PUBLIC view that the shell needs (turn indicator, player strip, results, bots, curtain). */
export interface ViewSummary {
  /**
   * Seats that may act right now (public knowledge: never list only the werewolves at night, list everyone or nobody).
   * Used for the "active" ring in the player strip, the canAct hint and bots. Empty while nobody can act.
   */
  toAct: Seat[];
  /** Per-seat score shown in the player strip and on the results screen (index = seat). Omit if no score. */
  scores?: (number | string)[];
  /** Per-seat cumulative drink units this match (after pace scaling; water = 0). Fed into the night tally. */
  drinks?: number[];
  /** Optional per-seat cumulative counts behind `drinks`, for the night tally's extra columns. */
  counts?: { shots?: number[]; finishes?: number[]; waters?: number[] };
  /** True when acting is only housekeeping (e.g. "Next round"): no "Your turn!" banner. */
  quiet?: boolean;
  /**
   * PASS & PLAY: when the phone passes from one private view to the next person, keep the current player's own view
   * (input off) this long first, so they see what they did before the curtain comes up.
   */
  lingerMs?: number;
  /** Per-seat team index (0..5, see src/party/colors.ts) to tint the player strip. Omit if no teams. */
  teams?: number[];
  /** Short status line, e.g. "Round 2 of 5 · discuss!". */
  status?: string;
  /** Non-null once the match is over. */
  outcome: Outcome | null;
  /**
   * PASS & PLAY ONLY (ignored online): the seat that should privately hold the device right now (see a role, draw
   * the secret word, write an answer). The shell shows a "Pass the phone to X" curtain, then gives the UI that
   * seat's full view. null/undefined = SHARED SCREEN: everyone looks together, the UI gets `priv: null`,
   * viewer null, and must say who acts with `ctx.act(action, seat)`.
   */
  passTo?: Seat | null;
}

/** Deterministic random source (see src/games/rng.ts). */
export interface Rng {
  next(): number; // [0, 1)
  int(n: number): number; // 0..n-1
}

export interface GameEngine<S, A, P, Q, St> {
  /**
   * New match. `seed` is random per match; `now` is ms (wall clock on the host). `mode` says how it is played
   * (e.g. pass & play needs no "everyone ready" timeouts while the phone goes round); keep it in the state if needed.
   */
  init(players: PlayerInfo[], settings: St, seed: number, now: number, mode: PlayMode): S;
  /** Validate an untrusted action from the wire (or the UI). Clean free text here (cleanText). */
  parseAction(x: unknown): A | null;
  /** Apply `seat`'s action. Return null if it is illegal (wrong phase, already voted...). Must not mutate `s`. */
  apply(s: S, seat: Seat, a: A, now: number): S | null;
  /**
   * Optional: called ~5x per second by the host for timed games (round timers, reveal pauses). Return a new state
   * when something changed, or null (the common case: keep it cheap).
   */
  tick?(s: S, now: number): S | null;
  /** What everyone may see. Must be JSON-serialisable. After the match ends it must reveal all relevant secrets. */
  publicView(s: S): P;
  /** `seat`'s small secrets, or null if it has none right now. Must be JSON-serialisable. */
  privateView(s: S, seat: Seat): Q | null;
  /** Validate an untrusted `{ pub, priv }` from the wire (priv may be null). Return null if anything is off. */
  parseView(x: unknown): PartyView<P, Q> | null;
  /** Summary of the PUBLIC view (so guests, spectators and the host all agree). */
  summary(pub: P): ViewSummary;
  /**
   * Optional: `seat` left for good (online guest disconnected). Return a new state that
   * skips that seat (e.g. drop them from votes so the round does not wait for them), or null for no change.
   */
  leave?(s: S, seat: Seat, now: number): S | null;
  /**
   * Optional: the online host skips `seat`, who is connected but idle. Move the game on without them this once
   * (nobody drinks for it); null if the game is not waiting for that seat.
   */
  skip?(s: S, seat: Seat, now: number): S | null;
  /**
   * Optional (most party games have none): bot move for `seat` (only called when seat is in summary.toAct).
   * May use `rng` freely. Return null to wait. Without `bot` the shell hides "vs computer" and bot slots.
   */
  bot?(s: S, seat: Seat, level: BotLevel, rng: Rng, now: number): A | null;
  /** Thinking pause before a bot move, ms (default 600). */
  botDelayMs?: number;
}

/** How this match is being played. */
export type PlayMode = 'online' | 'pass';

export interface UICtx<A, St> {
  /** Element the game renders into. It fills the play area below the shell's top bar; it is cleared on destroy. */
  mount: HTMLElement;
  players: PlayerInfo[];
  settings: St;
  /** Seats controlled on this device (online: just mine; pass & play: all humans). */
  localSeats: Seat[];
  mode: PlayMode;
  /**
   * Submit an action. `seat` defaults to the current viewer. On the shared pass-and-play screen (viewer null) the UI
   * must name the seat (e.g. "who is voting?"); it must be one of localSeats. The engine has the final word.
   */
  act(a: A, seat?: Seat): void;
  /**
   * Only set where this device may end the match early (one phone, or the online host). Asks for confirmation, then
   * submits `{ t: 'end' }`. Show an End button only when it is set.
   */
  requestEnd?: () => void;
  /** Play a shared sound (see src/shell/sfx.ts). */
  sound(name: import('../shell/sfx').SfxName): void;
}

export interface GameUI<P, Q> {
  /**
   * Render a view. The shell calls this after every state change (and when the phone is passed on).
   * `viewer`: whose eyes are on the screen (null = spectator, end of match, or the shared pass-and-play screen).
   * `canAct`: hint that `viewer` is in summary.toAct and the match is running.
   */
  update(view: PartyView<P, Q>, viewer: Seat | null, canAct: boolean): void;
  /** Remove listeners, timers, wake locks, sensors. */
  destroy(): void;
}

export interface SettingsDef<St> {
  defaults: St;
  /** Validate/clamp untrusted settings (from prefs or the wire). Never throws. */
  parse(x: unknown): St;
  /** Form for the lobby / local setup. `set` receives the full new settings. `disabled` for guests. */
  form(get: () => St, set: (s: St) => void, disabled: boolean): HTMLElement;
  /** One line, e.g. "5 rounds · 8 min". */
  summary(s: St): string;
}

/** The light part of a game (its meta.ts): enough for the home shelf and the lobby's game picker. */
export interface GameMeta {
  /** Folder name, lowercase-kebab. */
  id: string;
  name: string;
  /** One line for the home card. */
  blurb: string;
  /** How-to-play bullet points. */
  rules: string[];
  minPlayers: number;
  /** Max players in an online room or pass & play. <= 16. */
  maxPlayers: number;
  /** Offer "One phone on the table" (pass & play). Use summary.passTo for private moments. */
  passAndPlay: boolean;
  /** True if seats have secrets (roles, words). Pass & play then shows the "pass the phone" curtain for passTo. */
  hiddenInfo: boolean;
  /** Order on the home screen (lower first). */
  order: number;
  /** Inline SVG markup (viewBox 0 0 100 100) for the home card: bright fills, dark (#1b1035) outlines. */
  icon: string;
}

export interface ResultsCtx<P = any> {
  /** The final public view. */
  pub: P;
  outcome: Outcome;
  players: PlayerInfo[];
  localSeats: Seat[];
  mode: PlayMode;
  drinks?: number[];
  /** The match settings (tonight's rules included). */
  settings: unknown;
}

/** The full game (its index.ts), loaded on demand by src/games/registry.ts. */
export interface GameDef<S = any, A = any, P = any, Q = any, St = any> extends GameMeta {
  settings: SettingsDef<St>;
  engine: GameEngine<S, A, P, Q, St>;
  createUI(ctx: UICtx<A, St>): GameUI<P, Q>;
  /**
   * Optional title art for the game page, replacing the small icon. Theme: import the game's own theme.css from its
   * index.ts and scope every rule under html[data-game="<id>"] (see src/shell/theme.ts).
   */
  renderHero?(): HTMLElement;
  /** Optional results panel, replacing the shared scoreboard in the results dialog. */
  renderResults?(ctx: ResultsCtx<P>): HTMLElement;
}
