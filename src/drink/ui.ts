import type { PlayerInfo, Seat } from '../games/types';
import { avatar } from '../party/avatar';
import { seatColor } from '../party/colors';
import { h, svgEl } from '../ui/dom';
import { flipIn } from './cards';
import { drinkEmoji, drinkText, scaleDrink, type Drink } from './drinks';
import { LEVELS, type Level, type NightRules } from './night';

/** Pill badge showing the level with its emoji and colour. */
export function levelBadge(level: Level): HTMLElement {
  const meta = LEVELS[level];
  const el = h('span', { class: `dk-level lvl-${level}`, text: `${meta.emoji} ${meta.label}` });
  el.style.setProperty('--lvl', meta.color);
  return el;
}

/** Pill chip showing a drink amount (scaled if `rules` is provided). */
export function drinkChip(drink: Drink, rules?: NightRules): HTMLElement {
  const d = rules ? scaleDrink(drink, rules) : drink;
  const el = h('span', { class: `dk-drink kind-${d.k}`, text: `${drinkEmoji(d)} ${drinkText(d)}` });
  return el;
}

export interface DrinkCardOpts {
  id?: string;
  level: Level;
  label: string;
  text: string;
  sub?: string;
  drink?: Drink;
  rules?: NightRules;
}

/**
 * Big table-readable card with level-coloured edge, label, main text, optional sub-line,
 * optional drink chip, and flip-in animation. Create once; call `set()` to update.
 */
export class DrinkCard {
  readonly el: HTMLElement;
  private lastKey = '';

  constructor(opts?: DrinkCardOpts) {
    this.el = h('div', { class: 'dk-card-wrap' });
    if (opts) this.set(opts);
  }

  set(opts: DrinkCardOpts): void {
    const scaledDrink = opts.drink ? (opts.rules ? scaleDrink(opts.drink, opts.rules) : opts.drink) : null;
    const drinkSig = scaledDrink ? `${scaledDrink.k}:${scaledDrink.k === 'sip' ? scaledDrink.n : ''}` : '';
    const key = `${opts.id ?? ''}|${opts.level}|${opts.label}|${opts.text}|${opts.sub ?? ''}|${drinkSig}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const meta = LEVELS[opts.level];
    const card = h(
      'div',
      { class: `dk-card lvl-${opts.level}` },
      h('div', { class: 'dk-card-top' }, h('span', { class: 'dk-card-label', text: opts.label }), levelBadge(opts.level)),
      h('div', { class: 'dk-card-text', text: opts.text }),
      opts.sub ? h('div', { class: 'dk-card-sub', text: opts.sub }) : null,
      scaledDrink ? h('div', { class: 'dk-card-drink' }, drinkChip(scaledDrink)) : null,
    );
    card.style.setProperty('--lvl', meta.color);
    this.el.replaceChildren(flipIn(card));
  }
}

export interface DrinkerItem {
  seat: Seat;
  name: string;
  drink: Drink;
}

export interface WhoDrinksOpts {
  /** Key to reset water swaps when a new turn/card starts. */
  key?: string;
  drinkers: readonly DrinkerItem[];
  rules?: NightRules;
  confirmLabel?: string;
  disabled?: boolean;
  onConfirm: (waterSeats: Seat[]) => void;
}

/**
 * List of players who are drinking, each with a small "💧 water instead" toggle,
 * plus a big "Cheers 🍻" confirm button.
 */
export class WhoDrinks {
  readonly el: HTMLElement;
  private listEl: HTMLElement;
  private footEl: HTMLElement;
  private waterSeats = new Set<Seat>();
  private lastKey = '';
  private opts: WhoDrinksOpts | null = null;

  constructor(opts?: WhoDrinksOpts) {
    this.listEl = h('div', { class: 'dk-who-list' });
    this.footEl = h('div', { class: 'dk-who-foot' });
    this.el = h('div', { class: 'dk-who' }, this.listEl, this.footEl);
    if (opts) this.set(opts);
  }

  set(opts: WhoDrinksOpts): void {
    const sig = opts.key ?? opts.drinkers.map((d) => `${d.seat}:${d.drink.k}`).join(',');
    if (sig !== this.lastKey) {
      this.lastKey = sig;
      this.waterSeats.clear();
    }
    this.opts = opts;
    this.render();
  }

  private render(): void {
    const opts = this.opts;
    if (!opts) return;
    this.listEl.replaceChildren(
      ...opts.drinkers.map((d) => {
        const isWater = this.waterSeats.has(d.seat);
        const shownDrink: Drink = isWater ? { k: 'water' } : d.drink;
        const swapBtn = h('button', {
          class: `btn tiny dk-water-btn${isWater ? ' on' : ''}`,
          text: isWater ? '💧 Water' : '💧 water instead',
          attrs: { type: 'button', 'aria-pressed': String(isWater) },
          on: {
            click: () => {
              if (this.waterSeats.has(d.seat)) this.waterSeats.delete(d.seat);
              else this.waterSeats.add(d.seat);
              this.render();
            },
          },
        });
        swapBtn.disabled = !!opts.disabled;
        const row = h(
          'div',
          { class: `dk-who-row${isWater ? ' water' : ''}` },
          avatar(d.name, d.seat, 'md'),
          h('span', { class: 'dk-who-name', text: d.name }),
          drinkChip(shownDrink, isWater ? undefined : opts.rules),
          d.drink.k === 'water' ? null : swapBtn,
        );
        row.style.setProperty('--ink', seatColor(d.seat));
        return row;
      }),
    );

    const confirmBtn = h('button', {
      class: 'btn big primary',
      text: opts.confirmLabel ?? 'Cheers 🍻',
      attrs: { type: 'button' },
      on: { click: () => opts.onConfirm([...this.waterSeats].sort((a, b) => a - b)) },
    });
    confirmBtn.disabled = !!opts.disabled;
    this.footEl.replaceChildren(confirmBtn);
  }
}

export interface SeatPickerOpts {
  filter?: (p: PlayerInfo) => boolean;
  sub?: (p: PlayerInfo) => string | undefined;
  disabled?: boolean;
  columns?: number;
}

/** Grid of avatar buttons to pick a player around the table. */
export function seatPicker(players: readonly PlayerInfo[], onPick: (seat: Seat) => void, opts: SeatPickerOpts = {}): HTMLElement {
  const list = opts.filter ? players.filter(opts.filter) : players;
  const grid = h('div', { class: 'dk-seats', attrs: { role: 'group' } });
  if (opts.columns) grid.style.setProperty('--cols', String(opts.columns));
  grid.replaceChildren(
    ...list.map((p) => {
      const subText = opts.sub?.(p);
      const btn = h(
        'button',
        {
          class: 'dk-seat-btn',
          attrs: { type: 'button' },
          on: { click: () => onPick(p.seat) },
        },
        avatar(p.name, p.seat, 'md'),
        h('span', { class: 'dk-seat-meta' }, h('span', { class: 'dk-seat-name', text: p.name }), subText ? h('span', { class: 'dk-seat-sub', text: subText }) : null),
      );
      btn.style.setProperty('--ink', seatColor(p.seat));
      btn.disabled = !!opts.disabled;
      return btn;
    }),
  );
  return grid;
}

const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Large circular countdown synced like Countdown.sync(counter, limitMs).
 * Triggers `navigator.vibrate` (when available) and `onDone` once at zero.
 */
export class Timer {
  readonly el: HTMLElement;
  private ring: SVGCircleElement;
  private textEl: HTMLElement;
  private key: string | number | null = null;
  private startedAt = 0;
  private limit = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private firedDone = false;
  onDone: (() => void) | null = null;

  constructor(opts: { onDone?: () => void } = {}) {
    this.onDone = opts.onDone ?? null;
    const bg = svgEl('circle', { class: 'dk-timer-bg', cx: 64, cy: 64, r: RADIUS });
    this.ring = svgEl('circle', {
      class: 'dk-timer-ring',
      cx: 64,
      cy: 64,
      r: RADIUS,
      'stroke-dasharray': CIRCUMFERENCE.toFixed(2),
      'stroke-dashoffset': '0',
    });
    const svg = svgEl('svg', { class: 'dk-timer-svg', viewBox: '0 0 128 128', 'aria-hidden': 'true' }, bg, this.ring);
    this.textEl = h('span', { class: 'dk-timer-text', text: '0s' });
    this.el = h(
      'div',
      { class: 'dk-timer', attrs: { role: 'timer', 'aria-live': 'off', hidden: '' } },
      svg,
      this.textEl,
    );
  }

  sync(key: string | number | null, limitMs: number): void {
    if (key === null || limitMs <= 0) {
      this.stop();
      this.key = null;
      this.el.hidden = true;
      return;
    }
    this.el.hidden = false;
    if (key === this.key && this.limit === limitMs && (this.timer || this.firedDone)) return;
    this.key = key;
    this.limit = limitMs;
    this.startedAt = performance.now();
    this.firedDone = false;
    this.render(limitMs);
    this.stop();
    this.timer = setInterval(() => this.step(), 250);
    this.step();
  }

  private step(): void {
    const left = Math.max(0, this.limit - (performance.now() - this.startedAt));
    this.render(left);
    if (left <= 0) {
      this.stop();
      if (!this.firedDone) {
        this.firedDone = true;
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(200);
          }
        } catch {
          /* ignore */
        }
        this.onDone?.();
      }
    }
  }

  private render(left: number): void {
    const frac = this.limit > 0 ? Math.max(0, Math.min(1, left / this.limit)) : 0;
    const offset = CIRCUMFERENCE * (1 - frac);
    this.ring.setAttribute('stroke-dashoffset', offset.toFixed(2));
    const s = Math.ceil(left / 1000);
    this.textEl.textContent = s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
    this.el.classList.toggle('done', left <= 0);
    this.el.classList.toggle('low', left > 0 && s <= 5);
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  destroy(): void {
    this.stop();
    this.onDone = null;
    this.el.remove();
  }
}
