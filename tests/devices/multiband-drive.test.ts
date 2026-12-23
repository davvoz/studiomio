import { describe, expect, it } from 'vitest';
import { resolveParams } from '../../src/devices/device-type';
import { SHAPE } from '../../src/devices/effects/drive/drive';
import { MULTIBAND_DRIVE } from '../../src/devices/effects/multiband-drive/multiband-drive';
import { MultibandDriveCore } from '../../src/devices/effects/multiband-drive/multiband-drive-core';
import { EFFECT_TYPES } from '../../src/devices/registry';
import { EFFECT_CORES } from '../../src/devices/worklet/cores';
import { itTimed } from '../helpers/timing';

const SR = 48000, BLOCK = 128;

const sine = (freq: number, amp: number, n: number) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / SR));

/** Runs the effect in blocks; returns the left channel. */
function run(params: Record<string, number>, input: Float32Array): Float32Array {
  const core = new MultibandDriveCore(SR);
  core.setParams(resolveParams(MULTIBAND_DRIVE, params));
  const out = new Float32Array(input.length);
  for (let f = 0; f < input.length; f += BLOCK) {
    const n = Math.min(BLOCK, input.length - f), x = input.slice(f, f + n);
    const l = new Float32Array(n), r = new Float32Array(n);
    core.process(x, x, l, r, n);
    out.set(l, f);
  }
  return out;
}

function amplitude(x: Float32Array, freq: number, from: number, n: number): number {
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
const thd = (y: Float32Array, f0: number) =>
  db(Math.hypot(...[2, 3, 4, 5].map(h => amplitude(y, f0 * h, 12000, 24000))) / amplitude(y, f0, 12000, 24000));

describe('Multiband Drive', () => {
  it('is registered, with its engine', () => {
    expect(EFFECT_TYPES.some(t => t.type === 'multibandDrive')).toBe(true);
    expect(EFFECT_CORES.multibandDrive(SR)).toBeInstanceOf(MultibandDriveCore);
  });

  it('with the mix at zero the whole sound passes, at its level', () => {
    for (const freq of [60, 700, 6000]) {
      const y = run({ mix: 0, midDrive: 36, lowDrive: 36, highDrive: 36 }, sine(freq, 0.5, 36000));
      expect(Math.abs(db(amplitude(y, freq, 12000, 24000) / 0.5))).toBeLessThan(0.2);
    }
  });

  it('each band is distorted on its own: the lows stay clean while the mids break', () => {
    const lowsClean = run({ lowShape: SHAPE.soft, lowDrive: 0, midShape: SHAPE.hard, midDrive: 36, xLow: 200 }, sine(50, 0.3, 36000));
    const lowsBroken = run({ lowShape: SHAPE.hard, lowDrive: 30, midShape: SHAPE.hard, midDrive: 36, xLow: 200 }, sine(50, 0.3, 36000));
    expect(thd(lowsClean, 50)).toBeLessThan(-30);
    expect(thd(lowsBroken, 50)).toBeGreaterThan(-20);
    const mids = run({ midShape: SHAPE.hard, midDrive: 30 }, sine(700, 0.3, 36000));
    expect(thd(mids, 700)).toBeGreaterThan(-20);
  });

  it('the makeup: raising a band\'s drive its volume stays close', () => {
    const level = (midDrive: number) => db(amplitude(run({ midShape: SHAPE.hard, midDrive }, sine(700, 0.5, 36000)), 700, 12000, 24000));
    expect(Math.abs(level(30) - level(3))).toBeLessThan(4);
  });

  it('the presets play without exploding and without DC', () => {
    const x = Float32Array.from({ length: 24000 }, (_, i) => Math.sin(i * 0.01) * 0.6 + (i % 400 < 4 ? 0.9 : 0));
    for (const p of MULTIBAND_DRIVE.presets) {
      const y = run(p.params, x);
      expect(y.every(Number.isFinite)).toBe(true);
      expect(Math.max(...y.map(Math.abs))).toBeLessThan(3);
      const mean = y.slice(12000).reduce((s, v) => s + v, 0) / 12000;
      expect(Math.abs(mean)).toBeLessThan(0.02);
    }
  });

  it('in silence it stops and comes out silent', () => {
    const y = run({}, new Float32Array(48000));
    expect(y.every(v => v === 0)).toBe(true);
  });

  itTimed('cost: a stereo track is a small fraction of real time', () => {
    const core = new MultibandDriveCore(SR);
    core.setParams(resolveParams(MULTIBAND_DRIVE, {}));
    const l = new Float32Array(BLOCK), r = new Float32Array(BLOCK), x = sine(220, 0.5, BLOCK);
    for (let i = 0; i < 200; i++) core.process(x, x, l, r, BLOCK);
    const blocks = 2000, t0 = performance.now();
    for (let i = 0; i < blocks; i++) core.process(x, x, l, r, BLOCK);
    const ms = performance.now() - t0, audioMs = (blocks * BLOCK * 1000) / SR;
    console.log(`Multiband Drive 4× stereo: ${(ms / audioMs * 100).toFixed(2)} % of a core`);
    expect(ms / audioMs).toBeLessThan(0.3);
  });
});
