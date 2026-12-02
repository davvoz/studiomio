/* Geometry of the Spectrum's graph: frequency across (logarithmic, 20 Hz – 20 kHz, as in the EQ),
 * level up and down, 0 dB at the top and `range` dB visible under it. The tilt raises the highs
 * and lowers the lows around 1 kHz (dB per octave), so a mix looks almost flat. */
import { EqScale, type FreqAxis } from '../eq/eq-scale';

/** Margins above (room for the 0 dB line) and below (the frequency labels), in pixels. */
const PAD_TOP = 4, PAD_BOTTOM = 14;
const TILT_PIVOT_HZ = 1000;

export class SpectrumScale implements FreqAxis {
  private readonly freq: EqScale;

  constructor(readonly width: number, readonly height: number, readonly range: number, readonly tilt: number) {
    this.freq = new EqScale(width, height);
  }

  freqToX(freq: number): number {
    return this.freq.freqToX(freq);
  }

  xToFreq(x: number): number {
    return this.freq.xToFreq(x);
  }

  /** y of a grid line of `db` (0 at the top, −range at the bottom). */
  dbToY(db: number): number {
    return PAD_TOP + (-db / this.range) * (this.height - PAD_TOP - PAD_BOTTOM);
  }

  /** y of a level heard at `freq`, with the tilt. */
  levelToY(db: number, freq: number): number {
    return this.dbToY(db + this.tilt * Math.log2(freq / TILT_PIVOT_HZ));
  }

  /** The level (before the tilt) the bottom of the graph stands for at `freq`. */
  floorAt(freq: number): number {
    return -this.range - this.tilt * Math.log2(freq / TILT_PIVOT_HZ);
  }
}

/** The level of `bins` (dB per FFT band, as the AnalyserNode gives them) at `freq`, between the bands. */
export function levelAt(bins: Float32Array, sampleRate: number, freq: number): number {
  const at = Math.max(0, Math.min(bins.length - 1.001, (freq * 2 * bins.length) / sampleRate));
  const i = Math.floor(at), f = at - i;
  return bins[i] + (bins[i + 1] - bins[i]) * f;
}
