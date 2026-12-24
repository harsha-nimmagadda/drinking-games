/** Police station sounds, all synthesised. */
import { sfx } from '../../shell/sfx';

const play = (f: (s: typeof sfx.synth) => void) => (): void => {
  if (!sfx.muted && sfx.synth.ready) f(sfx.synth);
};

export const sounds = {
  /** A new charge: a burst of typewriter keys and the carriage bell. */
  type: play((s) => {
    [0, 0.07, 0.13, 0.22, 0.28, 0.37].forEach((at, i) => {
      s.noise({ dur: 0.03, gain: 0.13, freq: 2300 + (i % 3) * 500, to: 1300, q: 2, at });
      s.tone({ freq: 190 + (i % 2) * 40, to: 90, dur: 0.03, type: 'square', gain: 0.03, at });
    });
    s.tone({ freq: 2093, dur: 0.4, type: 'sine', gain: 0.05, at: 0.48 });
  }),
  /** Shoes on the station floor: into the line, or back out. */
  stepIn: play((s) => {
    s.tone({ freq: 150, to: 70, dur: 0.07, type: 'sine', gain: 0.2 });
    s.noise({ dur: 0.05, gain: 0.08, freq: 900, to: 400, q: 1 });
    s.tone({ freq: 170, to: 80, dur: 0.07, type: 'sine', gain: 0.22, at: 0.11 });
  }),
  stepOut: play((s) => s.tone({ freq: 130, to: 60, dur: 0.08, type: 'sine', gain: 0.16 })),
  /** Camera: shutter, then the flash charging up again. */
  shutter: play((s) => {
    s.noise({ dur: 0.04, gain: 0.3, freq: 3600, to: 1800, q: 1.2 });
    s.noise({ dur: 0.06, gain: 0.22, freq: 2400, to: 900, q: 1.2, at: 0.07 });
    s.tone({ freq: 1900, to: 5200, dur: 0.7, type: 'sine', gain: 0.015, at: 0.15 });
  }),
  stamp: play((s) => {
    s.tone({ freq: 140, to: 48, dur: 0.12, type: 'sine', gain: 0.34 });
    s.noise({ dur: 0.05, gain: 0.2, freq: 700, to: 250, q: 0.8 });
  }),
  /** The one and only: a low drum, a beat, then a heavy stamp. */
  slowStamp: play((s) => {
    s.tone({ freq: 95, to: 32, dur: 0.4, type: 'sine', gain: 0.42 });
    s.noise({ dur: 0.12, gain: 0.26, freq: 500, to: 140, q: 0.7 });
    s.tone({ freq: 62, to: 40, dur: 0.7, type: 'triangle', gain: 0.12, at: 0.05 });
  }),
  spotlight: play((s) => {
    s.noise({ dur: 0.05, gain: 0.2, freq: 1500, to: 700, q: 3 });
    s.tone({ freq: 98, dur: 0.75, type: 'triangle', gain: 0.08, attack: 0.3, at: 0.08 });
  }),
  /** The door buzzer: everybody may go. */
  release: play((s) => {
    s.tone({ freq: 220, dur: 0.24, type: 'square', gain: 0.045 });
    s.tone({ freq: 223, dur: 0.24, type: 'square', gain: 0.045 });
    s.noise({ dur: 0.07, gain: 0.2, freq: 1100, to: 500, q: 2, at: 0.3 });
  }),
  water: play((s) => {
    s.tone({ freq: 420, to: 900, dur: 0.09, type: 'sine', gain: 0.12 });
    s.tone({ freq: 520, to: 1150, dur: 0.09, type: 'sine', gain: 0.1, at: 0.09 });
  }),
  /** The case file lands on the desk. */
  file: play((s) => {
    s.noise({ dur: 0.16, gain: 0.18, freq: 1700, to: 500, q: 0.7 });
    s.tone({ freq: 110, to: 45, dur: 0.18, type: 'sine', gain: 0.3, at: 0.12 });
  }),
  tick: play((s) => s.tone({ freq: 1250, to: 900, dur: 0.03, type: 'square', gain: 0.05 })),
};
