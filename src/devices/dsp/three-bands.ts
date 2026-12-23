/* Three bands of one channel with Linkwitz-Riley crossovers (4th order): lows, mids, highs.
 *
 *   input → LR4 crossover at xLow → lows ─ allpass at xHigh (to stay in phase) → out[0]
 *                                → rest → LR4 crossover at xHigh → mids      → out[1]
 *                                                                → highs     → out[2]
 *
 * Summed back, the three bands are an allpass: the whole sound, without holes around the cuts.
 * The Multiband and the Multiband Drive use it. */
import { Tpt } from './tpt';

const BUTTERWORTH_Q = Math.SQRT1_2;

/** A fourth-order Linkwitz-Riley crossover: two Butterworths in series. */
class Crossover {
  private readonly a = new Tpt();
  private readonly lo = new Tpt();
  private readonly hi = new Tpt();
  low = 0;
  high = 0;

  set(freq: number, sampleRate: number): void {
    for (const f of [this.a, this.lo, this.hi]) f.set(freq, BUTTERWORTH_Q, sampleRate);
  }

  tick(x: number): void {
    this.a.tick(x);
    this.lo.tick(this.a.low);
    this.hi.tick(this.a.high);
    this.low = this.lo.low;
    this.high = this.hi.high;
  }
}

/** The three bands of a channel. */
export class ThreeBands {
  private readonly first = new Crossover();
  private readonly second = new Crossover();
  /** The lows' allpass: the same crossover as the second cut, summed back. */
  private readonly lowAllpass = new Crossover();
  readonly out = new Float64Array(3);

  set(xLow: number, xHigh: number, sampleRate: number): void {
    this.first.set(xLow, sampleRate);
    this.second.set(xHigh, sampleRate);
    this.lowAllpass.set(xHigh, sampleRate);
  }

  split(x: number): void {
    this.first.tick(x);
    this.second.tick(this.first.high);
    this.lowAllpass.tick(this.first.low);
    this.out[0] = this.lowAllpass.low + this.lowAllpass.high;
    this.out[1] = this.second.low;
    this.out[2] = this.second.high;
  }
}
