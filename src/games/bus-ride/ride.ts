/**
 * The bus seen from the side (cards sit in its lit windows) above the route line with one stop per window. Kept alive
 * between renders, so the little route bus drives on from where it was.
 */
import type { Card } from '../../drink/cards';
import { h } from '../../ui/dom';
import { busCard, calm, routeBus } from './art';

export type StopMark = '' | 'now' | 'ok' | 'miss' | 'skip';

export interface RideState {
  /** What the sign on the bus says. */
  sign: string;
  /** One per window: a card, null for the face-down next card, undefined for an empty seat. */
  seats: (Card | null | undefined)[];
  /** Window with the card that was just turned, or -1. */
  hot: number;
  stops: string[];
  marks: StopMark[];
  /** Stops travelled (0 = the start, stops.length = the end). */
  at: number;
  /** After a miss: the stop the bus rolls back to. */
  back?: number;
}

const MARK: Record<StopMark, string> = { '': '', now: '', ok: '✓', miss: '✕', skip: '–' };

export class Ride {
  readonly el: HTMLElement;
  private sign = h('span', { class: 'br-sign' });
  private panes = h('div', { class: 'br-panes' });
  private body = h('div', { class: 'br-bus' }, this.sign, this.panes, h('i', { class: 'br-wheel a' }), h('i', { class: 'br-wheel b' }));
  private stops = h('ol', { class: 'br-stops' });
  private done = h('i', { class: 'br-line-done' });
  private marker = h('div', { class: 'br-marker', attrs: { 'aria-hidden': 'true' } }, routeBus());
  private sig = '';
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.el = h('div', { class: 'br-ride' }, this.body, h('div', { class: 'br-route' }, h('i', { class: 'br-line' }), this.done, this.stops, this.marker));
  }

  set(s: RideState, event: 'go' | 'brake' | null): void {
    const sig = JSON.stringify(s);
    if (sig === this.sig) return;
    this.sig = sig;
    const n = s.seats.length;
    this.el.style.setProperty('--n', String(n));
    this.sign.textContent = s.sign;
    this.panes.replaceChildren(
      ...s.seats.map((c, i) => h('div', { class: `br-pane${i === s.hot ? ' hot' : ''}${c === undefined ? ' empty' : ''}` }, c === undefined ? null : busCard(c, event && i === s.hot ? 'turn' : ''))),
    );
    this.stops.replaceChildren(
      ...s.stops.map((label, i) => {
        const mark = s.marks[i] ?? '';
        return h('li', { class: `br-stop ${mark}`.trim() }, h('i', { text: MARK[mark] || String(i + 1) }), h('span', { text: label }));
      }),
    );
    this.stopTimer();
    this.drive(s.at, n);
    this.body.classList.remove('go', 'brake');
    if (event && !calm()) {
      void this.body.offsetWidth; // restart the animation
      this.body.classList.add(event);
    }
    if (s.back === undefined) return;
    const back = s.back;
    if (calm()) this.drive(back, n);
    else this.timer = setTimeout(() => this.drive(back, n), 750);
  }

  /** Between two stops, so the bus never covers one: 0 is the kerb before the first, n is past the last. */
  private drive(at: number, n: number): void {
    const f = Math.min(1, Math.max(0, at / n));
    this.marker.style.transform = `translateX(${(f * 100).toFixed(2)}%)`;
    this.done.style.transform = `scaleX(${f.toFixed(4)})`;
  }

  private stopTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  destroy(): void {
    this.stopTimer();
  }
}
