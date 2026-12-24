/** Matchbox sounds, all synthesised: a strike and flare, a ticking fuse, a pop, a fizzle. */
import { sfx } from '../../shell/sfx';

const ok = () => !sfx.muted && sfx.synth.ready;

export const sounds = {
  /** Head across the striker, then the flare. */
  strike(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.16, gain: 0.14, freq: 2600, to: 4200, q: 0.8 });
    sfx.synth.noise({ dur: 0.5, gain: 0.16, freq: 900, to: 380, q: 0.6, at: 0.13 });
    sfx.synth.tone({ freq: 140, to: 260, dur: 0.22, type: 'sine', gain: 0.1, at: 0.13, attack: 0.03 });
  },
  /** One tick of the fuse; `heat` 0 to 1 makes it sharper. */
  tick(heat: number): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 900 + 500 * heat, to: 700, dur: 0.035, type: 'square', gain: 0.05 + 0.04 * heat, attack: 0.001 });
    sfx.synth.noise({ dur: 0.05, gain: 0.03 + 0.03 * heat, freq: 3800, q: 1.2 });
  },
  pass(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.13, gain: 0.09, freq: 600, to: 1800, q: 0.9 });
    sfx.synth.tone({ freq: 330, to: 440, dur: 0.07, type: 'triangle', gain: 0.12, attack: 0.002 });
  },
  boom(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 150, to: 34, dur: 0.6, type: 'sine', gain: 0.4, attack: 0.002 });
    sfx.synth.noise({ dur: 0.55, gain: 0.3, freq: 1400, to: 120, q: 0.5 });
    for (let i = 0; i < 4; i++) sfx.synth.noise({ dur: 0.04, gain: 0.06, freq: 2600 - i * 300, q: 1.4, at: 0.3 + i * 0.09 });
  },
  /** The match goes out. */
  fizzle(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.4, gain: 0.13, freq: 5200, to: 900, q: 0.8 });
    sfx.synth.tone({ freq: 240, to: 130, dur: 0.3, type: 'triangle', gain: 0.13, at: 0.05 });
  },
  go(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 880, dur: 0.16, type: 'square', gain: 0.09, attack: 0.001 });
    sfx.synth.noise({ dur: 0.3, gain: 0.12, freq: 900, to: 2600, q: 0.7 });
  },
  tap(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 520, to: 360, dur: 0.045, type: 'triangle', gain: 0.13, attack: 0.002 });
  },
  pour(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.22, gain: 0.07, freq: 700, to: 1500, q: 2.2 });
  },
  cheers(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 2050, dur: 0.32, type: 'sine', gain: 0.08, attack: 0.002 });
    sfx.synth.tone({ freq: 2760, dur: 0.26, type: 'sine', gain: 0.05, at: 0.02, attack: 0.002 });
  },
  /** The tin snaps shut. */
  tin(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 1250, to: 980, dur: 0.12, type: 'triangle', gain: 0.13, attack: 0.001 });
    sfx.synth.tone({ freq: 320, to: 190, dur: 0.16, type: 'sine', gain: 0.2, attack: 0.002 });
  },
};
