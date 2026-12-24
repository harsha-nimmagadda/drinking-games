/** Screen flow: home (game shelf), game page, local setup, local matches, and entry points to online rooms. */
import { loadNight, parseRules, saveNight } from '../drink/night';
import { renderNightScreen } from '../drink/nightScreen';
import { leaderboard } from '../drink/tally';
import { levelBadge } from '../drink/ui';
import { GAMES, getMeta, loadGame } from '../games/registry';
import type { GameDef, GameMeta, PlayerInfo } from '../games/types';
import { cleanText } from '../games/util';
import { hostGame, joinGame, NetError, normalizeCode } from '../net';
import { seatColor } from '../party/colors';
import { closeAllModals, confirmDialog, openModal, type ModalHandle } from '../ui/dialog';
import { h } from '../ui/dom';
import { Installer } from '../ui/install';
import { clearToasts } from '../ui/toast';
import { MatchScreen, runnerSource } from './matchScreen';
import { OnlineRoom } from './online';
import { displayName, loadPrefs, savePrefs, type LocalSeatPref, type Prefs } from './prefs';
import { MatchRunner } from './runner';
import { sfx } from './sfx';
import { setActiveGame } from './theme';

/** Anything that owns network resources and must be torn down when leaving (online room). */
export interface Disposable {
  dispose(): void;
}

export class App {
  prefs: Prefs = loadPrefs();
  private match: MatchScreen | null = null;
  private runner: MatchRunner | null = null;
  private room: Disposable | null = null;
  private installer = new Installer();
  /** Bumped on every screen change, so a game that finishes loading late does not steal the screen. */
  private nav = 0;

  constructor(readonly root: HTMLElement) {}

  save(): void {
    savePrefs(this.prefs);
  }

  settingsFor(game: GameDef): Record<string, unknown> {
    const night = parseRules(loadNight());
    const raw = this.prefs.settings[game.id] ?? game.settings.defaults;
    const withNight = typeof raw === 'object' && raw !== null ? { ...(raw as Record<string, unknown>), night } : { night };
    const parsed = game.settings.parse(withNight);
    return typeof parsed === 'object' && parsed !== null ? { ...(parsed as Record<string, unknown>), night } : { night };
  }

  private stopAll(): void {
    this.nav++;
    closeAllModals();
    clearToasts();
    this.match?.destroy();
    this.match = null;
    this.runner?.stop();
    this.runner = null;
    this.room?.dispose();
    this.room = null;
  }

  /** Tear down whatever is running and show the home screen. */
  home(): void {
    this.stopAll();
    setActiveGame(null);
    this.renderHome();
  }

  /** Open the "Tonight" setup & tally screen. */
  openTonight(focus: 'setup' | 'tally' = 'setup'): void {
    this.stopAll();
    setActiveGame(null);
    renderNightScreen(this.root, { focus, onDone: () => this.home() });
  }

  /** Replace whatever is running by an online room. */
  setRoom(room: Disposable): void {
    this.stopAll();
    this.room = room;
  }

  nameField(): HTMLElement {
    const name = h('input', {
      class: 'name-input',
      attrs: { type: 'text', maxlength: '20', placeholder: 'Your name', autocomplete: 'nickname', 'aria-label': 'Your name', enterkeyhint: 'done' },
    });
    name.value = this.prefs.name;
    name.addEventListener('input', () => {
      this.prefs.name = name.value.slice(0, 20);
      this.save();
    });
    return h('label', { class: 'field name-field' }, h('span', { class: 'field-label', text: 'Your name' }), name);
  }

  private renderHome(): void {
    const install = h('button', { class: 'btn small', text: '⤓ Install app', attrs: { type: 'button', hidden: '' }, on: { click: () => void this.installer.prompt() } });
    const syncInstall = () => (install.hidden = !this.installer.canInstall);
    this.installer.onChange = syncInstall;
    syncInstall();
    const mute = h('button', { class: 'btn small', attrs: { type: 'button' } });
    const syncMute = () => (mute.textContent = sfx.muted ? '🔇 Sound off' : '🔊 Sound on');
    syncMute();
    mute.addEventListener('click', () => {
      sfx.setMuted(!sfx.muted);
      syncMute();
    });
    const vol = h('input', { class: 'vol', attrs: { type: 'range', min: '0', max: '100', step: '5', 'aria-label': 'Volume' } });
    vol.value = String(Math.round(sfx.volume * 100));
    vol.addEventListener('input', () => sfx.setVolume(Number(vol.value) / 100));
    vol.addEventListener('change', () => sfx.play('claim'));
    const cards = GAMES.map((g, i) => {
      const card = h(
        'button',
        { class: 'card', attrs: { type: 'button' }, on: { click: () => void this.openGame(g) } },
        iconEl(g),
        h('span', { class: 'card-name', text: g.name }),
        h('span', { class: 'card-blurb', text: g.blurb }),
        h(
          'span',
          { class: 'card-badges' },
          h('span', { class: 'badge players', text: `👥 ${playersText(g)}` }),
          g.passAndPlay ? h('span', { class: 'badge one', text: 'One phone' }) : null,
        ),
      );
      card.style.setProperty('--tilt', `${((i * 37) % 5) - 2}deg`);
      card.style.setProperty('--ink', seatColor(i));
      return card;
    });
    const night = loadNight();
    const top = leaderboard()[0];
    const crewText = night.crew.length === 0 ? 'No crew set' : `${night.crew.length} in crew`;
    const topText = top && top.units > 0 ? `🏆 ${top.name} (${top.units} 🍺)` : null;

    const screen = h(
      'div',
      { class: 'screen home' },
      h(
        'header',
        { class: 'home-head' },
        h('h1', { class: 'logo' }, h('span', { class: 'logo-a', text: 'Bottoms' }), ' ', h('span', { class: 'logo-b', text: 'Up' })),
        h('p', { class: 'tagline', text: 'Drinking games for the whole crew' }),
      ),
      h(
        'div',
        { class: 'home-row' },
        this.nameField(),
        h('button', { class: 'btn primary', text: 'Join with a code', attrs: { type: 'button' }, on: { click: () => this.joinDialog() } }),
      ),
      h(
        'div',
        { class: 'home-actions' },
        h('button', { class: 'btn', text: '🍻 Tonight', attrs: { type: 'button' }, on: { click: () => this.openTonight('setup') } }),
        h('button', { class: 'btn', text: '🏆 Tally', attrs: { type: 'button' }, on: { click: () => this.openTonight('tally') } }),
      ),
      h(
        'p',
        { class: 'home-night-summary' },
        levelBadge(night.level),
        h('span', { text: crewText }),
        topText ? h('span', { text: `· ${topText}` }) : null,
      ),
      GAMES.length ? h('div', { class: 'shelf' }, ...cards) : h('p', { class: 'hint', text: 'No games installed yet.' }),
      h('div', { class: 'home-row' }, mute, vol, install),
    );
    this.root.replaceChildren(screen);
  }

  // ---- game page ----------------------------------------------------------------------------

  /** Load the game's chunk, then show its page. */
  private async openGame(meta: GameMeta): Promise<void> {
    const nav = this.nav;
    let game: GameDef;
    try {
      game = await loadGame(meta.id);
    } catch {
      if (nav === this.nav) await this.alert(`Could not load ${meta.name}`, 'Check your connection, refresh the page and try again.');
      return;
    }
    if (nav === this.nav) this.gamePage(game);
  }

  gamePage(game: GameDef): void {
    this.stopAll();
    setActiveGame(game.id);
    const settingsBox = h('div', { class: 'game-settings' });
    const renderSettings = () =>
      settingsBox.replaceChildren(
        game.settings.form(
          () => this.settingsFor(game),
          (s) => {
            this.prefs.settings[game.id] = s;
            this.save();
            renderSettings();
          },
          false,
        ),
      );
    renderSettings();
    const big = (text: string, sub: string, onClick: () => void, cls = '') =>
      h('button', { class: `btn big ${cls}`, attrs: { type: 'button' }, on: { click: onClick } }, h('span', { class: 'big-main', text }), h('span', { class: 'big-sub', text: sub }));
    const modes: HTMLElement[] = [big("Everyone's phone", 'Room code or invite link, with chat + voice', () => void this.hostOnline(game), 'primary')];
    if (game.passAndPlay) modes.push(big('One phone on the table', 'Pass it round or put it in the middle', () => this.localSetup(game)));
    const screen = h(
      'div',
      { class: 'screen gamepage' },
      h('header', { class: 'mbar' }, h('button', { class: 'icon-btn', text: '←', attrs: { type: 'button', 'aria-label': 'Back' }, on: { click: () => this.home() } }), h('div', { class: 'mbar-title' }, h('h2', { text: game.name }))),
      h(
        'div',
        { class: 'gamepage-body' },
        h('div', { class: 'gamepage-top' }, game.renderHero ? game.renderHero() : iconEl(game), h('div', null, h('h3', { class: 'sub', text: 'How to play' }), h('ul', { class: 'rules' }, ...game.rules.map((r) => h('li', { text: r }))))),
        h('div', { class: 'menu' }, ...modes),
        h('section', { class: 'panel' }, h('h3', { class: 'sub', text: 'Settings' }), settingsBox),
      ),
    );
    this.root.replaceChildren(screen);
  }

  private localSetup(game: GameDef): void {
    const night = loadNight();
    const me = this.prefs.name.trim().slice(0, 16);
    const raw = this.prefs.seats[`${game.id}:pass`];
    const saved = Array.isArray(raw)
      ? raw.map((s): LocalSeatPref => ({
          name: typeof s?.name === 'string' ? s.name.slice(0, 16) : '',
          kind: 'human',
        }))
      : null;
    const minSeats = Math.max(2, game.minPlayers);
    let seats: LocalSeatPref[];
    if (night.crew.length > 0) {
      const fromCrew = night.crew.slice(0, game.maxPlayers).map((name): LocalSeatPref => ({ name, kind: 'human' }));
      while (fromCrew.length < minSeats) fromCrew.push({ name: '', kind: 'human' });
      seats = fromCrew;
    } else if (saved && saved.length >= minSeats && saved.length <= game.maxPlayers) {
      seats = saved.map((s) => ({ ...s }));
      if (!seats[0]!.name.trim() && me) seats[0]!.name = me;
    } else {
      seats = Array.from({ length: minSeats }, (_, i) => ({ name: i === 0 ? me : '', kind: 'human' as const }));
    }
    const list = h('div', { class: 'seat-list' });
    const err = h('p', { class: 'error', attrs: { hidden: '', role: 'alert' } });
    const render = () => {
      list.replaceChildren(
        ...seats.map((s, i) => {
          const name = h('input', { class: 'seat-name', attrs: { type: 'text', maxlength: '16', placeholder: `Player ${i + 1}`, 'aria-label': `Player ${i + 1} name` } });
          name.value = s.name;
          name.addEventListener('input', () => (s.name = name.value));
          const del = h('button', { class: 'btn tiny', text: '✕', attrs: { type: 'button', 'aria-label': 'Remove player' }, on: { click: () => ((seats = seats.filter((x) => x !== s)), render()) } });
          del.disabled = seats.length <= minSeats;
          const dot = h('i', { class: 'ink-dot' });
          dot.style.background = seatColor(i);
          return h('div', { class: 'seat no-kind' }, dot, name, del);
        }),
      );
      add.disabled = seats.length >= game.maxPlayers;
    };
    const add = h('button', {
      class: 'btn small',
      text: '+ Add player',
      attrs: { type: 'button' },
      on: { click: () => (seats.push({ name: '', kind: 'human' }), render()) },
    });
    render();
    const m: ModalHandle = openModal({
      title: 'One phone on the table',
      variant: 'small',
      body: [h('p', { class: 'dim', text: game.settings.summary(this.settingsFor(game)) }), list, add, err],
      footer: [
        h('button', {
          class: 'btn primary',
          text: 'Start',
          attrs: { type: 'button' },
          on: {
            click: () => {
              this.prefs.seats[`${game.id}:pass`] = seats.map((s) => ({ ...s }));
              const crewSeen = new Set<string>();
              const nextCrew: string[] = [];
              for (const s of seats) {
                const c = cleanText(s.name, 16);
                if (c && !crewSeen.has(c)) {
                  crewSeen.add(c);
                  nextCrew.push(c);
                }
              }
              if (nextCrew.length > 0) saveNight({ ...night, crew: nextCrew.slice(0, 16) });
              if (seats[0]!.name.trim()) this.prefs.name = seats[0]!.name.trim().slice(0, 20);
              this.save();
              m.close();
              this.startLocal(game, seats);
            },
          },
        }),
      ],
    });
  }

  startLocal(game: GameDef, seats: LocalSeatPref[]): void {
    this.stopAll();
    const used = new Set<string>();
    const players: PlayerInfo[] = seats.map((s, i) => {
      let name = s.name.trim().slice(0, 20) || `Player ${i + 1}`;
      while (used.has(name)) name = `${name.slice(0, 18)} ${i + 1}`;
      used.add(name);
      return { seat: i, name, kind: 'human' };
    });
    const settings = this.settingsFor(game);
    const runner = new MatchRunner(game, players, settings, { mode: 'pass' });
    this.runner = runner;
    const localSeats = players.map((p) => p.seat);
    this.match = new MatchScreen({
      root: this.root,
      game,
      players,
      settings,
      localSeats,
      mode: 'pass',
      source: runnerSource(runner),
      canEnd: true,
      onBack: () => {
        if (runner.over) return this.gamePage(game);
        void confirmDialog({ title: 'Quit this match?', ok: 'Quit', cancel: 'Keep playing', danger: true }).then((yes) => {
          if (yes) this.gamePage(game);
        });
      },
      resultButtons: () => [
        { label: 'Menu', onClick: () => this.gamePage(game) },
        { label: 'Play again', primary: true, onClick: () => runner.restart() },
      ],
    });
  }

  // ---- online -------------------------------------------------------------------------------

  joinDialog(prefill = ''): void {
    const name = h('input', { class: 'name-input', attrs: { type: 'text', maxlength: '20', placeholder: 'Your name', autocomplete: 'nickname' } });
    name.value = this.prefs.name;
    const code = h('input', { class: 'code-input', attrs: { type: 'text', maxlength: '9', placeholder: 'ABC123', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Room code' } });
    code.value = prefill;
    const err = h('p', { class: 'error', attrs: { hidden: '', role: 'alert' } });
    const go = () => {
      const c = normalizeCode(code.value);
      if (!c) {
        err.textContent = 'Room codes are 6 letters/numbers.';
        err.hidden = false;
        code.focus();
        return;
      }
      this.prefs.name = name.value.trim().slice(0, 20);
      this.save();
      m.close();
      void this.joinOnline(c);
    };
    const form = h(
      'form',
      { class: 'join-form', on: { submit: (e) => (e.preventDefault(), go()) } },
      h('label', { class: 'field' }, h('span', { class: 'field-label', text: 'Name' }), name),
      h('label', { class: 'field' }, h('span', { class: 'field-label', text: 'Room code' }), code),
      err,
      h('button', { attrs: { type: 'submit', hidden: '' } }),
    );
    const m = openModal({
      title: 'Join a room',
      variant: 'small',
      body: [form],
      footer: [h('button', { class: 'btn primary', text: 'Join', attrs: { type: 'button' }, on: { click: go } })],
      initialFocus: () => (name.value ? code : name),
    });
    code.addEventListener('input', () => {
      const pos = code.selectionStart;
      code.value = code.value.toUpperCase();
      code.setSelectionRange(pos, pos);
    });
  }

  private busy(title: string): ModalHandle {
    return openModal({ title, variant: 'small', dismissible: false, body: [h('div', { class: 'spinner', attrs: { 'aria-hidden': 'true' } })] });
  }

  async alert(title: string, text: string): Promise<void> {
    await confirmDialog({ title, text, ok: 'OK' });
  }

  async hostOnline(game: GameDef): Promise<void> {
    const wait = this.busy('Opening a room…');
    try {
      const session = await hostGame(displayName(this.prefs), game.id, this.settingsFor(game));
      wait.close();
      this.enterRoom(new OnlineRoom(this, session, null));
    } catch (e) {
      wait.close();
      await this.alert('Could not host', e instanceof Error ? e.message : String(e));
    }
  }

  async joinOnline(code: string): Promise<void> {
    const wait = this.busy(`Joining ${code}…`);
    try {
      const session = await joinGame(code, displayName(this.prefs));
      wait.close();
      if (!getMeta(session.lobby.game)) {
        session.leave();
        await this.alert('Could not join', 'The host is playing a game this version does not have. Refresh the page to update, then try again.');
        return;
      }
      this.enterRoom(new OnlineRoom(this, null, session));
    } catch (e) {
      wait.close();
      const msg = e instanceof NetError || e instanceof Error ? e.message : String(e);
      await this.alert('Could not join', msg);
    }
  }

  private enterRoom(room: OnlineRoom): void {
    this.setRoom(room);
    room.showLobby();
  }
}

export function playersText(g: GameMeta): string {
  return g.minPlayers === g.maxPlayers ? `${g.minPlayers}` : `${g.minPlayers}–${g.maxPlayers}`;
}

export function iconEl(g: GameMeta): HTMLElement {
  const wrap = h('span', { class: 'card-icon', attrs: { 'aria-hidden': 'true' } });
  wrap.innerHTML = `<svg viewBox="0 0 100 100" fill="none" stroke-linecap="round" stroke-linejoin="round">${g.icon}</svg>`;
  return wrap;
}
