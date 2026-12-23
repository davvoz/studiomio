import { describe, expect, it } from 'vitest';
import { Ladder, LADDER_MODE } from '../../src/devices/dsp/ladder';
import { Svf } from '../../src/devices/dsp/svf';
import { AnalogFilter } from '../../src/devices/instruments/analog/analog-filter';
import { FILTER_TYPE } from '../../src/devices/instruments/analog/analog';

const SR = 48000;

const sine = (freq: number, amp: number, n: number) => Float64Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / SR));

/** Amplitude of the component at `freq` in x[from…] (Hann window, n samples). */
function amplitude(x: ArrayLike<number>, freq: number, from: number, n: number): number {
  let re = 0, im = 0, wsum = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)), a = (2 * Math.PI * freq * (from + i)) / SR;
    re += w * x[from + i] * Math.cos(a);
    im += w * x[from + i] * Math.sin(a);
    wsum += w;
  }
  return (2 * Math.hypot(re, im)) / wsum;
}

const db = (a: number) => 20 * Math.log10(Math.max(1e-12, a));

/** The ladder on `x`, with fixed settings. */
function ladder(x: Float64Array, cutoff: number, resonance: number, mode: number, drive = 0): Float64Array {
  const f = new Ladder(SR);
  f.set(cutoff, resonance, mode, drive);
  return x.map(v => f.process(v));
}

/** How much `freq` (amplitude 0.1, almost linear) comes out of the ladder, in dB. */
const response = (freq: number, cutoff: number, resonance: number, mode: number) =>
  db(amplitude(ladder(sine(freq, 0.1, 24000), cutoff, resonance, mode), freq, 12000, 12000) / 0.1);

describe('saturated ladder', () => {
  it('a 24 dB low-pass: the lows pass, two octaves above the cutoff almost 48 dB less', () => {
    const pass = response(100, 1000, 0, LADDER_MODE.ladder), stop = response(4000, 1000, 0, LADDER_MODE.ladder);
    expect(Math.abs(pass)).toBeLessThan(1);
    expect(pass - stop).toBeGreaterThan(40);
  });

  it('the resonance raises a peak at the cutoff', () => {
    for (const mode of [LADDER_MODE.ladder, LADDER_MODE.acid]) {
      expect(response(1000, 1000, 0.9, mode) - response(1000, 1000, 0, mode)).toBeGreaterThan(12);
    }
  });

  it('acid mode: with the resonance up the lows stay, the plain ladder loses them', () => {
    const plain = response(80, 1000, 0.9, LADDER_MODE.ladder), acid = response(80, 1000, 0.9, LADDER_MODE.acid);
    expect(acid - plain).toBeGreaterThan(3);
    expect(Math.abs(acid)).toBeLessThan(1.5);
  });

  it('the drive saturates the input: harmonics are born, the level grows little', () => {
    const x = sine(110, 0.5, 48000);
    const thd = (y: Float64Array) => db(Math.hypot(...[3, 5, 7].map(h => amplitude(y, 110 * h, 24000, 24000))) / amplitude(y, 110, 24000, 24000));
    const clean = ladder(x, 5000, 0.3, LADDER_MODE.ladder, 0), driven = ladder(x, 5000, 0.3, LADDER_MODE.ladder, 1);
    expect(thd(driven) - thd(clean)).toBeGreaterThan(15);
    const level = (y: Float64Array) => db(amplitude(y, 110, 24000, 24000));
    expect(Math.abs(level(driven) - level(clean))).toBeLessThan(6);
  });

  it('stays bounded with everything at maximum and the cutoff sweeping fast', () => {
    for (const mode of [LADDER_MODE.ladder, LADDER_MODE.acid]) {
      const f = new Ladder(SR);
      let peak = 0;
      for (let i = 0; i < SR; i++) {
        if (i % 16 === 0) f.set(40 * Math.pow(2, 9 * (0.5 + 0.5 * Math.sin(i / 2000))), 1, mode, 1);
        const y = f.process(i % 120 < 60 ? 1 : -1);
        expect(Number.isFinite(y)).toBe(true);
        peak = Math.max(peak, Math.abs(y));
      }
      expect(peak).toBeLessThan(3);
    }
  });
});

describe('Analog filter', () => {
  it('the state-variable at drive 0 is exactly the filter it always was', () => {
    const x = sine(220, 0.8, 4000).map((v, i) => v + (i % 50 < 25 ? 0.2 : -0.2));
    for (const type of [FILTER_TYPE.lowPass, FILTER_TYPE.bandPass, FILTER_TYPE.highPass]) {
      const a = new AnalogFilter(SR), b = new Svf(SR);
      a.set(900, 0.7, type, 0);
      b.set(900, 0.7, type);
      for (const v of x) expect(a.process(v)).toBe(b.process(v));
    }
  });

  it('the ladder types use the ladder, in their mode', () => {
    const x = sine(80, 0.1, 24000);
    const run = (type: number) => {
      const f = new AnalogFilter(SR);
      f.set(1000, 0.9, type, 0);
      return db(amplitude(x.map(v => f.process(v)), 80, 12000, 12000) / 0.1);
    };
    expect(run(FILTER_TYPE.ladder)).toBeCloseTo(response(80, 1000, 0.9, LADDER_MODE.ladder), 6);
    expect(run(FILTER_TYPE.acid)).toBeCloseTo(response(80, 1000, 0.9, LADDER_MODE.acid), 6);
  });
});
