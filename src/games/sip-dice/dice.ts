/**
 * The two bone dice: CSS 3D cubes thrown across the table. Each throw is a few pre-computed transform animations (the
 * browser runs them on its own). The host decides the numbers; a swipe only picks the side the dice come from.
 */
import { h } from '../../ui/dom';
import { sounds } from './sounds';

export const calm = (): boolean => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const THROW_MS = 880;
const CELLS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
/** Turn of the cube that brings each number on top (towards the viewer). */
const TURN: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
const REST = [-9, 11];

function cube(): HTMLElement {
  return h('div', { class: 'sd-cube' }, ...[1, 2, 3, 4, 5, 6].map((v) => h('div', { class: `sd-face f${v}` }, ...Array.from({ length: 9 }, (_, i) => h('i', { class: CELLS[v]!.includes(i) ? 'on' : '' })))));
}

export class Dice {
  readonly el: HTMLElement;
  rolling = false;
  private hold = [h('div', { class: 'sd-die' }, h('div', { class: 'sd-tilt' })), h('div', { class: 'sd-die' }, h('div', { class: 'sd-tilt' }))];
  private cubes = [cube(), cube()];
  private anims: Animation[] = [];
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor() {
    this.hold.forEach((d, i) => {
      d.firstElementChild!.append(this.cubes[i]!);
      d.style.transform = `rotate(${REST[i]}deg)`;
    });
    this.el = h('div', { class: 'sd-dice', attrs: { role: 'img', 'aria-label': 'Two dice' } }, ...this.hold);
    this.show([5, 2]);
  }

  show(v: readonly [number, number]): void {
    this.cubes.forEach((c, i) => {
      const [x, y] = TURN[v[i]!]!;
      c.style.transform = `rotateX(${x}deg) rotateY(${y}deg)`;
    });
  }

  /** Throw them so that they stop on `v`. `dir`: 1 from the left, -1 from the right. */
  throw(v: readonly [number, number], dir: 1 | -1, done: () => void): void {
    this.stop();
    this.rolling = true;
    this.el.setAttribute('aria-label', 'The dice are rolling');
    const quick = calm();
    sounds.rattle();
    if (!quick) {
      this.cubes.forEach((c, i) => {
        const [x, y] = TURN[v[i]!]!;
        const ms = THROW_MS - 110 * i;
        this.anims.push(
          c.animate([{ transform: `rotateX(${x - 720 + 40 * i}deg) rotateY(${y - dir * (540 + 90 * i)}deg)` }, { transform: `rotateX(${x}deg) rotateY(${y}deg)` }], { duration: ms, easing: 'cubic-bezier(.2,.62,.3,1)' }),
          this.hold[i]!.animate(
            [
              { transform: `translate(${-dir * 230}%, 60%) rotate(${-dir * 160}deg) scale(1.35)`, easing: 'cubic-bezier(.3,0,.7,1)' },
              { transform: `translate(${-dir * 60}%, ${i ? 14 : -10}%) rotate(${-dir * 60}deg) scale(1)`, offset: 0.36, easing: 'cubic-bezier(.2,.8,.5,1)' },
              { transform: `translate(${-dir * 26}%, -30%) rotate(${-dir * 28}deg) scale(1.14)`, offset: 0.55, easing: 'cubic-bezier(.5,0,.8,.4)' },
              { transform: `translate(${dir * 5}%, 0) rotate(${REST[i]! + dir * 6}deg) scale(1)`, offset: 0.76, easing: 'ease-out' },
              { transform: `rotate(${REST[i]}deg)` },
            ],
            { duration: ms },
          ),
        );
        for (const [at, f] of [[0.36, 1], [0.76, 0.55]] as const) this.timers.push(setTimeout(() => sounds.knock(f), at * ms));
      });
    }
    this.show(v);
    this.timers.push(
      setTimeout(() => {
        this.stop();
        sounds.knock(quick ? 0.8 : 0.2);
        this.el.setAttribute('aria-label', `${v[0]} and ${v[1]}`);
        done();
      }, quick ? 180 : THROW_MS + 60),
    );
  }

  stop(): void {
    for (const a of this.anims) a.cancel();
    for (const t of this.timers) clearTimeout(t);
    this.anims = [];
    this.timers = [];
    this.rolling = false;
  }
}

type MotionCtor = { requestPermission?: () => Promise<string> };

/** Swipe across the table, or shake the phone, to throw. */
export class Thrower {
  enabled = false;
  private start: { x: number; y: number; t: number } | null = null;
  private jolts: number[] = [];
  private lastG: [number, number, number] | null = null;
  private listening = false;

  constructor(
    private area: HTMLElement,
    private onThrow: (dir: 1 | -1) => void,
  ) {
    area.addEventListener('pointerdown', this.down);
    area.addEventListener('pointerup', this.up);
    area.addEventListener('pointercancel', this.cancel);
    if (!this.asks && typeof DeviceMotionEvent !== 'undefined') this.listen();
  }

  /** iPhones only share motion after a tap on a button. */
  get asks(): boolean {
    return !this.listening && typeof DeviceMotionEvent !== 'undefined' && typeof (DeviceMotionEvent as unknown as MotionCtor).requestPermission === 'function';
  }

  async ask(): Promise<boolean> {
    try {
      if ((await (DeviceMotionEvent as unknown as MotionCtor).requestPermission!()) !== 'granted') return false;
    } catch {
      return false;
    }
    this.listen();
    return true;
  }

  private listen(): void {
    this.listening = true;
    window.addEventListener('devicemotion', this.motion);
  }

  private down = (e: PointerEvent): void => {
    if (this.enabled) this.start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  };
  private up = (e: PointerEvent): void => {
    const s = this.start;
    this.start = null;
    if (!s || !this.enabled) return;
    const dx = e.clientX - s.x;
    const far = Math.hypot(dx, e.clientY - s.y);
    if (far > 36 && e.timeStamp - s.t < 900) this.onThrow(dx < 0 ? -1 : 1);
  };
  private cancel = (): void => {
    this.start = null;
  };

  /** Three hard changes of direction within 0.8 s. */
  private motion = (e: DeviceMotionEvent): void => {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x === null || g.y === null || g.z === null) return;
    const prev = this.lastG;
    this.lastG = [g.x, g.y, g.z];
    if (!this.enabled || !prev) return;
    if (Math.abs(g.x - prev[0]) + Math.abs(g.y - prev[1]) + Math.abs(g.z - prev[2]) < 17) return;
    const now = e.timeStamp;
    this.jolts = [...this.jolts.filter((t) => now - t < 800), now];
    if (this.jolts.length < 3) return;
    this.jolts = [];
    this.onThrow(1);
  };

  destroy(): void {
    window.removeEventListener('devicemotion', this.motion);
    this.area.removeEventListener('pointerdown', this.down);
    this.area.removeEventListener('pointerup', this.up);
    this.area.removeEventListener('pointercancel', this.cancel);
  }
}
