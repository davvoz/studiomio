/* The saturated ladder low-pass: four TPT poles in a row (24 dB/oct) with the resonance's
 * feedback solved without delay and a tanh on the sum that enters the ladder (Zavalishin): the
 * resonance saturates as in the analog ladders, it sings and growls instead of whistling clean.
 * Before the ladder an input stage saturates the sound as hard as the drive asks: the harmonics are
 * born there and the filter and its resonance shape them (driving the loop's own tanh harder would
 * squash the resonance instead).
 *
 * "Acid" mode puts a one-pole high-pass (150 Hz) in the feedback, as the acid basslines' filter does:
 * the resonance stops eating the lows — with the resonance up the sub even grows, the low mids dip
 * and the peak sings above them: the fat, hollow acid sound.
 *
 * The coefficients are computed at the control rate (`set`), the sound sample by sample. */

export const LADDER_MODE = { ladder: 0, acid: 1 } as const;

/** The resonance at maximum, per mode: the ladder self-oscillates, the acid sings just below. */
const MAX_FEEDBACK = [4.1, 3.9] as const;
/** The high-pass in the feedback of the acid mode (Hz). */
const ACID_FEEDBACK_HP = 150;
/** The input gain with the drive at maximum: up to +24 dB into the input stage's saturation. */
const MAX_DRIVE = 15;
/** How much the makeup takes back as the drive rises (the timbre changes more than the volume). */
const MAKEUP_EXPONENT = -0.15;

/** The input stage: the drive pushes the sound into a tanh, from a light warmth to an almost square
 *  wave full of harmonics, with its makeup. A full-scale wave comes out as it does at drive 0 (where
 *  the small signals pass unchanged), less the makeup. */
export class DriveStage {
  private gain = 1;
  private norm = 1;

  /** `drive` 0…1 (squared: the first half of the knob is gentle). */
  set(drive: number): void {
    const d = Math.max(0, Math.min(1, drive));
    this.gain = 1 + d * d * MAX_DRIVE;
    this.norm = (Math.pow(this.gain, MAKEUP_EXPONENT) * Math.tanh(1)) / Math.tanh(this.gain);
  }

  process(x: number): number {
    return Math.tanh(x * this.gain) * this.norm;
  }
}

export class Ladder {
  private readonly s = new Float64Array(4);
  /** The state of the low-pass whose complement is the feedback's high-pass. */
  private hp = 0;
  private G = 0;
  private readonly hpG: number;
  private k = 0;
  private mode: number = LADDER_MODE.ladder;
  private readonly drive = new DriveStage();

  constructor(private readonly sampleRate: number) {
    const g = Math.tan((Math.PI * ACID_FEEDBACK_HP) / sampleRate);
    this.hpG = g / (1 + g);
  }

  /** `resonance` and `drive` 0…1, `mode` in LADDER_MODE. */
  set(cutoff: number, resonance: number, mode: number, drive: number): void {
    const fc = Math.max(10, Math.min(cutoff, this.sampleRate * 0.45));
    const g = Math.tan((Math.PI * fc) / this.sampleRate);
    this.G = g / (1 + g);
    this.mode = mode === LADDER_MODE.acid ? LADDER_MODE.acid : LADDER_MODE.ladder;
    this.k = MAX_FEEDBACK[this.mode] * Math.max(0, Math.min(1, resonance));
    this.drive.set(drive);
  }

  process(x: number): number {
    const { G, k, s } = this;
    // each pole gives y = G·u + (1 − G)·s: the fourth's output is G⁴·u + S, with S from the states
    const S = (((G * s[0] + s[1]) * G + s[2]) * G + s[3]) * (1 - G);
    // u = input − k·feedback, solved; in acid mode the feedback is the output's high-pass, H·(y4 − hp)
    const G4 = G * G * G * G, acid = this.mode === LADDER_MODE.acid;
    const H = acid ? 1 - this.hpG : 1, hp = acid ? this.hp : 0;
    let u = Math.tanh((this.drive.process(x) - k * H * (S - hp)) / (1 + k * H * G4));
    for (let j = 0; j < 4; j++) {
      const v = (u - s[j]) * G;
      const y = v + s[j];
      s[j] = y + v;
      u = y;
    }
    const v = (u - this.hp) * this.hpG;
    this.hp += 2 * v;
    // a slightly stronger output compensates the lows lost with the resonance (after the loop: the
    // resonance doesn't push the input deeper into the saturation, which would squash its peak)
    return u * (1 + k * 0.5);
  }

  reset(): void {
    this.s.fill(0);
    this.hp = 0;
  }
}
