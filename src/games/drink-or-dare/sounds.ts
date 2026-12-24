/** Paste, peel, rip and rubber-stamp sounds, all synthesised. */
import { sfx } from '../../shell/sfx';

const ok = () => !sfx.muted && sfx.synth.ready;

export const sounds = {
  /** A wet brush swipe, then the slap of paper on brick. */
  paste(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.noise({ dur: 0.16, gain: 0.09, freq: 900, to: 2400, q: 0.7 });
    s.noise({ dur: 0.07, gain: 0.26, freq: 1500, to: 500, q: 0.8, at: 0.17 });
    s.tone({ freq: 150, to: 70, dur: 0.09, type: 'sine', gain: 0.22, at: 0.17 });
  },

  /** Picking a poster peels it off the wall. */
  peel(): void {
    if (!ok()) return;
    for (let i = 0; i < 6; i++) sfx.synth.noise({ dur: 0.035, gain: 0.05 + i * 0.012, freq: 1800 + i * 320, to: 2600 + i * 300, q: 1.6, at: i * 0.032 });
  },

  /** Paper torn from top to bottom. */
  rip(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.noise({ dur: 0.42, gain: 0.14, freq: 2600, to: 5200, q: 0.6 });
    for (let i = 0; i < 12; i++) s.noise({ dur: 0.022, gain: 0.12 + (i % 3) * 0.04, freq: 3000 + ((i * 7) % 5) * 520, to: 2200, q: 1.2, at: i * 0.034 });
  },

  /** A rubber stamp. */
  stamp(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.tone({ freq: 190, to: 60, dur: 0.13, type: 'triangle', gain: 0.32, attack: 0.002 });
    s.noise({ dur: 0.05, gain: 0.18, freq: 700, to: 260, q: 0.8 });
  },

  /** Glasses together. */
  clink(): void {
    if (!ok()) return;
    const s = sfx.synth;
    [2350, 3170, 4020].forEach((f, i) => s.tone({ freq: f, to: f * 0.995, dur: 0.38 - i * 0.07, type: 'sine', gain: 0.09 - i * 0.02, at: i * 0.012, attack: 0.002 }));
    s.tone({ freq: 2710, dur: 0.25, type: 'sine', gain: 0.05, at: 0.09, attack: 0.002 });
  },

  /** Water into a glass. */
  pour(): void {
    if (!ok()) return;
    for (let i = 0; i < 7; i++) sfx.synth.tone({ freq: 420 + i * 70, to: 620 + i * 80, dur: 0.06, type: 'sine', gain: 0.08, at: i * 0.055 });
  },
};
