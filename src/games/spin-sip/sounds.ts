/** Fairground sounds, all synthesised: pegs, a rolling bottle, glasses, the house bell and a small crowd. */
import { sfx } from '../../shell/sfx';

const ok = () => !sfx.muted && sfx.synth.ready;

/** A crowd is a few blurred voices sliding together. */
function crowd(from: number, to: number, at: number, dur: number, gain: number): void {
  for (let i = 0; i < 5; i++) {
    const f = from * (0.82 + i * 0.11);
    sfx.synth.tone({ freq: f, to: f * (to / from), dur: dur * (0.85 + i * 0.05), type: 'triangle', gain, at: at + i * 0.018, attack: 0.09 });
  }
  sfx.synth.noise({ dur, gain: gain * 1.2, freq: from * 2.4, to: to * 2.4, q: 0.8, at });
}

export const sounds = {
  /** Leather pointer slapping a peg. `slow` 0..1: the last few are the loudest. */
  peg(slow: number): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.tone({ freq: 1250 - 330 * slow, to: 620, dur: 0.035, type: 'triangle', gain: 0.07 + 0.12 * slow, attack: 0.001 });
    s.noise({ dur: 0.022, gain: 0.06 + 0.06 * slow, freq: 2900 - 700 * slow, q: 1.6 });
  },
  /** Glass rolling over the staves of the barrel. */
  roll(slow: number): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.noise({ dur: 0.05, gain: 0.07 + 0.05 * slow, freq: 520 - 160 * slow, to: 300, q: 1.2 });
    s.tone({ freq: 1480 - 220 * slow, dur: 0.05, type: 'sine', gain: 0.025, attack: 0.004 });
  },
  whoosh(power: number): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.28, gain: 0.07 + 0.1 * power, freq: 380, to: 1500, q: 0.7 });
  },
  /** It stopped, and somebody drinks. */
  land(): void {
    if (!ok()) return;
    const s = sfx.synth;
    [392, 494, 587].forEach((f, i) => s.tone({ freq: f, dur: 0.2, type: 'triangle', gain: 0.13, at: i * 0.07 }));
    crowd(300, 390, 0.16, 0.5, 0.022);
  },
  /** It stopped, and nobody does. */
  lucky(): void {
    if (!ok()) return;
    const s = sfx.synth;
    [523, 659, 784, 1047].forEach((f, i) => s.tone({ freq: f, dur: 0.22, type: 'triangle', gain: 0.12, at: i * 0.08 }));
    crowd(330, 520, 0.2, 0.7, 0.028);
  },
  /** A glass scrapes off the shelf. */
  lift(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.noise({ dur: 0.14, gain: 0.09, freq: 900, to: 1700, q: 1.4 });
    for (let i = 0; i < 6; i++) s.noise({ dur: 0.05, gain: 0.03 + i * 0.008, freq: 260 + 40 * (i % 2), q: 1, at: 0.2 + i * 0.11 });
  },
  /** Empty and harmless: put back upside down. */
  safe(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.tone({ freq: 2100, dur: 0.28, type: 'sine', gain: 0.09, attack: 0.002 });
    s.tone({ freq: 2790, dur: 0.2, type: 'sine', gain: 0.05, attack: 0.002, at: 0.01 });
    s.tone({ freq: 659, dur: 0.12, type: 'triangle', gain: 0.1, at: 0.12 });
    s.tone({ freq: 880, dur: 0.18, type: 'triangle', gain: 0.1, at: 0.2 });
  },
  /** The breaker drops... */
  lightsOut(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.tone({ freq: 110, to: 42, dur: 0.2, type: 'sine', gain: 0.3, attack: 0.002 });
    s.noise({ dur: 0.05, gain: 0.14, freq: 420, to: 180, q: 1 });
  },
  /** ...and one bell, left to ring. */
  bell(): void {
    if (!ok()) return;
    const s = sfx.synth;
    const partials: [number, number, number][] = [[1, 0.17, 2.4], [2.01, 0.09, 1.6], [2.76, 0.07, 1.1], [5.4, 0.03, 0.5]];
    for (const [m, gain, dur] of partials) s.tone({ freq: 523 * m, dur, type: 'sine', gain, attack: 0.002 });
    s.noise({ dur: 0.02, gain: 0.12, freq: 3200, q: 1 });
  },
  cheers(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.tone({ freq: 2350, dur: 0.4, type: 'sine', gain: 0.08, attack: 0.002 });
    s.tone({ freq: 3140, dur: 0.3, type: 'sine', gain: 0.05, attack: 0.002, at: 0.02 });
  },
  tap(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 430, to: 300, dur: 0.05, type: 'triangle', gain: 0.12, attack: 0.002 });
  },
};
