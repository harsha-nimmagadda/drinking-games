/**
 * Everything that turns: the wheel and the bottle. A spin is one pre-computed transform animation (the browser runs it
 * on its own), plus timers for the pegs. The host decides where it stops; a swipe only sets speed and direction.
 */
import { spinMs } from './engine';

export const calm = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Friction: how the travelled share of the way grows over time. */
const POW = 2.5;
const eased = (t: number): number => 1 - (1 - t) ** POW;
const timeAt = (share: number): number => 1 - (1 - share) ** (1 / POW);
const mod = (a: number, m: number): number => ((a % m) + m) % m;

/** Slowest and fastest flick (degrees per ms) that still count as weakest and strongest. */
const SLOW = 0.12;
const FAST = 1.15;
const COAST_MS = 1200;

export interface SpinnerOpts {
  /** The element that turns. */
  el: HTMLElement;
  /** The element that takes the finger; its centre is the axle. */
  area: HTMLElement;
  /** Degrees between two clicks. */
  step: number;
  /** Where the first click sits, in degrees. */
  offset: number;
  /** 0 = fast .. 1 = about to stop. */
  onClick: (slow: number) => void;
  /** The leather pointer above the wheel. */
  flapper?: HTMLElement;
  /** Released fast enough (-1..1), or just tapped (undefined). */
  onFlick: (flick?: number) => void;
  /** Dragged but let go too gently. */
  onWeak: () => void;
}

export class Spinner {
  spinning = false;
  private angle = 0;
  private enabled = false;
  private anims: Animation[] = [];
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private coast: { t0: number; speed: number; from: number } | null = null;
  private drag: { id: number; last: number; moved: number; t0: number; trail: [number, number][] } | null = null;

  constructor(private o: SpinnerOpts) {
    const a = o.area;
    a.addEventListener('pointerdown', this.down);
    a.addEventListener('pointermove', this.move);
    a.addEventListener('pointerup', this.up);
    a.addEventListener('pointercancel', this.cancel);
  }

  /** May this player grab it now? */
  enable(on: boolean): void {
    this.enabled = on;
    this.o.area.classList.toggle('grab', on);
    if (!on) this.drag = null;
  }

  /** Stand still at `deg` at once. */
  rest(deg: number): void {
    this.halt();
    this.place(deg);
  }

  /** Spin for spinMs(flick) and stop exactly at `deg`. */
  spin(deg: number, flick: number, done: () => void): void {
    const from = this.now();
    this.halt();
    this.spinning = true;
    const dir = flick < 0 ? -1 : 1;
    const power = Math.min(1, Math.abs(flick));
    const reduced = calm();
    const ms = reduced ? 350 : spinMs(flick);
    // The first moment moves about as fast as the finger did.
    const turns = Math.round(1 + 5 * power);
    const way = turns * 360 + mod(dir * (deg - from), 360);
    this.place(from + dir * way);
    const finish = () => {
      this.halt();
      this.place(deg);
      done();
    };
    this.after(ms, finish);
    if (reduced) return;

    const n = Math.ceil(ms / 50);
    const frames = Array.from({ length: n + 1 }, (_, i) => ({ transform: `rotate(${(from + dir * way * eased(i / n)).toFixed(2)}deg)` }));
    this.anims.push(this.o.el.animate(frames, { duration: ms, easing: 'linear' }));
    this.flap(from, dir, way, ms);
    this.clicks(from, dir, way, ms);
  }

  /** Distance to the first click ahead. */
  private ahead(from: number, dir: number): number {
    const d = mod(dir * (this.o.offset - from), this.o.step);
    return d === 0 ? this.o.step : d;
  }

  private clicks(from: number, dir: number, way: number, ms: number): void {
    let d = this.ahead(from, dir);
    const t0 = performance.now();
    const next = () => {
      // Skip what a busy phone was late for: never play a burst.
      const late = performance.now() - t0;
      while (d < way && timeAt(d / way) * ms < late - 20) d += this.o.step;
      if (d >= way) return;
      const share = d / way;
      this.after(Math.max(0, timeAt(share) * ms - late), () => {
        this.o.onClick(timeAt(share));
        d += this.o.step;
        next();
      });
    };
    next();
  }

  /** The pointer is pushed aside by every peg and snaps back behind it. */
  private flap(from: number, dir: number, way: number, ms: number): void {
    const { flapper, step, offset } = this.o;
    if (!flapper) return;
    const n = Math.ceil(ms / 20);
    const frames = Array.from({ length: n + 1 }, (_, i) => {
      const a = from + dir * way * eased(i / n);
      const d = mod(dir * (a - offset) + step / 2, step) - step / 2; // nearest peg, seen from the pointer
      const push = d >= -5 && d <= 2.5 ? (d + 5) / 7.5 : d > 2.5 && d < 5 ? -0.25 * (1 - (d - 2.5) / 2.5) : 0;
      return { transform: `rotate(${(-dir * push * 26).toFixed(1)}deg)` };
    });
    this.anims.push(flapper.animate(frames, { duration: ms, easing: 'linear' }));
  }

  private kick(dir: number): void {
    if (this.o.flapper && !calm()) this.anims.push(this.o.flapper.animate([{ transform: `rotate(${-dir * 22}deg)` }, { transform: 'none' }], { duration: 130, easing: 'ease-out' }));
  }

  // ---- finger ----

  private pointerAngle(e: PointerEvent): number {
    const r = this.o.area.getBoundingClientRect();
    return (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI;
  }

  private down = (e: PointerEvent): void => {
    if (!this.enabled || this.spinning || this.drag || e.button > 0) return;
    const from = this.now();
    this.halt();
    this.place(from);
    this.drag = { id: e.pointerId, last: this.pointerAngle(e), moved: 0, t0: performance.now(), trail: [[performance.now(), from]] };
    try {
      this.o.area.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer is already gone */
    }
  };

  private move = (e: PointerEvent): void => {
    const g = this.drag;
    if (!g || g.id !== e.pointerId) return;
    const a = this.pointerAngle(e);
    const d = mod(a - g.last + 180, 360) - 180;
    g.last = a;
    g.moved += Math.abs(d);
    const before = Math.floor((this.angle - this.o.offset) / this.o.step);
    this.place(this.angle + d);
    if (Math.floor((this.angle - this.o.offset) / this.o.step) !== before) {
      this.o.onClick(0.6);
      this.kick(Math.sign(d));
    }
    g.trail.push([performance.now(), this.angle]);
    if (g.trail.length > 40) g.trail.shift();
  };

  private up = (e: PointerEvent): void => {
    const g = this.drag;
    if (!g || g.id !== e.pointerId) return;
    this.drag = null;
    const now = performance.now();
    if (g.moved < 6 && now - g.t0 < 400) return this.o.onFlick();
    const [t, a] = g.trail.find(([tt]) => now - tt <= 110) ?? [now, this.angle];
    const speed = now - t > 8 ? (this.angle - a) / (now - t) : 0;
    if (Math.abs(speed) < SLOW) return this.o.onWeak();
    const power = Math.max(0.02, Math.min(1, (Math.abs(speed) - SLOW) / (FAST - SLOW)));
    this.release(speed);
    this.o.onFlick(Math.sign(speed) * power);
  };

  private cancel = (): void => {
    this.drag = null;
  };

  /** Keep turning while the flick travels to the host and back. */
  private release(speed: number): void {
    const v = Math.sign(speed) * Math.min(FAST, Math.abs(speed));
    this.coast = { t0: performance.now(), speed: v, from: this.angle };
    if (calm()) return;
    const to = this.angle + v * COAST_MS;
    this.anims.push(this.o.el.animate([{ transform: `rotate(${this.angle}deg)` }, { transform: `rotate(${to}deg)` }], { duration: COAST_MS }));
    this.o.el.style.transform = `rotate(${to}deg)`;
  }

  // ---- plumbing ----

  private now(): number {
    if (!this.coast || calm()) return this.angle;
    return this.coast.from + this.coast.speed * Math.min(COAST_MS, performance.now() - this.coast.t0);
  }

  private place(deg: number): void {
    this.angle = deg;
    this.o.el.style.transform = `rotate(${deg.toFixed(2)}deg)`;
  }

  private after(ms: number, fn: () => void): void {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
  }

  private halt(): void {
    for (const a of this.anims) a.cancel();
    this.anims = [];
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.coast = null;
    this.spinning = false;
  }

  destroy(): void {
    this.halt();
  }
}
