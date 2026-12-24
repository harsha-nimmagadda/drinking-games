/** Night-bus sounds, all synthesised: stop bell, engine, air brakes, ticket punch, station chime, doors. */
import { sfx } from '../../shell/sfx';

const ok = () => !sfx.muted && sfx.synth.ready;

function bell(at = 0, gain = 0.12): void {
  sfx.synth.tone({ freq: 1568, dur: 0.7, type: 'sine', gain, at, attack: 0.002 });
  sfx.synth.tone({ freq: 3951, dur: 0.25, type: 'sine', gain: gain * 0.35, at, attack: 0.002 });
}

function engine(at: number, dur: number): void {
  const s = sfx.synth;
  s.tone({ freq: 58, to: 112, dur, type: 'sawtooth', gain: 0.07, at, attack: 0.08 });
  s.tone({ freq: 87, to: 168, dur, type: 'triangle', gain: 0.1, at, attack: 0.08 });
  s.noise({ dur, gain: 0.05, freq: 180, to: 420, q: 0.7, at });
}

const hiss = (at: number, dur = 0.35): void => sfx.synth.noise({ dur, gain: 0.09, freq: 5200, to: 2400, q: 0.6, at });

export const sounds = {
  flip(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.04, gain: 0.14, freq: 3600, to: 2600, q: 1.3 });
    sfx.synth.noise({ dur: 0.05, gain: 0.16, freq: 4400, to: 3000, q: 1.4, at: 0.06 });
  },
  /** Right guess: ding, and the bus pulls away. */
  go(): void {
    if (!ok()) return;
    bell(0.08);
    engine(0.16, 0.6);
  },
  /** Miss: tyres, brakes, everybody jolts, the brakes let go. */
  brake(): void {
    if (!ok()) return;
    const s = sfx.synth;
    s.tone({ freq: 1250, to: 760, dur: 0.38, type: 'sawtooth', gain: 0.045, at: 0.05, attack: 0.02 });
    s.noise({ dur: 0.4, gain: 0.12, freq: 2100, to: 900, q: 2.5, at: 0.05 });
    s.tone({ freq: 120, to: 48, dur: 0.24, type: 'sine', gain: 0.3, at: 0.42 });
    s.noise({ dur: 0.12, gain: 0.14, freq: 420, to: 160, q: 0.8, at: 0.42 });
    hiss(0.66, 0.45);
  },
  /** One ticket per drinker: ker-chunk. */
  punch(times = 1): void {
    if (!ok()) return;
    const s = sfx.synth;
    for (let i = 0; i < Math.min(4, times); i++) {
      const at = 0.12 + i * 0.17;
      s.noise({ dur: 0.03, gain: 0.18, freq: 2600, to: 1500, q: 1.6, at });
      s.tone({ freq: 420, to: 180, dur: 0.05, type: 'square', gain: 0.07, at: at + 0.03, attack: 0.002 });
      s.noise({ dur: 0.03, gain: 0.12, freq: 3800, to: 3000, q: 2, at: at + 0.08 });
    }
  },
  /** The announcement before a new part of the journey. */
  chime(): void {
    if (!ok()) return;
    [784, 659, 988].forEach((freq, i) => {
      sfx.synth.tone({ freq, dur: 0.6, type: 'sine', gain: 0.11, at: i * 0.2, attack: 0.004 });
      sfx.synth.tone({ freq: freq * 2, dur: 0.3, type: 'sine', gain: 0.025, at: i * 0.2, attack: 0.004 });
    });
  },
  /** Your turn to answer in liar mode, or somebody has a match. */
  ding(): void {
    if (!ok()) return;
    this.flip();
    bell(0.14, 0.09);
  },
  /** A claim was doubted: honest (rising) or a bluff (falling). */
  verdict(truth: boolean): void {
    if (!ok()) return;
    const [a, b] = truth ? [440, 660] : [330, 196];
    sfx.synth.tone({ freq: a, dur: 0.16, type: 'triangle', gain: 0.15 });
    sfx.synth.tone({ freq: b, dur: 0.36, type: 'triangle', gain: 0.16, at: 0.16 });
  },
  tap(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 700, to: 520, dur: 0.05, type: 'triangle', gain: 0.1, attack: 0.002 });
  },
  cheers(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 2350, dur: 0.35, type: 'sine', gain: 0.07, attack: 0.002 });
    sfx.synth.tone({ freq: 3140, dur: 0.28, type: 'sine', gain: 0.045, attack: 0.002, at: 0.02 });
  },
  /** The ride is over: home (two bells and the doors) or the engine gives up. */
  end(home: boolean): void {
    if (!ok()) return;
    if (home) {
      bell(0);
      bell(0.24);
      hiss(0.5, 0.6);
      return;
    }
    const s = sfx.synth;
    for (let i = 0; i < 5; i++) s.tone({ freq: 96 - i * 11, to: 60 - i * 6, dur: 0.12, type: 'sawtooth', gain: 0.1, at: i * (0.13 + i * 0.025) });
    hiss(1, 0.7);
  },
  tick(): void {
    if (!ok()) return;
    sfx.synth.tone({ freq: 988, dur: 0.05, type: 'triangle', gain: 0.07 });
  },
};
