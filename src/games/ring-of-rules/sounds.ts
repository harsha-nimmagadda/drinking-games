/** Tavern sounds, all synthesised: cards on oak, ale, pewter, a knife in wood and a candle going out. */
import { sfx } from '../../shell/sfx';

const ok = () => !sfx.muted && sfx.synth.ready;

/** A dull pewter knock: inharmonic partials that die quickly. */
function pewter(at: number, gain: number): void {
  [410, 1130, 1790, 2570].forEach((f, i) => sfx.synth.tone({ freq: f, to: f * 0.985, dur: 0.22 - i * 0.04, type: i ? 'sine' : 'triangle', gain: gain / (i + 1), at, attack: 0.002 }));
  sfx.synth.noise({ dur: 0.03, gain: gain * 0.8, freq: 1500, to: 700, q: 1, at });
}

/** Knuckles or a card edge on oak. */
function oak(at: number, gain: number): void {
  sfx.synth.tone({ freq: 175, to: 72, dur: 0.1, type: 'triangle', gain, at, attack: 0.002 });
  sfx.synth.noise({ dur: 0.04, gain: gain * 0.5, freq: 620, to: 260, q: 1.2, at });
}

function glug(at: number, sec: number, low: number, high: number): void {
  const n = Math.round(sec * 13);
  for (let i = 0; i < n; i++) {
    const f = low + ((high - low) * i) / n;
    sfx.synth.tone({ freq: f, to: f * 1.35, dur: 0.07, type: 'sine', gain: 0.1, at: at + (i / n) * sec + (i % 3) * 0.008 });
  }
  sfx.synth.noise({ dur: sec, gain: 0.05, freq: 900, to: 1900, q: 0.7, at });
}

export const sounds = {
  /** A finger moves to another card. */
  touch(): void {
    if (ok()) sfx.synth.noise({ dur: 0.025, gain: 0.06, freq: 3400, to: 2600, q: 1.6 });
  },
  /** The card slides out over the wood, turns and lands. */
  pull(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.2, gain: 0.1, freq: 1400, to: 3000, q: 0.8 });
    sfx.synth.noise({ dur: 0.05, gain: 0.14, freq: 3800, to: 2600, q: 1.3, at: 0.26 });
    oak(0.46, 0.26);
  },
  /** A king pours: the fuller the Cup, the higher the note. */
  pour(kings: number): void {
    if (!ok()) return;
    glug(0.55, 0.8, 240 + kings * 60, 330 + kings * 80);
  },
  /** Fourth king: a low bell, the candles go out, the ale runs over. */
  fourth(): void {
    if (!ok()) return;
    const s = sfx.synth;
    for (const [f, g] of [[98, 0.24], [196, 0.12], [233, 0.09], [466, 0.04]] as const) s.tone({ freq: f, to: f * 0.99, dur: 2.2, type: 'sine', gain: g, at: 0.5, attack: 0.01 });
    s.noise({ dur: 0.5, gain: 0.14, freq: 900, to: 160, q: 0.6, at: 0.75 });
    glug(1.1, 1.2, 280, 720);
  },
  /** Somebody has to drink: a tankard is set down hard in front of them. */
  yours(): void {
    if (!ok()) return;
    oak(0, 0.28);
    pewter(0.01, 0.09);
  },
  /** Everybody drinks: tankards together. */
  cheers(): void {
    if (!ok()) return;
    pewter(0, 0.14);
    pewter(0.07, 0.1);
    oak(0.32, 0.18);
  },
  /** A mate, a boss or a quiz master: a token is pushed across the table. */
  token(): void {
    if (!ok()) return;
    sfx.synth.noise({ dur: 0.12, gain: 0.06, freq: 1100, to: 1800, q: 0.9 });
    pewter(0.13, 0.08);
  },
  /** A knife cuts a new rule into the board. */
  carve(): void {
    if (!ok()) return;
    for (let i = 0; i < 5; i++) sfx.synth.noise({ dur: 0.07, gain: 0.13 - i * 0.01, freq: 1300 + (i % 2) * 500, to: 700, q: 1.5, at: i * 0.11 });
    oak(0.6, 0.2);
  },
  water(): void {
    if (ok()) glug(0, 0.25, 480, 700);
  },
  /** The game is over: the empty Cup rolls to a stop. */
  empty(): void {
    if (!ok()) return;
    [0, 0.2, 0.36, 0.48, 0.57, 0.64].forEach((at, i) => pewter(at, 0.13 - i * 0.018));
  },
};
