import { describe, expect, it } from 'vitest';
import { detectPitch, noteFreq, noteOf } from '../../src/dsp/analysis/pitch';

const SR = 48000;
/** As many samples as the analyser gives the Tuner. */
const N = 8192;

const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

/** A sound of `freq` with `harmonics` (amplitudes of the 1st, 2nd, ...). */
function tone(freq: number, harmonics: readonly number[] = [1], sampleRate = SR, gain = 0.5): Float32Array {
  return Float32Array.from({ length: N }, (_, i) =>
    gain * harmonics.reduce((s, a, h) => s + a * Math.sin((2 * Math.PI * freq * (h + 1) * i) / sampleRate + h), 0));
}

/** A sawtooth (every harmonic, falling as 1/n): the bass of an analog synth. */
const saw = (freq: number, sampleRate = SR) => tone(freq, Array.from({ length: 30 }, (_, h) => 1 / (h + 1)), sampleRate, 0.3);

/** Repeatable white noise. */
function noise(): Float32Array {
  let s = 12345;
  return Float32Array.from({ length: N }, () => {
    s = (s * 1103515245 + 12345) >>> 0;
    return (s / 2 ** 32) * 2 - 1;
  });
}

describe('detectPitch', () => {
  it.each([41.2, 55, 110, 220, 261.63, 440, 880, 1318.5])('finds a %f Hz sine within 2 cents', f => {
    const r = detectPitch(tone(f), SR);
    expect(r).not.toBeNull();
    expect(Math.abs(cents(r!.freq, f))).toBeLessThan(2);
    expect(r!.clarity).toBeGreaterThan(0.95);
  });

  it.each([36.7, 55, 98, 146.8, 440])('finds the fundamental of a %f Hz sawtooth, not an octave', f => {
    const r = detectPitch(saw(f), SR);
    expect(Math.abs(cents(r!.freq, f))).toBeLessThan(3);
  });

  it('finds the fundamental when it is weaker than its harmonics', () => {
    const r = detectPitch(tone(110, [0.3, 1, 0.6, 0.4]), SR);
    expect(Math.abs(cents(r!.freq, 110))).toBeLessThan(3);
  });

  it('works at 44.1 kHz too', () => {
    const r = detectPitch(saw(73.4, 44100), 44100);
    expect(Math.abs(cents(r!.freq, 73.4))).toBeLessThan(3);
  });

  it('says nothing for silence or noise', () => {
    expect(detectPitch(new Float32Array(N), SR)).toBeNull();
    expect(detectPitch(tone(440, [1], SR, 0.0005), SR)).toBeNull();
    expect(detectPitch(noise(), SR)).toBeNull();
  });
});

describe('notes', () => {
  it('names the nearest note and the cents off, with A3 = 69 at the reference', () => {
    expect(noteOf(440)).toEqual({ pitch: 69, cents: 0 });
    const flat = noteOf(261.63 * 2 ** (-20 / 1200));
    expect(flat.pitch).toBe(60);
    expect(flat.cents).toBeCloseTo(-20, 0);
    expect(noteOf(432, 432).pitch).toBe(69);
    expect(noteOf(440, 432).cents).toBeCloseTo(cents(440, 432), 6);
  });

  it('a note sharp by more than half a semitone is the next one, flat', () => {
    const r = noteOf(440 * 2 ** (60 / 1200));
    expect(r.pitch).toBe(70);
    expect(r.cents).toBeCloseTo(-40, 6);
  });

  it('noteFreq is the inverse of noteOf', () => {
    for (const p of [24, 45, 60, 69, 100]) expect(noteOf(noteFreq(p, 442), 442).pitch).toBe(p);
    expect(noteFreq(57)).toBeCloseTo(220, 9);
  });
});
