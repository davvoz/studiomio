/* The Multiband Drive's sound. For each channel, at 4× the sample rate:
 *
 *   input → three LR4 bands ─ lows  × drive → curve (ADAA) × makeup × level ─┐
 *                           ─ mids  × drive → curve (ADAA) × makeup × level ─┼─ sum → DC removal → tone ─┐
 *                           ─ highs × drive → curve (ADAA) × makeup × level ─┘                          │
 *             the three bands summed back (an allpass: the dry in phase) ──────────────── mix ──────────┘ → output
 *
 * The gains glide along each block towards the knobs (no steps). After half a second of input
 * silence it stops computing. Runs in the AudioWorklet; no Web Audio here, so it's also tested
 * in Node. */
import { dbToGain, isSilentBlock, type EffectCore } from '../../dsp/core';
import { Oversampler } from '../../dsp/oversampler';
import { ThreeBands } from '../../dsp/three-bands';
import { Tpt } from '../../dsp/tpt';
import { AdaaShaper } from '../drive/adaa-shaper';
import { autoGain, SHAPES } from '../drive/drive-math';
import { BANDS } from './multiband-drive';

const FACTOR = 4;
const BUTTERWORTH_Q = Math.SQRT1_2;
const DC_HZ = 8;
/** Time with which the gains follow the knobs. */
const SMOOTH = 0.02;
const IDLE_AFTER = 0.5;
/** The gliding values: the three drives, the three gains after the curve, mix, output. */
const DRIVE = 0, WET = 3, MIX = 6, OUTPUT = 7, VALUES = 8;

class Channel {
  readonly os = new Oversampler(FACTOR);
  readonly bands = new ThreeBands();
  readonly shapers = BANDS.map(() => new AdaaShaper());
  readonly tone = new Tpt();
  dcX = 0;
  dcY = 0;
}

export class MultibandDriveCore implements EffectCore {
  private readonly channels = [new Channel(), new Channel()];
  private readonly target = new Float64Array(VALUES);
  /** Where the values got to at the end of the last block. */
  private readonly current = new Float64Array(VALUES);
  /** This block's ramp: the start and the step per (oversampled) sample. */
  private readonly start = new Float64Array(VALUES);
  private readonly step = new Float64Array(VALUES);
  private readonly value = new Float64Array(VALUES);
  private readonly dcR: number;
  private fresh = true;
  private silent = 0;

  constructor(private readonly sampleRate: number) {
    this.dcR = Math.exp((-2 * Math.PI * DC_HZ) / (sampleRate * FACTOR));
    this.setParams({});
  }

  /** The effect's delay in samples (from the oversampling). */
  get latency(): number {
    return this.channels[0].os.latency;
  }

  setParams(p: Readonly<Record<string, number>>): void {
    const v = (id: string, fallback: number) => p[id] ?? fallback;
    const rate = this.sampleRate * FACTOR;
    const xLow = v('xLow', 160), xHigh = Math.max(xLow * 2, v('xHigh', 2500));
    BANDS.forEach((id, b) => {
      const shape = v(`${id}Shape`, 0), drive = dbToGain(v(`${id}Drive`, 0));
      for (const c of this.channels) c.shapers[b].setShape(SHAPES[shape] ?? SHAPES[0]);
      this.target[DRIVE + b] = drive;
      this.target[WET + b] = autoGain({ shape, drive, bias: 0 }) * dbToGain(v(`${id}Level`, 0));
    });
    this.target[MIX] = v('mix', 100) / 100;
    this.target[OUTPUT] = dbToGain(v('output', 0));
    for (const c of this.channels) {
      c.bands.set(xLow, xHigh, rate);
      c.tone.set(v('tone', 14000), BUTTERWORTH_Q, rate);
    }
    if (this.fresh) this.current.set(this.target);
  }

  setTempo(): void {
    // Intentionally no-op: the multiband drive has no tempo-dependent parameters.
  }

  process(inL: Float32Array, inR: Float32Array, outL: Float32Array, outR: Float32Array, n: number): void {
    this.fresh = false;
    if (isSilentBlock(inL, n) && isSilentBlock(inR, n)) this.silent += n;
    else this.silent = 0;
    if (this.silent > IDLE_AFTER * this.sampleRate) {
      outL.fill(0, 0, n);
      outR.fill(0, 0, n);
      return;
    }
    const k = 1 - Math.exp(-n / (SMOOTH * this.sampleRate)), m = n * FACTOR;
    const { current, target, start, step } = this;
    for (let j = 0; j < VALUES; j++) {
      start[j] = current[j];
      current[j] += (target[j] - current[j]) * k;
      step[j] = (current[j] - start[j]) / m;
    }
    this.run(this.channels[0], inL, outL, n);
    this.run(this.channels[1], inR, outR, n);
  }

  private run(ch: Channel, input: Float32Array, output: Float32Array, n: number): void {
    const up = ch.os.up(input, n), m = n * FACTOR;
    const { bands, shapers, tone } = ch, band = bands.out;
    const [low, mid, high] = shapers;
    const { value, step, dcR } = this;
    value.set(this.start);
    let { dcX, dcY } = ch;
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < VALUES; j++) value[j] += step[j];
      bands.split(up[i]);
      const dry = band[0] + band[1] + band[2];
      const y = low.tick(band[0] * value[DRIVE]) * value[WET]
        + mid.tick(band[1] * value[DRIVE + 1]) * value[WET + 1]
        + high.tick(band[2] * value[DRIVE + 2]) * value[WET + 2];
      const dc = y - dcX + dcR * dcY;
      dcX = y;
      dcY = dc;
      tone.tick(dc);
      up[i] = (dry + (tone.low - dry) * value[MIX]) * value[OUTPUT];
    }
    ch.dcX = dcX;
    ch.dcY = Math.abs(dcY) < 1e-20 ? 0 : dcY;
    ch.os.down(up, output, n);
  }
}
