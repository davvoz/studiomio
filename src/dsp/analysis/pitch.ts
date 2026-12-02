/* Which note a sound is playing: the frequency of its fundamental, found with the McLeod
 * method (MPM, "A smarter way to find pitch", 2005). The normalised square difference function
 * (NSDF) compares the wave with itself shifted by each lag: it is 1 where the shift is a whole
 * period. The first peak close enough to the highest one is the period (not its multiples:
 * no octave errors downward).
 *
 * To stay cheap the search runs on the wave averaged down to about 12 kHz (enough for
 * fundamentals up to MAX_PITCH_HZ); the lag found is then refined on the full-rate wave, around
 * the point found, for precision of a cent. No Web Audio here: it's tested in Node. */

/** The fundamental heard, and how periodic the sound is (0…1: 1 is a pure tone). */
export interface PitchReading {
  readonly freq: number;
  readonly clarity: number;
}

/** The nearest note (MIDI, 60 = C3 as in Live) and how far from it, in cents (−50…+50). */
export interface NoteReading {
  readonly pitch: number;
  readonly cents: number;
}

export const MIN_PITCH_HZ = 30;
export const MAX_PITCH_HZ = 2000;
export const DEFAULT_REFERENCE_HZ = 440;

/** The rate the search runs at (about): the wave is averaged down to it. */
const SEARCH_RATE = 12000;
/** The first peak at least this fraction of the highest is the period. */
const KEY_THRESHOLD = 0.9;
/** Under this the sound isn't periodic enough to have a note (noise, a chord, a drum). */
const MIN_CLARITY = 0.7;
/** Under this RMS level (about −60 dBFS) it's silence. */
const MIN_RMS = 0.001;

interface Peak {
  readonly lag: number;
  readonly value: number;
}

/** The fundamental of `wave` (the most recent samples, at `sampleRate`); null if it's silence or
 *  there's no clear pitch between MIN_PITCH_HZ and MAX_PITCH_HZ. */
export function detectPitch(wave: Float32Array, sampleRate: number): PitchReading | null {
  if (rms(wave) < MIN_RMS) return null;
  const factor = Math.max(1, Math.floor(sampleRate / SEARCH_RATE));
  const rate = sampleRate / factor;
  const small = decimate(wave, factor);
  const maxLag = Math.min(Math.ceil(rate / MIN_PITCH_HZ) + 1, small.length >> 1);
  const peak = choosePeak(keyMaxima(nsdf(small, maxLag), Math.floor(rate / MAX_PITCH_HZ)));
  if (!peak || peak.value < MIN_CLARITY) return null;
  const lag = refine(wave, peak.lag * factor, factor);
  return { freq: sampleRate / lag, clarity: Math.min(1, peak.value) };
}

/** The note nearest to `freq`, with A3 (MIDI 69) tuned to `reference`. */
export function noteOf(freq: number, reference = DEFAULT_REFERENCE_HZ): NoteReading {
  const exact = 69 + 12 * Math.log2(freq / reference);
  const pitch = Math.round(exact);
  return { pitch, cents: (exact - pitch) * 100 };
}

/** The frequency of note `pitch` (MIDI), with A3 tuned to `reference`. */
export const noteFreq = (pitch: number, reference = DEFAULT_REFERENCE_HZ): number => reference * 2 ** ((pitch - 69) / 12);

function rms(x: Float32Array): number {
  let sum = 0;
  for (const v of x) sum += v * v;
  return x.length ? Math.sqrt(sum / x.length) : 0;
}

/** Averages groups of `factor` samples (a rough low-pass and a lower rate). */
function decimate(x: Float32Array, factor: number): Float64Array {
  const out = new Float64Array(Math.floor(x.length / factor));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let k = 0, j = i * factor; k < factor; k++) sum += x[j + k];
    out[i] = sum / factor;
  }
  return out;
}

/** The NSDF at one lag: 2·Σ x[j]·x[j+lag] / Σ (x[j]² + x[j+lag]²). */
function nsdfAt(x: ArrayLike<number>, lag: number): number {
  let r = 0, m = 0;
  for (let j = 0, end = x.length - lag; j < end; j++) {
    const a = x[j], b = x[j + lag];
    r += a * b;
    m += a * a + b * b;
  }
  return m > 0 ? (2 * r) / m : 0;
}

function nsdf(x: Float64Array, maxLag: number): Float64Array {
  const out = new Float64Array(maxLag);
  for (let lag = 0; lag < maxLag; lag++) out[lag] = nsdfAt(x, lag);
  return out;
}

/** The highest point of each positive stretch of `d`, after it first goes below zero; only the
 *  stretches closed before the end (a peak cut by the end isn't known yet), from `minLag` on. */
function keyMaxima(d: Float64Array, minLag: number): Peak[] {
  const peaks: Peak[] = [];
  let lag = 1;
  while (lag < d.length && d[lag] > 0) lag++;
  let best: Peak | null = null;
  for (; lag < d.length; lag++) {
    if (d[lag] > 0) {
      if (!best || d[lag] > best.value) best = { lag: lag + parabola(d[lag - 1], d[lag], d[lag + 1] ?? d[lag]), value: d[lag] };
    } else if (best) {
      if (best.lag >= minLag) peaks.push(best);
      best = null;
    }
  }
  return peaks;
}

/** The first peak at least KEY_THRESHOLD of the highest. */
function choosePeak(peaks: readonly Peak[]): Peak | null {
  const highest = peaks.reduce((m, p) => Math.max(m, p.value), 0);
  return peaks.find(p => p.value >= KEY_THRESHOLD * highest) ?? null;
}

/** The period in samples of the full-rate wave: the best lag within ±`radius` of `approx`,
 *  between samples with a parabola. */
function refine(wave: Float32Array, approx: number, radius: number): number {
  if (radius === 1) return approx;
  const from = Math.max(2, Math.floor(approx - radius)), to = Math.min(wave.length - 2, Math.ceil(approx + radius));
  let bestLag = from, best = -Infinity;
  for (let lag = from; lag <= to; lag++) {
    const v = nsdfAt(wave, lag);
    if (v > best) [best, bestLag] = [v, lag];
  }
  return bestLag + parabola(nsdfAt(wave, bestLag - 1), best, nsdfAt(wave, bestLag + 1));
}

/** Where the top of the parabola through three equally spaced points lies, from the middle one (−0.5…0.5). */
function parabola(a: number, b: number, c: number): number {
  const den = a - 2 * b + c;
  return den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
}
