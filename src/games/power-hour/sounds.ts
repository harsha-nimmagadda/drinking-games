/** The sound booth, all synthesised: needle, scratch, kick and stab, drops of water, ticks that lean in. */
import { sfx } from '../../shell/sfx';

const ok = (): boolean => !sfx.muted && sfx.synth.ready;

function stab(freqs: readonly number[], at: number, dur: number, gain: number): void {
  for (const f of freqs) sfx.synth.tone({ freq: f, dur, type: 'sawtooth', gain, at, attack: 0.008 });
}
const kick = (at: number, gain = 0.4): void => sfx.synth.tone({ freq: 150, to: 42, dur: 0.24, type: 'sine', gain, at, attack: 0.003 });

function scratch(at: number): void {
  const s = sfx.synth;
  s.noise({ dur: 0.13, gain: 0.34, freq: 700, to: 3200, q: 2.4, at });
  s.noise({ dur: 0.11, gain: 0.3, freq: 3000, to: 600, q: 2.4, at: at + 0.13 });
  s.noise({ dur: 0.16, gain: 0.34, freq: 600, to: 3800, q: 2.4, at: at + 0.26 });
  s.tone({ freq: 180, to: 520, dur: 0.12, type: 'sawtooth', gain: 0.05, at });
  s.tone({ freq: 480, to: 150, dur: 0.12, type: 'sawtooth', gain: 0.05, at: at + 0.13 });
}

export const sounds = {
  /** Time to drink: scratch, then two hits you can hear from the kitchen. */
  sip(): void {
    if (!ok()) return;
    scratch(0);
    kick(0.44);
    stab([220, 277, 330, 440], 0.44, 0.2, 0.075);
    kick(0.7);
    stab([247, 311, 370, 494], 0.7, 0.55, 0.075);
  },
  /** A water round: the same scratch, then drops falling into a glass. */
  water(): void {
    if (!ok()) return;
    scratch(0);
    [0.46, 0.64, 0.76, 0.98].forEach((at, i) => sfx.synth.tone({ freq: [620, 830, 700, 990][i]!, to: [1240, 1500, 1350, 1900][i]!, dur: 0.13, type: 'sine', gain: 0.24, at, attack: 0.004 }));
  },
  /** The last five seconds: 5 is soft, 1 is loud. */
  tick(left: number): void {
    if (!ok()) return;
    const near = Math.max(0, Math.min(4, 5 - left)) / 4;
    sfx.synth.tone({ freq: 880 + near * 440, dur: 0.06, type: 'triangle', gain: 0.1 + near * 0.32, attack: 0.002 });
    sfx.synth.noise({ dur: 0.03, gain: 0.05 + near * 0.12, freq: 2400, q: 3 });
  },
  /** A sleeve slides across the desk. */
  sleeve(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.38, gain: 0.13, freq: 900, to: 2600, q: 0.8 });
    sfx.synth.tone({ freq: 392, dur: 0.12, type: 'triangle', gain: 0.15, at: 0.34 });
    sfx.synth.tone({ freq: 587, dur: 0.24, type: 'triangle', gain: 0.15, at: 0.46 });
  },
  /** The platter runs down. */
  stop(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 330, to: 38, dur: 0.6, type: 'sawtooth', gain: 0.08 });
    sfx.synth.noise({ dur: 0.05, gain: 0.12, freq: 1500, q: 1, at: 0.58 });
  },
  /** Needle down, platter up to speed. */
  start(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.05, gain: 0.14, freq: 900, q: 1 });
    for (let i = 0; i < 5; i++) sfx.synth.noise({ dur: 0.012, gain: 0.08, freq: 3000 + i * 300, q: 3, at: 0.08 + i * 0.07 + (i % 2) * 0.02 });
    sfx.synth.tone({ freq: 60, to: 330, dur: 0.4, type: 'sawtooth', gain: 0.06, at: 0.06 });
  },
  tap(on = true): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: on ? 520 : 390, to: on ? 640 : 300, dur: 0.05, type: 'triangle', gain: 0.13, attack: 0.002 });
  },
  /** Run-out groove: a last chord and some crackle. */
  over(): void {
    if (!ok()) return;
    kick(0);
    stab([220, 277, 330, 415], 0, 1.2, 0.05);
    for (let i = 0; i < 9; i++) sfx.synth.noise({ dur: 0.012, gain: 0.07, freq: 2600 + (i % 4) * 500, q: 3, at: 0.5 + i * 0.13 + (i % 3) * 0.03 });
  },
};
