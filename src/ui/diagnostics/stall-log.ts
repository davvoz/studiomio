/* Diagnostics: the moments the app stood still. Two clocks are watched: a timer (stops
 * when the interface's thread is busy) and the screen's frames (stop also when only the drawing
 * is stuck). A gap over the threshold is a stall: "ui" if the timer stopped too, "screen" if only
 * the frames did. Each one keeps the last memory reading taken before it. All pure: the meter
 * feeds it the times. */

/** Memory in MB; null where it can't be read (the browser has no system figures). */
export interface MemoryReading {
  readonly freeMB: number | null;
  readonly totalMB: number | null;
  readonly appMB: number | null;
  readonly heapMB: number | null;
}

export type StallKind = 'ui' | 'screen';

export interface Stall {
  readonly kind: StallKind;
  /** performance.now() where it began and ended. */
  readonly start: number;
  readonly end: number;
  /** The last reading before it began (nothing is read while it lasts). */
  readonly before: MemoryReading | null;
}

export const stallMs = (s: Stall): number => s.end - s.start;

export class StallLog {
  private tickAt: number | null = null;
  private frameAt: number | null = null;
  private maxTick = 0;
  private maxFrame = 0;
  private reading: MemoryReading | null = null;
  private readonly list: Stall[] = [];

  constructor(private readonly thresholdMs = 300, private readonly keep = 8) {}

  /** The stalls, the latest last. */
  get stalls(): readonly Stall[] {
    return this.list;
  }

  /** A timer tick at `now`; returns the stall it closes, if any. */
  tick(now: number): Stall | null {
    const gap = this.gap(this.tickAt, now);
    this.tickAt = now;
    this.maxTick = Math.max(this.maxTick, gap);
    return gap > this.thresholdMs ? this.add({ kind: 'ui', start: now - gap, end: now, before: this.reading }) : null;
  }

  /** A frame drawn at `now`; returns the stall it closes, if any. */
  frame(now: number): Stall | null {
    const gap = this.gap(this.frameAt, now);
    this.frameAt = now;
    this.maxFrame = Math.max(this.maxFrame, gap);
    return gap > this.thresholdMs ? this.add({ kind: 'screen', start: now - gap, end: now, before: this.reading }) : null;
  }

  memory(reading: MemoryReading): void {
    this.reading = reading;
  }

  /** The window was hidden: the clocks slow down on purpose, start again. */
  restart(): void {
    this.tickAt = this.frameAt = null;
  }

  /** The longest timer and frame gaps since the last call (what the meter shows). */
  takeMax(): { readonly tick: number; readonly frame: number } {
    const max = { tick: this.maxTick, frame: this.maxFrame };
    this.maxTick = this.maxFrame = 0;
    return max;
  }

  private gap(last: number | null, now: number): number {
    return last === null ? 0 : now - last;
  }

  /** One stall per stand-still: a timer and a frame gap over the same time are the same stall,
   *  "ui" (the thread stopped, so the frames did too), as long as the longer. */
  private add(stall: Stall): Stall {
    const i = this.list.findIndex(s => s.start < stall.end && stall.start < s.end);
    if (i < 0) {
      this.list.push(stall);
      if (this.list.length > this.keep) this.list.shift();
      return stall;
    }
    const old = this.list[i];
    const merged: Stall = {
      kind: old.kind === 'ui' || stall.kind === 'ui' ? 'ui' : 'screen',
      start: Math.min(old.start, stall.start), end: Math.max(old.end, stall.end), before: old.before ?? stall.before,
    };
    this.list[i] = merged;
    return merged;
  }
}
