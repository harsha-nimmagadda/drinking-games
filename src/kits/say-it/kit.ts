/**
 * SAY IT OR SIP IT: the small kit shared by Drink or Dare, Never Have I Ever and Most Likely To. Only behaviour and
 * bare structure live here (classes `si-*` in kit.css); every game brings its own art, fonts, colours and sounds.
 * No game may import from another game's folder: anything two of them need goes here.
 */
import './kit.css';
import { drinkText, LEVELS, type Drink, type Level } from '../../drink';
import type { Seat } from '../../games/types';
import { avatar, seatColor } from '../../party/kit';
import { h } from '../../ui/dom';

/** True when the player asked their device for less motion: skip ghosts, holds and flourishes. */
export const calm = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export interface FitOpts {
  /** Font sizes in px. */
  min: number;
  max: number;
}

/**
 * Keeps the text of `el` as large as fits inside `box` (its content height and width). `el` must be a child of `box`,
 * and `box` must get its size from the layout, not from the text. Refits when the box changes size and when fonts load.
 */
export class FitText {
  private ro: ResizeObserver;
  private size = '';

  constructor(
    private box: HTMLElement,
    private el: HTMLElement,
    private opts: FitOpts,
  ) {
    this.ro = new ResizeObserver(() => {
      const now = `${box.clientWidth}x${box.clientHeight}`;
      if (now !== this.size) this.fit();
    });
    this.ro.observe(box);
    void document.fonts?.ready.then(() => this.fit());
  }

  /** Call after changing the text. */
  fit(): void {
    const { box, el } = this;
    if (!box.isConnected || box.clientHeight === 0) return;
    this.size = `${box.clientWidth}x${box.clientHeight}`;
    let lo = this.opts.min;
    let hi = this.opts.max;
    const fits = (px: number) => {
      el.style.fontSize = `${px}px`;
      return el.offsetHeight <= box.clientHeight && el.scrollWidth <= box.clientWidth;
    };
    if (!fits(hi)) {
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      fits(lo);
    }
    // Even the smallest size does not fit: let the box scroll instead of cutting text off.
    box.classList.toggle('si-scrolls', el.offsetHeight > box.clientHeight);
  }

  destroy(): void {
    this.ro.disconnect();
  }
}

/** "− Chill +": the level tonight's cards come from, with calm down / turn it up. Create once, then set(). */
export class LevelControl {
  readonly el: HTMLElement;
  private name = h('span', { class: 'si-level-name', attrs: { 'aria-live': 'polite' } });
  private down: HTMLButtonElement;
  private up: HTMLButtonElement;

  constructor(onNudge: (delta: 1 | -1) => void) {
    const btn = (text: string, label: string, delta: 1 | -1) =>
      h('button', { class: 'si-level-btn', text, attrs: { type: 'button', 'aria-label': label, title: label }, on: { click: () => onNudge(delta) } });
    this.down = btn('−', 'Calm down: milder cards', -1);
    this.up = btn('+', 'Turn it up: wilder cards', 1);
    this.el = h('div', { class: 'si-level', attrs: { role: 'group', 'aria-label': 'Card level' } }, this.down, this.name, this.up);
  }

  set(level: Level, maxLevel: Level, enabled: boolean): void {
    const text = LEVELS[level].label;
    if (this.name.textContent !== text) this.name.textContent = text;
    this.el.dataset.level = String(level);
    this.down.disabled = !enabled || level <= 1;
    this.up.disabled = !enabled || level >= maxLevel;
  }
}

export interface DrinkSheetRow {
  seat: Seat;
  name: string;
  drink: Drink;
}

export interface DrinkSheetState {
  /** A new key clears the ticks. */
  key: string;
  rows: readonly DrinkSheetRow[];
  /** 'pick': tap whoever drank. 'all': everyone listed drinks. Both let a player swap to water. */
  mode: 'pick' | 'all';
  disabled?: boolean;
}

/** Who drinks: one tile per player, with a water swap on every tile that is drinking. Create once, then set(). */
export class DrinkSheet {
  readonly el = h('div', { class: 'si-sheet', attrs: { role: 'group', 'aria-label': 'Who drinks' } });
  private on = new Set<Seat>();
  private wet = new Set<Seat>();
  private state: DrinkSheetState | null = null;

  constructor(private onChange: () => void = () => {}) {}

  set(state: DrinkSheetState): void {
    if (state.key !== this.state?.key) {
      this.on.clear();
      this.wet.clear();
    }
    this.state = state;
    this.render();
  }

  private drinking(seat: Seat): boolean {
    return this.state?.mode === 'all' || this.on.has(seat);
  }

  /** Seats that drink, water swaps included (sorted). */
  get drank(): Seat[] {
    return (this.state?.rows ?? []).map((r) => r.seat).filter((s) => this.drinking(s)).sort((a, b) => a - b);
  }

  /** The ones of `drank` having water instead (sorted). */
  get water(): Seat[] {
    return this.drank.filter((s) => this.wet.has(s));
  }

  /** Tick everybody, or nobody if everybody is ticked. */
  toggleAll(): void {
    const seats = (this.state?.rows ?? []).map((r) => r.seat);
    const all = seats.every((s) => this.on.has(s));
    this.on = new Set(all ? [] : seats);
    if (all) this.wet.clear();
    this.render();
    this.onChange();
  }

  private flip(set: Set<Seat>, seat: Seat): void {
    if (!set.delete(seat)) set.add(seat);
    if (!this.on.has(seat) && this.state?.mode === 'pick') this.wet.delete(seat);
    const focus = document.activeElement?.getAttribute('data-k');
    this.render();
    if (focus) this.el.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus();
    this.onChange();
  }

  private render(): void {
    const st = this.state;
    if (!st) return;
    this.el.replaceChildren(
      ...st.rows.map(({ seat, name, drink }) => {
        const on = this.drinking(seat);
        const wet = on && this.wet.has(seat);
        const say = !on ? (st.disabled ? '' : 'Tap if drinking') : wet ? 'Water' : drinkText(drink);
        const main = h(
          'button',
          { class: 'si-tile-main', attrs: { type: 'button', 'data-k': `m${seat}`, 'aria-pressed': String(on) }, on: { click: () => this.flip(this.on, seat) } },
          avatar(name, seat, 'sm'),
          h('span', { class: 'si-tile-text' }, h('span', { class: 'si-tile-name', text: name }), h('span', { class: 'si-tile-say', text: say })),
        );
        main.disabled = !!st.disabled || st.mode === 'all';
        const label = wet ? `${name}: back to ${drinkText(drink)}` : `${name}: water instead`;
        const water = h('button', {
          class: `si-tile-water${wet ? ' on' : ''}`,
          text: '💧',
          attrs: { type: 'button', 'data-k': `w${seat}`, 'aria-pressed': String(wet), 'aria-label': label, title: label },
          on: { click: () => this.flip(this.wet, seat) },
        });
        water.disabled = !!st.disabled;
        const tile = h('div', { class: `si-tile${on ? ' on' : ''}${wet ? ' wet' : ''}` }, main, on && drink.k !== 'water' && !st.disabled ? water : null);
        tile.style.setProperty('--ink', seatColor(seat));
        return tile;
      }),
    );
  }
}
