/**
 * The ring of face-down cards round the Cup. Picking is by direction, not by hitting a 15 px card: put a finger
 * anywhere outside the tankard and the nearest card lifts, slide to change your mind, let go to pull it out.
 * Letting go over the tankard cancels.
 */
import { h, svgEl } from '../../ui/dom';
import type { Tankard } from './art';

const INK = '#2a1a10';
/** Inside this radius (viewBox units, the ring is 400 wide) is the tankard: no card. */
const DEAD = 66;

/** A tiny, fixed untidiness per place, so the ring looks laid by hand. */
const wobble = (slot: number, k: number): number => ((Math.sin(slot * 12.9898 + k * 78.233) * 43758.5453) % 1) * 2;

export class Ring {
  readonly el: HTMLElement;
  private svg = svgEl('svg', { viewBox: '-200 -200 400 400', 'aria-hidden': 'true' });
  private lift: SVGGElement | null = null;
  private slots: readonly number[] = [];
  private size = 52;
  private sig = '';
  private enabled = false;
  private hot: number | null = null;
  private cards = new Map<number, SVGGElement>();

  constructor(
    cup: Tankard,
    private on: { hover: () => void; pull: (slot: number) => void },
  ) {
    this.el = h('div', { class: 'rr-ring' }, this.svg, cup.el);
    this.svg.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.button > 0) return;
      this.svg.setPointerCapture?.(e.pointerId);
      this.point(this.nearest(e));
    });
    this.svg.addEventListener('pointermove', (e) => {
      if (this.enabled) this.point(this.nearest(e));
    });
    this.svg.addEventListener('pointerup', (e) => {
      if (!this.enabled || e.button > 0) return;
      const slot = this.nearest(e);
      this.point(null);
      if (slot !== null) this.on.pull(slot);
    });
    for (const ev of ['pointercancel', 'pointerleave'] as const) this.svg.addEventListener(ev, () => this.point(null));
  }

  private angle(slot: number): number {
    return (slot * 360) / this.size;
  }

  /** Card width in viewBox units: the quick deck gets bigger cards. */
  private get w(): number {
    return this.size === 26 ? 52 : 40;
  }

  private card(lifted: boolean): SVGGElement {
    const w = this.w;
    const ht = w * 1.4;
    const m = w * 0.13;
    return svgEl(
      'g',
      {},
      svgEl('rect', { x: -w / 2, y: -ht / 2, width: w, height: ht, rx: 2.5, fill: lifted ? '#fff6dc' : '#efe0bd', stroke: INK, 'stroke-width': lifted ? 3 : 2 }),
      svgEl('rect', { x: -w / 2 + m, y: -ht / 2 + m, width: w - 2 * m, height: ht - 2 * m, fill: '#8e2f1c' }),
      svgEl('path', { d: `M0 ${-ht * 0.27}L${w * 0.24} 0L0 ${ht * 0.27}L${-w * 0.24} 0Z`, fill: 'none', stroke: '#efe0bd', 'stroke-width': 2 }),
    );
  }

  set(slots: readonly number[], size: number, enabled: boolean): void {
    this.enabled = enabled;
    this.el.classList.toggle('live', enabled);
    const sig = `${size}:${slots.join()}`;
    if (sig === this.sig) {
      if (!enabled) this.point(null);
      return;
    }
    this.sig = sig;
    this.slots = slots;
    this.size = size;
    this.hot = null;
    this.cards.clear();
    const r = 176 - this.w * 0.7;
    for (const slot of slots) {
      const g = this.card(false);
      g.setAttribute('transform', `rotate(${(this.angle(slot) + wobble(slot, 1) * 1).toFixed(2)}) translate(0 ${(-r + wobble(slot, 2) * 2.5).toFixed(1)}) rotate(${(wobble(slot, 3) * 1.6).toFixed(1)})`);
      this.cards.set(slot, g);
    }
    this.lift = svgEl('g', { class: 'rr-lift', visibility: 'hidden' }, this.card(true));
    this.svg.replaceChildren(svgEl('rect', { x: -200, y: -200, width: 400, height: 400, fill: 'transparent' }), ...this.cards.values(), this.lift);
  }

  private nearest(e: PointerEvent): number | null {
    const box = this.svg.getBoundingClientRect();
    const k = 400 / Math.max(1, box.width);
    const x = (e.clientX - box.left - box.width / 2) * k;
    const y = (e.clientY - box.top - box.height / 2) * k;
    // Sliding well off the table cancels too.
    if (Math.hypot(x, y) < DEAD || Math.max(Math.abs(x), Math.abs(y)) > 250) return null;
    const at = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
    let best: number | null = null;
    let gap = 999;
    for (const slot of this.slots) {
      const d = Math.abs(((this.angle(slot) - at + 540) % 360) - 180);
      if (d < gap) {
        gap = d;
        best = slot;
      }
    }
    return best;
  }

  private point(slot: number | null): void {
    if (slot === this.hot || !this.lift) return;
    if (this.hot !== null) this.cards.get(this.hot)?.removeAttribute('visibility');
    this.hot = slot;
    if (slot === null) {
      this.lift.setAttribute('visibility', 'hidden');
      return;
    }
    this.cards.get(slot)?.setAttribute('visibility', 'hidden');
    this.lift.setAttribute('transform', `rotate(${this.angle(slot).toFixed(2)}) translate(0 ${-(192 - this.w * 0.7)}) scale(1.12)`);
    this.lift.setAttribute('visibility', 'visible');
    this.on.hover();
  }

  /** Where the card of `slot` lies on screen (centre, width, angle), for its flight to the drawer. */
  place(slot: number): { x: number; y: number; w: number; deg: number } | null {
    const box = this.svg.getBoundingClientRect();
    if (box.width === 0) return null;
    const k = box.width / 400;
    const deg = this.angle(slot);
    const a = (deg * Math.PI) / 180;
    const r = (192 - this.w * 0.7) * k;
    return { x: box.left + box.width / 2 + Math.sin(a) * r, y: box.top + box.height / 2 - Math.cos(a) * r, w: this.w * k, deg: deg > 180 ? deg - 360 : deg };
  }
}
