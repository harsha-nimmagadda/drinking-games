/** Back-room sounds, all synthesised: dice in a fist, bone on wood, a brass sting, a hat landing. */
import { sfx } from '../../shell/sfx';

const ok = () => !sfx.muted && sfx.synth.ready;

function brass(freqs: readonly number[], at: number, dur: number, gain: number): void {
  for (const f of freqs) {
    sfx.synth.tone({ freq: f * 0.985, to: f, dur, type: 'sawtooth', gain, at, attack: 0.02 });
    sfx.synth.tone({ freq: f * 1.005, dur, type: 'square', gain: gain * 0.35, at, attack: 0.03 });
  }
}

export const sounds = {
  /** Dice rattle in the fist, then leave it. */
  rattle(): void {
    if (!ok()) return;
    for (let i = 0; i < 5; i++) sfx.synth.tone({ freq: 1500 + Math.random() * 700, to: 1100, dur: 0.03, type: 'triangle', gain: 0.07, at: i * 0.042, attack: 0.002 });
    sfx.synth.noise({ dur: 0.2, gain: 0.07, freq: 900, to: 2200, q: 0.8, at: 0.1 });
  },
  /** One bounce on the table, hard (1) to soft (0). */
  knock(force: number): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.tone({ freq: 300 + Math.random() * 60, to: 120, dur: 0.07, type: 'triangle', gain: 0.06 + 0.18 * force, attack: 0.002 });
    s.tone({ freq: 1750 + Math.random() * 350, to: 1200, dur: 0.03, type: 'triangle', gain: 0.03 + 0.09 * force, attack: 0.001 });
    s.noise({ dur: 0.03, gain: 0.04 + 0.08 * force, freq: 1100, to: 420, q: 1.3 });
  },
  /** The cover line slams in: a thud and two short brass stabs. */
  sting(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 110, to: 46, dur: 0.2, type: 'sine', gain: 0.26, attack: 0.003 });
    brass([147, 220, 277], 0.03, 0.11, 0.03);
    brass([156, 233, 294], 0.17, 0.42, 0.032);
  },
  /** Coup: the long sting. */
  coup(): void {
    if (!ok()) return;
    brass([147, 185], 0, 0.12, 0.03);
    brass([165, 208], 0.15, 0.12, 0.03);
    brass([185, 233, 294, 370], 0.3, 0.8, 0.03);
    sfx.synth.tone({ freq: 90, to: 44, dur: 0.35, type: 'sine', gain: 0.24, at: 0.3 });
  },
  /** Nothing doing: a muted trumpet sags. */
  dud(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 233, to: 220, dur: 0.18, type: 'sawtooth', gain: 0.045, attack: 0.02 });
    sfx.synth.tone({ freq: 208, to: 155, dur: 0.42, type: 'sawtooth', gain: 0.045, at: 0.2, attack: 0.02 });
  },
  whoosh(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.5, gain: 0.09, freq: 500, to: 1900, q: 0.9 });
  },
  hat(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 160, to: 80, dur: 0.1, type: 'sine', gain: 0.22, attack: 0.003 });
    sfx.synth.noise({ dur: 0.08, gain: 0.08, freq: 600, to: 300, q: 0.9 });
  },
  cheers(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 2100, dur: 0.35, type: 'sine', gain: 0.08, attack: 0.002 });
    sfx.synth.tone({ freq: 2830, dur: 0.28, type: 'sine', gain: 0.05, at: 0.02, attack: 0.002 });
  },
  tap(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 420, to: 300, dur: 0.04, type: 'triangle', gain: 0.12, attack: 0.002 });
  },
  pour(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.22, gain: 0.07, freq: 700, to: 1500, q: 2.2 });
  },
};
