/**
 * The in-match screen shared by every game: top bar (back, title, status, chat, sound, rules), player strip (scales
 * to 16 players in star rooms and 100 in big rooms: compact chips, horizontal scroll), the game's own play area,
 * the pass-the-phone curtain (pass & play with hidden info) and the results sheet. Keeps the screen awake.
 * It talks to a MatchSource: a local MatchRunner (pass & play / vs computer / host) or a guest's stream of views.
 */
import { TallyTracker } from '../drink/tally';
import { withNames } from '../games/outcome';
import type { GameDef, GameUI, Outcome, PartyView, PlayerInfo, PlayMode, Seat, ViewSummary } from '../games/types';
import { avatar } from '../party/avatar';
import { burstConfetti } from '../party/confetti';
import { seatColor, teamColor } from '../party/colors';
import { WakeLock } from '../party/wakelock';
import type { ChatPanel } from '../ui/chat';
import { confirmDialog, openModal, type ModalHandle } from '../ui/dialog';
import { h } from '../ui/dom';
import { sfx } from './sfx';
import { setActiveGame } from './theme';

/** Online: how long the game may wait for someone before the host is offered to skip them. */
const IDLE_MS = 25_000;
const TURN_BANNER_MS = 1500;

export interface MatchSource {
  /** `{ pub, priv }` from `seat`'s perspective (null = public only). Guests only ever have their own seat's priv. */
  view(seat: Seat | null): PartyView<unknown, unknown>;
  submit(seat: Seat, action: unknown): void;
  /** Set by the screen; the source calls it after every change. */
  onChange: (() => void) | null;
  /** Optional: seats that left (greyed out in the strip). */
  gone?(): ReadonlySet<Seat>;
}

export interface ResultButton {
  label: string;
  primary?: boolean;
  onClick: () => void;
}

export interface MatchScreenOpts {
  root: HTMLElement;
  game: GameDef;
  players: PlayerInfo[];
  settings: unknown;
  /** Seats on this device: [mySeat] online, [] for a big-room spectator, all humans for pass & play. */
  localSeats: Seat[];
  mode: PlayMode;
  source: MatchSource;
  chat?: ChatPanel;
  /** Extra line under the title (e.g. "Spectating until the next match"). */
  banner?: string;
  onBack: () => void;
  resultButtons: () => ResultButton[];
  resultNote?: string;
  /** This device may end the match early (one phone, or the online host). */
  canEnd?: boolean;
  /** Online host only: move on without an idle seat. */
  onSkip?: (seat: Seat) => void;
}

export class MatchScreen {
  readonly el: HTMLElement;
  private ui: GameUI<unknown, unknown>;
  private stage: HTMLElement;
  private stageWrap: HTMLElement;
  private idleEl: HTMLElement;
  private curtain: HTMLElement;
  private statusEl: HTMLElement;
  private stripEl: HTMLElement;
  private chatBadge: HTMLElement | null = null;
  private viewer: Seat | null = null;
  /** Pass & play: the seat whose eyes are on the screen right now (curtain lifted for them). */
  private revealedFor: Seat | null = null;
  private results: ModalHandle | null = null;
  private resultsTimer: ReturnType<typeof setTimeout> | null = null;
  private wasOver = false;
  private lastToAct: string | null = null;
  private prevTurn = false;
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private lingerTimer: ReturnType<typeof setTimeout> | null = null;
  private lingerDone = false;
  private baseTitle = document.title;
  private titleAlert = false;
  private onVisibility = () => {
    if (!document.hidden) this.clearTitleAlert();
  };
  private stripSig = '';
  private destroyed = false;
  private tally: TallyTracker;
  private wake = new WakeLock();
  private keyHandler = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && this.opts.chat && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
      e.preventDefault();
      this.opts.chat.focus();
    }
  };

  constructor(private opts: MatchScreenOpts) {
    const { game } = opts;
    this.statusEl = h('div', { class: 'mbar-status', attrs: { 'aria-live': 'polite' } });
    this.stripEl = h('div', { class: 'strip', attrs: { role: 'list', 'aria-label': 'Players' } });
    const back = h('button', { class: 'icon-btn', text: '←', attrs: { type: 'button', 'aria-label': 'Leave match', title: 'Leave' }, on: { click: () => opts.onBack() } });
    const help = h('button', { class: 'icon-btn', text: '?', attrs: { type: 'button', 'aria-label': 'How to play', title: 'How to play' }, on: { click: () => this.showRules() } });
    const mute = h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Sound' } });
    const syncMute = () => (mute.textContent = sfx.muted ? '🔇' : '🔊');
    syncMute();
    mute.addEventListener('click', () => {
      sfx.setMuted(!sfx.muted);
      syncMute();
    });
    let chatBtn: HTMLElement | null = null;
    if (opts.chat) {
      const chat = opts.chat;
      this.chatBadge = h('span', { class: 'badge-count', attrs: { hidden: '' } });
      chatBtn = h('button', { class: 'icon-btn', text: '💬', attrs: { type: 'button', 'aria-label': 'Chat' }, on: { click: () => chat.setOpen(!chat.open) } }, this.chatBadge);
      chat.onUnread = (n) => {
        if (!this.chatBadge) return;
        this.chatBadge.hidden = n === 0;
        this.chatBadge.textContent = String(n);
      };
      chat.setMode('game');
    }
    this.stage = h('div', { class: 'stage' });
    this.curtain = h('div', { class: 'curtain', attrs: { hidden: '' } });
    this.stageWrap = h('div', { class: 'stage-wrap' }, this.stage, this.curtain);
    this.idleEl = h('div', { class: 'idle-bar', attrs: { hidden: '', role: 'status' } });
    this.el = h(
      'div',
      { class: `screen match game-${game.id}` },
      h('header', { class: 'mbar' }, back, h('div', { class: 'mbar-title' }, h('h2', { text: game.name }), this.statusEl), h('div', { class: 'mbar-btns' }, chatBtn, mute, help)),
      opts.banner ? h('div', { class: 'banner', text: opts.banner }) : null,
      this.stripEl,
      this.idleEl,
      this.stageWrap,
      opts.chat ? opts.chat.el : null,
    );
    opts.root.replaceChildren(this.el);
    setActiveGame(game.id);
    this.ui = game.createUI({
      mount: this.stage,
      players: opts.players,
      settings: game.settings.parse(opts.settings),
      localSeats: opts.localSeats,
      mode: opts.mode,
      act: (a, seat) => this.act(a, seat),
      requestEnd: opts.canEnd ? () => void this.confirmEnd() : undefined,
      sound: (n) => sfx.play(n),
    });
    this.tally = new TallyTracker(opts.players.map((p) => p.name));
    opts.source.onChange = () => this.refresh();
    window.addEventListener('keydown', this.keyHandler);
    document.addEventListener('visibilitychange', this.onVisibility);
    void this.wake.acquire();
    sfx.play('start');
    this.refresh();
  }

  private get passMode(): boolean {
    return this.opts.localSeats.length > 1;
  }

  private act(a: unknown, seat?: Seat): void {
    if (this.destroyed || this.wasOver) return;
    const s = seat ?? this.viewer;
    if (s === null || !this.opts.localSeats.includes(s)) return;
    this.opts.source.submit(s, a);
  }

  private async confirmEnd(): Promise<void> {
    const yes = await confirmDialog({ title: 'End the game now?', text: 'You will see the results so far.', ok: 'End game', cancel: 'Keep playing', danger: true });
    if (yes) this.act({ t: 'end' }, this.opts.localSeats[0]);
  }

  /** Re-render after a state change (or after the curtain is lifted). */
  refresh(): void {
    if (this.destroyed) return;
    const { game, localSeats, source } = this.opts;
    const sum = game.engine.summary(source.view(null).pub);
    const over = sum.outcome !== null;

    if (!over && this.wasOver) {
      // Rematch started.
      this.results?.close();
      this.results = null;
      if (this.resultsTimer) clearTimeout(this.resultsTimer);
      this.revealedFor = null;
      this.tally.reset();
    }
    this.tally.update(sum.drinks, sum.counts);
    if (this.lingering(sum, over)) return;

    // Whose eyes are on the device.
    let viewer: Seat | null;
    let curtainFor: Seat | null = null;
    if (!this.passMode) viewer = localSeats[0] ?? null;
    else if (over) viewer = null;
    else {
      const pt = sum.passTo ?? null;
      if (pt === null || !localSeats.includes(pt)) {
        viewer = null;
        this.revealedFor = null;
      } else if (game.hiddenInfo && this.revealedFor !== pt) {
        viewer = null;
        curtainFor = pt;
      } else viewer = pt;
    }
    this.viewer = viewer;

    if (curtainFor !== null) this.showCurtain(curtainFor);
    else {
      this.curtain.hidden = true;
      this.stage.hidden = false;
      const canAct = !over && viewer !== null && sum.toAct.includes(viewer);
      this.ui.update(source.view(viewer), viewer, canAct);
    }

    this.renderStrip(sum, viewer);
    this.statusEl.textContent = sum.status ?? (over ? 'Game over' : '');
    const toActKey = sum.toAct.join(',');
    const mine = viewer !== null && sum.toAct.includes(viewer);
    // The banner is for the one player everybody waits for; when the whole table acts, a soft sound is enough.
    const myTurn = !over && !this.passMode && mine && sum.toAct.length === 1 && !sum.quiet;
    if (myTurn && !this.prevTurn) this.announceTurn(viewer!);
    else if (!over && this.lastToAct !== null && toActKey !== this.lastToAct && mine && !this.passMode && !this.prevTurn) sfx.play('turn');
    if (!myTurn) this.clearTurn();
    this.prevTurn = myTurn;
    this.statusEl.classList.toggle('my-turn', myTurn);
    this.lastToAct = toActKey;
    this.watchIdle(sum, over);

    if (over && !this.wasOver) this.finish(sum);
    this.wasOver = over;
  }

  /**
   * One phone with private views: keep the player who just acted on their own view for a moment (input off) before the
   * curtain for the next person comes up. Returns true while it is holding.
   */
  private lingering(sum: ViewSummary, over: boolean): boolean {
    const cur = this.viewer;
    const next = sum.passTo ?? null;
    const handover = this.passMode && !over && !!this.opts.game.hiddenInfo && cur !== null && next !== null && next !== cur && this.revealedFor === cur;
    if (!handover) {
      if (this.lingerTimer) clearTimeout(this.lingerTimer);
      this.lingerTimer = null;
      return false;
    }
    if (this.lingerDone || !sum.lingerMs) return false;
    this.lingerTimer ??= setTimeout(() => {
      this.lingerTimer = null;
      this.lingerDone = true;
      this.refresh();
      this.lingerDone = false;
    }, sum.lingerMs);
    this.ui.update(this.opts.source.view(cur), cur, false);
    this.renderStrip(sum, cur);
    return true;
  }

  /** "Your turn!" banner, sound, vibration, and a tab-title alert when the page is in the background. */
  private announceTurn(seat: Seat): void {
    this.clearTurn();
    const banner = h('div', { class: 'turn-banner', text: 'Your turn!', attrs: { 'aria-hidden': 'true' } });
    banner.style.setProperty('--ink', seatColor(seat));
    this.stageWrap.append(banner);
    this.bannerTimer = setTimeout(() => banner.remove(), TURN_BANNER_MS);
    sfx.play('turn');
    try {
      navigator.vibrate?.([70, 50, 70]);
    } catch {
      /* not supported */
    }
    if (document.hidden) {
      this.titleAlert = true;
      document.title = '● Your turn · ' + this.baseTitle;
    }
  }

  /** The turn is over: never leave the banner covering the next player's turn. */
  private clearTurn(): void {
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = null;
    this.stageWrap.querySelector('.turn-banner')?.remove();
    this.clearTitleAlert();
  }

  private clearTitleAlert(): void {
    if (!this.titleAlert) return;
    this.titleAlert = false;
    document.title = this.baseTitle;
  }

  /** Online host: if the game only waits for other people and nothing happens for a while, offer to skip them. */
  private watchIdle(sum: ViewSummary, over: boolean): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    this.idleEl.hidden = true;
    const { onSkip, game, localSeats, players } = this.opts;
    if (over || !onSkip || !game.engine.skip || sum.toAct.length === 0 || sum.toAct.some((s) => localSeats.includes(s))) return;
    const waiting = sum.toAct.slice(0, 3);
    this.idleTimer = setTimeout(() => {
      this.idleEl.replaceChildren(
        h('span', { text: 'Still waiting…' }),
        ...waiting.map((s) => h('button', { class: 'btn tiny', text: `Skip ${players[s]?.name ?? 'player'}`, attrs: { type: 'button' }, on: { click: () => onSkip(s) } })),
      );
      this.idleEl.hidden = false;
    }, IDLE_MS);
  }

  private showCurtain(seat: Seat): void {
    const p = this.opts.players[seat]!;
    this.stage.hidden = true;
    this.curtain.hidden = false;
    const btn = h('button', {
      class: 'btn big primary',
      text: `I'm ${p.name}: show me`,
      attrs: { type: 'button' },
      on: {
        click: () => {
          this.revealedFor = seat;
          sfx.play('click');
          this.refresh();
        },
      },
    });
    const name = h('b', { text: p.name });
    name.style.color = seatColor(seat);
    this.curtain.replaceChildren(
      h('div', { class: 'curtain-card' }, avatar(p.name, seat, 'xl'), h('p', { class: 'curtain-big' }, 'Pass the phone to ', name), h('p', { class: 'dim', text: 'Everyone else: no peeking!' }), btn),
    );
    setTimeout(() => btn.focus(), 30);
  }

  private renderStrip(sum: ViewSummary, viewer: Seat | null): void {
    const { players, localSeats } = this.opts;
    const gone = new Set<Seat>(this.opts.source.gone?.());
    // Guests only have the view: every game lists who left in its public `gone` array.
    const pubGone = (this.opts.source.view(null).pub as { gone?: unknown }).gone;
    if (Array.isArray(pubGone)) pubGone.forEach((g, i) => g === true && gone.add(i));
    const sig = JSON.stringify([sum.toAct, sum.scores, sum.teams, sum.outcome?.winners, viewer, [...gone], players.map((p) => p.kind)]);
    if (sig === this.stripSig) return;
    this.stripSig = sig;
    this.stripEl.classList.toggle('many', players.length > 8);
    this.stripEl.replaceChildren(
      ...players.map((p) => {
        const active = sum.toAct.includes(p.seat) && !sum.outcome;
        const won = sum.outcome?.winners.includes(p.seat);
        const me = localSeats.length === 1 && localSeats[0] === p.seat;
        const team = sum.teams?.[p.seat];
        const chip = h(
          'div',
          { class: `chip${active ? ' active' : ''}${won ? ' won' : ''}${me || p.seat === viewer ? ' me' : ''}${gone.has(p.seat) ? ' gone' : ''}`, attrs: { role: 'listitem' } },
          avatar(p.name, p.seat, 'sm'),
          h('span', { class: 'chip-name', text: (me ? 'You' : p.name) + (p.kind === 'bot' ? ' 🤖' : '') }),
          sum.scores && sum.scores[p.seat] !== undefined ? h('span', { class: 'chip-score', text: String(sum.scores[p.seat]) }) : null,
        );
        chip.style.setProperty('--ink', team !== undefined ? teamColor(team) : seatColor(p.seat));
        return chip;
      }),
    );
    // The strip is one scrolling line: keep whoever is up in sight.
    if (sum.toAct.length === 1 && this.stripEl.scrollWidth > this.stripEl.clientWidth) {
      const chip = this.stripEl.children[sum.toAct[0]!] as HTMLElement | undefined;
      if (chip) this.stripEl.scrollLeft = chip.offsetLeft - (this.stripEl.clientWidth - chip.offsetWidth) / 2;
    }
  }

  private finish(sum: ViewSummary): void {
    const outcome = sum.outcome!;
    const { localSeats } = this.opts;
    const iWon = outcome.winners.some((s) => localSeats.includes(s));
    // Games without a winner still end on a high note for everybody.
    const shared = this.passMode || (outcome.winners.length === 0 && !!outcome.title);
    sfx.play(iWon || shared ? 'win' : outcome.winners.length === 0 ? 'turn' : 'lose');
    if (iWon || shared) burstConfetti(this.el);
    this.resultsTimer = setTimeout(() => this.showResults(outcome, sum.scores, sum.drinks), 1400);
  }

  private showResults(outcome: Outcome, scores?: (number | string)[], drinks?: number[]): void {
    if (this.destroyed) return;
    const { players, localSeats } = this.opts;
    let title: string;
    if (outcome.title) title = withNames(outcome.title, players);
    else if (outcome.winners.length === 0) title = 'Nobody wins this time';
    else if (outcome.winners.length > 3) title = localSeats.length === 1 && outcome.winners.includes(localSeats[0]!) ? 'Your side wins!' : `${outcome.winners.length} winners!`;
    else if (outcome.winners.length > 1) title = `${outcome.winners.map((s) => players[s]?.name ?? '?').join(' & ')} win!`;
    else {
      const w = players[outcome.winners[0]!]!;
      title = localSeats.length === 1 && localSeats[0] === w.seat ? 'You win!' : `${w.name} wins!`;
    }
    const board = this.customResults(outcome, drinks) ?? (scores || drinks ? scoreboard(players, scores, drinks, outcome.winners, localSeats) : null);
    const buttons = this.opts.resultButtons();
    this.results = openModal({
      title,
      variant: 'small results',
      dismissible: true,
      body: [outcome.text ? h('p', { class: 'result-text', text: withNames(outcome.text, players) }) : null, board, this.opts.resultNote ? h('p', { class: 'dim', text: this.opts.resultNote }) : null],
      footer: buttons.map((b) =>
        h('button', {
          class: `btn ${b.primary ? 'primary' : ''}`,
          text: b.label,
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.results?.close();
              this.results = null;
              b.onClick();
            },
          },
        }),
      ),
      onClose: () => (this.results = null),
    });
  }

  private customResults(outcome: Outcome, drinks?: number[]): HTMLElement | null {
    const { game, players, localSeats, mode, source } = this.opts;
    if (!game.renderResults) return null;
    try {
      return game.renderResults({ pub: source.view(null).pub, outcome, players, localSeats, mode, drinks, settings: this.opts.settings });
    } catch (e) {
      console.error(e);
      return null;
    }
  }

  showRules(): void {
    const g = this.opts.game;
    openModal({ title: `How to play ${g.name}`, body: [h('ul', { class: 'rules' }, ...g.rules.map((r) => h('li', { text: r })))], transient: true });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.resultsTimer) clearTimeout(this.resultsTimer);
    if (this.lingerTimer) clearTimeout(this.lingerTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.clearTurn();
    this.results?.close();
    this.wake.release();
    this.opts.source.onChange = null;
    window.removeEventListener('keydown', this.keyHandler);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.opts.chat) this.opts.chat.onUnread = null;
    try {
      this.ui.destroy();
    } catch (e) {
      console.error(e);
    }
    this.el.remove();
  }
}

/** Ranked list of players by score (or drinks this game when the score is just the drink count). */
function scoreboard(players: PlayerInfo[], rawScores: (number | string)[] | undefined, drinks: number[] | undefined, winners: Seat[], local: Seat[]): HTMLElement {
  const same = !!rawScores && !!drinks && rawScores.every((v, i) => v === drinks[i]);
  const scores = same ? undefined : rawScores;
  const order = players.map((p) => p.seat);
  if (scores && scores.every((s) => typeof s === 'number')) order.sort((a, b) => (scores[b] as number) - (scores[a] as number) || a - b);
  else if (!scores && drinks) order.sort((a, b) => (drinks[b] ?? 0) - (drinks[a] ?? 0) || a - b);
  const top = order.slice(0, 30);
  return h(
    'div',
    { class: 'sb-wrap' },
    drinks ? h('div', { class: 'sb-caption dim', text: scores ? 'Score · Drinks this game' : 'Drinks this game' }) : null,
    h(
      'ol',
      { class: 'scoreboard' },
      ...top.map((seat, i) => {
        const p = players[seat]!;
        const sc = scores?.[seat];
        const dr = drinks?.[seat];
        const row = h(
          'li',
          { class: `sb-row${winners.includes(seat) ? ' won' : ''}${local.length === 1 && local[0] === seat ? ' me' : ''}` },
          h('span', { class: 'sb-rank', text: String(i + 1) }),
          avatar(p.name, seat, 'sm'),
          h('span', { class: 'sb-name', text: p.name }),
          sc !== undefined ? h('span', { class: 'sb-score', text: String(sc) }) : null,
          dr !== undefined ? h('span', { class: 'sb-drinks', text: `${dr} 🍺`, attrs: { title: 'Drinks this game' } }) : null,
        );
        row.style.setProperty('--d', `${Math.min(i, 12) * 60}ms`);
        return row;
      }),
      players.length > top.length ? h('li', { class: 'sb-more dim', text: `+ ${players.length - top.length} more` }) : null,
    ),
  );
}

/** Adapts a MatchRunner to a MatchSource. */
export function runnerSource(r: import('./runner').MatchRunner): MatchSource {
  const src: MatchSource = {
    view: (seat) => r.view(seat),
    submit: (seat, a) => {
      if (!r.submit(seat, a)) sfx.play('error');
    },
    onChange: null,
    gone: () => r.gone,
  };
  const prev = r.onChange;
  r.onChange = () => {
    prev?.();
    src.onChange?.();
  };
  return src;
}
