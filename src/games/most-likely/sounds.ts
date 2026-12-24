/** Awards-night sounds, all synthesised: paper, wax, a drum roll, a small brass fanfare and applause. */
import { sfx } from '../../shell/sfx';

const ok = () => !sfx.muted && sfx.synth.ready;

/** Lots of short, scattered noise bursts: hands clapping, swelling and dying away. */
function clapping(at: number, dur: number, perSec: number, gain: number): void {
  const n = Math.round(dur * perSec);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const swell = Math.min(1, t * 5) * (1 - t) ** 0.7;
    sfx.synth.noise({ dur: 0.03 + Math.random() * 0.02, gain: 0.01 + gain * swell, freq: 900 + Math.random() * 1500, q: 1.1, at: at + t * dur + Math.random() * 0.04 });
  }
}

function chord(freqs: readonly number[], at: number, dur: number, gain: number): void {
  for (const f of freqs) {
    sfx.synth.tone({ freq: f, dur, type: 'sawtooth', gain, at, attack: 0.03 });
    sfx.synth.tone({ freq: f * 1.004, dur, type: 'triangle', gain: gain * 1.4, at, attack: 0.02 });
  }
}

export const sounds = {
  /** A name is picked on the voting slip: a pencil tick. */
  pick(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.05, gain: 0.1, freq: 3000, to: 2100, q: 1.4 });
  },
  /** The ballot slides through the slot and lands, then the wax seal is pressed. */
  drop(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.noise({ dur: 0.26, gain: 0.12, freq: 1700, to: 3600, q: 0.8 });
    s.tone({ freq: 170, to: 80, dur: 0.12, type: 'sine', gain: 0.24, at: 0.3 });
    s.noise({ dur: 0.05, gain: 0.08, freq: 500, to: 260, q: 1, at: 0.3 });
  },
  /** One ballot is unfolded and read out; the pitch climbs as the count goes on (0..1). */
  ballot(progress: number): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.noise({ dur: 0.07, gain: 0.13, freq: 3300, to: 2300, q: 1.1 });
    s.tone({ freq: 330 + 220 * progress, dur: 0.11, type: 'triangle', gain: 0.09, at: 0.04 });
  },
  drumroll(sec: number): void {
    if (!ok()) return;
    const n = Math.round(Math.min(3, sec) * 26);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      sfx.synth.noise({ dur: 0.05, gain: 0.035 + 0.1 * t, freq: 320 + 90 * (i % 2), to: 190, q: 0.9, at: t * sec });
    }
  },
  /** The seal cracks, the card slides out, a short fanfare and some applause. */
  award(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.noise({ dur: 0.04, gain: 0.2, freq: 1500, to: 700, q: 1.2 });
    s.noise({ dur: 0.3, gain: 0.1, freq: 2000, to: 4200, q: 0.8, at: 0.05 });
    chord([392, 494], 0.12, 0.14, 0.035);
    chord([392, 494], 0.28, 0.1, 0.035);
    chord([392, 494, 587, 784], 0.4, 0.75, 0.04);
    clapping(0.6, 1.5, 34, 0.07);
  },
  /** Everybody agreed: the long version. */
  ovation(): void {
    if (!ok()) return;
    chord([392, 494], 0.12, 0.14, 0.035);
    chord([440, 554], 0.28, 0.14, 0.035);
    chord([494, 622], 0.44, 0.14, 0.035);
    chord([523, 659, 784, 1047], 0.6, 1.3, 0.04);
    clapping(0.5, 3.2, 48, 0.1);
    for (const at of [0.9, 1.6]) sfx.synth.tone({ freq: 1500, to: 2700, dur: 0.28, type: 'sine', gain: 0.045, at, attack: 0.05 });
  },
  /** Nobody voted. */
  silence(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 294, to: 277, dur: 0.3, type: 'triangle', gain: 0.1 });
    sfx.synth.tone({ freq: 233, to: 208, dur: 0.5, type: 'triangle', gain: 0.1, at: 0.3 });
  },
  /** Glasses touch: on to the next category. */
  cheers(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.tone({ freq: 2350, dur: 0.4, type: 'sine', gain: 0.08, attack: 0.002 });
    s.tone({ freq: 3140, dur: 0.3, type: 'sine', gain: 0.05, attack: 0.002, at: 0.02 });
  },
  tick(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 880, dur: 0.05, type: 'triangle', gain: 0.08 });
  },
};
