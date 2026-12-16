/* The live loop of a launched clip, as a DJ uses it: a stretch of the clip (1 beat … 16 bars)
 * repeats until it's let go. It's reckoned on beats since the clip's start ("elapsed"), not on the
 * clip's content, so it works the same across the clip's own loop. The stretch is the block of the
 * clip's grid holding what plays (loop 4 bars at bar 6: bars 5-8), and nothing jumps when it's taken
 * or let go: the loop starts where the music reaches the block's end, and a loop let go goes on
 * from where it is when it next wraps. Let go with "slip", the clip goes back, on the beat nearest to
 * what's heard (at once if that beat has gone by), to where it would be had it never looped. A jump
 * moves the clip (and its loop) by whole beats on that same beat, so it stays in phase. All pure:
 * the session applies the switches. */
import type { Beats } from '../core/music-time';
import type { ClipId } from '../core/id';

const EPS = 1e-9;

/** A live loop: beats [start, start + length) since the clip's start repeat; `anchor` is a clock
 *  moment where a round begins. */
export interface Roll {
  readonly start: Beats;
  readonly length: Beats;
  readonly anchor: number;
}

/** A session clip launched at `origin` (where its start starts). `roll`: its live loop.
 *  `continued`: the program goes on with the clip already playing (a live loop taken or let go),
 *  it isn't a new launch. */
export interface ClipSource {
  readonly kind: 'clip';
  readonly clip: ClipId;
  readonly origin: number;
  readonly roll?: Roll;
  readonly continued?: boolean;
}

/** A switch of a track's program: from `at` on, `source` plays. */
export interface SourceSwitch {
  readonly at: number;
  readonly source: ClipSource;
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/** Where a change asked at `clock` (the moment heard) is made: on the nearest beat, or at `earliest`
 *  (the first moment that can still change) if that beat comes before it. The changes made here
 *  keep the clip in phase, so a press a touch after the downbeat isn't pushed to the next beat. */
const onBeat = (clock: number, earliest: number): number => Math.max(earliest, Math.round(clock));

/** Beats since the clip's start that `src` plays at clock moment `clock`. */
export function elapsedAt(src: ClipSource, clock: number): Beats {
  const r = src.roll;
  return r ? r.start + mod(clock - r.anchor, r.length) : clock - src.origin;
}

/** The first moment after `clock` where `src` jumps back to its loop's start; Infinity without a loop. */
export function nextWrap(src: ClipSource, clock: number): number {
  const r = src.roll;
  return r ? clock + r.length - mod(clock - r.anchor, r.length) : Infinity;
}

/** A loop of `length` beats over the block holding what `src` plays at `clock`: until the music
 *  reaches the block's end (or `src` wraps first) nothing changes. */
export function enterLoop(src: ClipSource, clock: number, length: Beats): SourceSwitch {
  const e = elapsedAt(src, clock);
  const start = Math.floor(e / length + EPS) * length, into = Math.max(0, e - start);
  return {
    at: Math.min(nextWrap(src, clock), clock + length - into),
    source: { kind: 'clip', clip: src.clip, origin: src.origin, roll: { start, length, anchor: clock - into }, continued: true },
  };
}

/** Out of the loop at `clock`. With `slip` back where the clip would be without it, see `onBeat`.
 *  Otherwise on from the loop where it would wrap. Null if `src` isn't looping. */
export function exitLoop(src: ClipSource, clock: number, slip: boolean, earliest = clock): SourceSwitch | null {
  if (!src.roll) return null;
  if (slip) return { at: onBeat(clock, earliest), source: { kind: 'clip', clip: src.clip, origin: src.origin, continued: true } };
  const at = nextWrap(src, clock), reached = elapsedAt(src, clock) + (at - clock);
  return { at, source: { kind: 'clip', clip: src.clip, origin: at - reached, continued: true } };
}

/** `by` beats ahead (back if negative), asked at `clock`, see `onBeat`: a looping clip moves its
 *  loop and stays at the same point of it, the other jumps. Null if it would go before the clip's
 *  start. The clip stays where it would be without the loop: slip comes back there. */
export function jumpBy(src: ClipSource, clock: number, by: Beats, earliest = clock): SourceSwitch | null {
  const at = onBeat(clock, earliest), r = src.roll;
  if (r) return r.start + by < -EPS ? null : { at, source: { ...src, roll: { ...r, start: r.start + by }, continued: true } };
  return elapsedAt(src, at) + by < -EPS ? null : { at, source: { ...src, origin: src.origin - by, continued: true } };
}
