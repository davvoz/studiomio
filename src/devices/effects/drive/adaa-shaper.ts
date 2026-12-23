/* One of the Drive's curves applied with ADAA antialiasing, for one signal: instead of f(u) it
 * gives the curve's average slope between the previous sample and this one,
 * (F(u) − F(u₋₁)) / (u − u₋₁). The Multiband Drive uses one per band and per channel (the Drive
 * keeps its own loop, written inline for speed). */
import { cachedIntegral, SHAPES, type Shape } from './drive-math';

const ADAA_EPS = 1e-5;

export class AdaaShaper {
  private shape: Shape = SHAPES[0];
  private F = cachedIntegral(SHAPES[0]);
  private uPrev = 0;
  private fPrev = 0;

  /** Changes the curve: the previous sample's antiderivative is recomputed with the new one. */
  setShape(shape: Shape): void {
    if (shape === this.shape) return;
    this.shape = shape;
    this.F = cachedIntegral(shape);
    this.fPrev = this.F(this.uPrev);
  }

  /** The curve at `u` (already amplified), antialiased; 0 gives 0. */
  tick(u: number): number {
    const fu = this.F(u), du = u - this.uPrev;
    const y = du > ADAA_EPS || du < -ADAA_EPS ? (fu - this.fPrev) / du : this.shape.fn((u + this.uPrev) * 0.5);
    this.uPrev = u;
    this.fPrev = fu;
    return y;
  }
}
