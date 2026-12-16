/* The session in the engine: for each track, what it plays and since when, on the transport's
 * continuous clock (beats flowing without ever jumping, even when the timeline goes back
 * to the start of the loop). A track follows the arrangement until a clip is launched on it;
 * from there it plays the clip (or nothing, if it's stopped) until it goes back to the arrangement.
 * Stopping the transport the playing clips are remembered, and restart with play.
 * It's playback state, not project state: it isn't saved and can't be undone. */
import type { ClipId, TrackId } from '../core/id';
import type { Clip } from '../model/clip';
import type { Track } from '../model/track';
import { elapsedAt, enterLoop, exitLoop, jumpBy, type ClipSource, type SourceSwitch } from './live-loop';

/** What a track plays in a stretch of the clock: its timeline, or a session clip
 *  launched at instant `origin` (see ClipSource). */
export type ProgramSource = { readonly kind: 'arrangement' } | ClipSource;

/** A stretch of a track's schedule: `source` plays in [from, until). */
export interface Program {
  readonly source: ProgramSource;
  readonly from: number;
  readonly until: number;
}

const ARRANGEMENT: ProgramSource = { kind: 'arrangement' };
const ALWAYS_ARRANGEMENT: readonly Program[] = [{ source: ARRANGEMENT, from: -Infinity, until: Infinity }];

/** A track's state to show in the session. */
export interface TrackSessionState {
  /** The playing clip: slot, and for how many beats (since its start; in a live loop, where
   *  the loop is). `loop`: its live loop, as it will be once the queued change is heard. */
  readonly playing: { readonly slot: number; readonly elapsed: number; readonly loop?: LiveLoop } | null;
  /** What will happen at the next boundary: another clip, the stop or the return to the arrangement. */
  readonly queued: { readonly slot: number } | 'stop' | 'arrangement' | null;
  /** The track plays its timeline (it wasn't taken by the session). */
  readonly followsArrangement: boolean;
}

/** A live loop as the interface shows it: beats [start, start + length) since the clip's start. */
export interface LiveLoop {
  readonly start: number;
  readonly length: number;
}

/** A program that goes on with the clip already playing (a live loop taken or let go). */
const carried = (p: Program): boolean => p.source.kind === 'clip' && p.source.continued === true;

/** A track's schedule: stretches in order, not overlapping. */
export class TrackSchedule {
  private list: readonly Program[] = ALWAYS_ARRANGEMENT;
  /** The clip that was playing when the transport stopped: it will restart with play. */
  private paused: ClipId | null = null;

  get programs(): readonly Program[] {
    return this.list;
  }

  /** From `at` on `source` plays (nothing if null): what was playing closes at `at`, what
   *  was queued after `at` is cancelled. */
  switchAt(at: number, source: ProgramSource | null): void {
    this.paused = null;
    const kept = this.list.filter(p => p.from < at).map(p => (p.until > at ? { ...p, until: at } : p));
    this.list = source ? [...kept, { source, from: at, until: Infinity }] : kept;
  }

  at(clock: number): Program | undefined {
    return this.list.find(p => p.from <= clock && clock < p.until);
  }

  /** The first stretch starting after `clock` (queued). */
  after(clock: number): Program | undefined {
    return this.list.find(p => p.from > clock);
  }

  /** The clip playing at `clock` changes as `change` says (a live loop taken, resized, moved or let
   *  go, a jump), with nothing else queued after it; returns where the change is heard, null if
   *  nothing changes. `change` gets the clip's source as it will be once the changes already queued
   *  are heard: each is right from the moment it was asked, so from `clock` too. The switch comes no
   *  later than a change already queued: that one was already cut there. */
  carry(clock: number, change: (src: ClipSource) => SourceSwitch | null): number | null {
    const now = this.at(clock);
    if (now?.source.kind !== 'clip') return null;
    const pending = this.list.filter(p => p.from > clock);
    const last = pending.at(-1) ?? now;
    if (pending.some(p => !carried(p)) || last.until !== Infinity || last.source.kind !== 'clip') return null;
    const first = pending[0]?.from ?? Infinity;
    const sw = change(last.source);
    if (!sw) return null;
    const at = Math.min(sw.at, first);
    this.switchAt(at, sw.source);
    return at;
  }

  /** Forgets the stretches finished before `clock`. */
  prune(clock: number): void {
    if (this.list.some(p => p.until <= clock)) this.list = this.list.filter(p => p.until > clock);
  }

  /** Transport stopped: the clips stop and what was queued is cancelled. A track that
   *  followed the arrangement keeps following it; one taken by the session goes silent, and if it was playing
   *  clip `resume` restarts it from the start at the next play (as in Live). The clock
   *  will restart from the top. */
  reset(clock: number, resume: ClipId | null): void {
    this.list = this.at(clock)?.source.kind === 'arrangement' ? ALWAYS_ARRANGEMENT : [];
    this.paused = resume;
  }

  /** The transport restarts at instant `clock`: the clip remembered at the stop plays from there. */
  start(clock: number): void {
    if (this.paused) this.list = [{ source: { kind: 'clip', clip: this.paused, origin: clock }, from: clock, until: Infinity }];
    this.paused = null;
  }

  /** With the transport stopped: the remembered clip won't restart. */
  forget(): void {
    this.paused = null;
  }

  get hasPaused(): boolean {
    return this.paused !== null;
  }
}

export class Session {
  private readonly tracks = new Map<TrackId, TrackSchedule>();

  /** The track's schedule (at the start: it follows the arrangement). */
  schedule(track: TrackId): TrackSchedule {
    let s = this.tracks.get(track);
    if (!s) {
      s = new TrackSchedule();
      this.tracks.set(track, s);
    }
    return s;
  }

  programs(track: TrackId): readonly Program[] {
    return this.tracks.get(track)?.programs ?? ALWAYS_ARRANGEMENT;
  }

  launch(track: TrackId, clip: ClipId, at: number): void {
    this.schedule(track).switchAt(at, { kind: 'clip', clip, origin: at });
  }

  stop(track: TrackId, at: number): void {
    this.schedule(track).switchAt(at, null);
  }

  /** The live loop of the clip the track plays at `clock`: `length` beats (see live-loop), or out of
   *  it with null (`slip`: back where the clip would be, not before `earliest`). Returns where it's
   *  heard, null if nothing changes. */
  liveLoop(track: TrackId, clock: number, length: number | null, slip = false, earliest = clock): number | null {
    return this.tracks.get(track)?.carry(clock, src => (length === null ? exitLoop(src, clock, slip, earliest) : enterLoop(src, clock, length))) ?? null;
  }

  /** The clip the track plays at `clock` jumps `by` beats (back if negative), its live loop with
   *  it; see live-loop. Returns where it's heard, null if nothing changes. */
  liveJump(track: TrackId, clock: number, by: number, earliest = clock): number | null {
    return this.tracks.get(track)?.carry(clock, src => jumpBy(src, clock, by, earliest)) ?? null;
  }

  /** The tracks taken by the session go back to their timeline from `at`; returns which. */
  backToArrangement(at: number): TrackId[] {
    const moved: TrackId[] = [];
    for (const [id, s] of this.tracks) {
      const now = s.at(at), next = s.after(at);
      if (now?.source.kind === 'arrangement' && !next) continue;
      s.switchAt(at, ARRANGEMENT);
      moved.push(id);
    }
    return moved;
  }

  /** The tracks that, once the queued changes are done, won't follow their timeline. */
  get taken(): ReadonlySet<TrackId> {
    return new Set([...this.tracks].filter(([, s]) => s.programs.at(-1)?.source.kind !== 'arrangement').map(([id]) => id));
  }

  state(track: Track, clock: number): TrackSessionState {
    const s = this.tracks.get(track.id);
    if (!s) return { playing: null, queued: null, followsArrangement: true };
    const now = s.at(clock);
    // the live loop's changes aren't queued launches: what comes after them is
    let last = now, next = s.after(clock);
    while (next && carried(next)) {
      last = next;
      next = s.after(next.from);
    }
    let queued: TrackSessionState['queued'] = null;
    if (next) queued = next.source.kind === 'clip' ? slotOf(track, next.source.clip) : 'arrangement';
    else if (last && last.until !== Infinity) queued = 'stop';
    const roll = last?.source.kind === 'clip' ? last.source.roll : undefined;
    return {
      playing: now?.source.kind === 'clip' ? playingClip(track, now.source.clip, elapsedAt(now.source, clock), roll) : null,
      queued,
      followsArrangement: now?.source.kind === 'arrangement',
    };
  }

  /** Transport stopped: see TrackSchedule.reset. The clips still playing (not those
   *  without loop already finished) will restart with play. */
  reset(tracks: readonly Track[], clock: number): void {
    for (const [id, s] of this.tracks) {
      const track = tracks.find(t => t.id === id);
      const slot = track && this.state(track, clock).playing?.slot;
      s.reset(clock, slot === undefined ? null : track!.slots[slot]!.id);
    }
  }

  /** The transport starts again: see TrackSchedule.start. */
  start(clock: number): void {
    for (const s of this.tracks.values()) s.start(clock);
  }

  /** With the transport stopped: the remembered clips of `tracks` (all if omitted) won't restart;
   *  returns whether there were any. */
  forget(tracks?: readonly TrackId[]): boolean {
    let any = false;
    for (const [id, s] of this.tracks) {
      if (tracks && !tracks.includes(id)) continue;
      any ||= s.hasPaused;
      s.forget();
    }
    return any;
  }

  prune(clock: number): void {
    for (const s of this.tracks.values()) s.prune(clock);
  }

  remove(track: TrackId): void {
    this.tracks.delete(track);
  }
}

/** A group's state from its tracks: it plays the clip of the first that plays, it queues what
 *  one is waiting for (a clip before the stop), it follows the arrangement if they all follow it. */
/** What the tracks have queued, together: a clip first, then a stop, then the return to the arrangement. */
function mergedQueue(states: readonly TrackSessionState[]): TrackSessionState['queued'] {
  const clip = states.find(s => typeof s.queued === 'object' && s.queued)?.queued;
  if (clip) return clip;
  if (states.some(s => s.queued === 'stop')) return 'stop';
  if (states.some(s => s.queued === 'arrangement')) return 'arrangement';
  return null;
}

export function mergedState(states: readonly TrackSessionState[]): TrackSessionState {
  return {
    playing: states.find(s => s.playing)?.playing ?? null,
    queued: mergedQueue(states),
    followsArrangement: states.every(s => s.followsArrangement),
  };
}

/** A group's slot, from the group's tracks in the same row. */
export interface GroupSlotState {
  /** At least one track has a clip in the row (the slot has ▶). */
  readonly clips: boolean;
  /** At least one plays its clip of the row. */
  readonly playing: boolean;
  /** At least one is waiting for the next boundary to launch its clip of the row. */
  readonly queued: boolean;
}

export function groupSlotState(members: readonly (readonly [Track, TrackSessionState])[], slot: number): GroupSlotState {
  return {
    clips: members.some(([t]) => t.slots[slot]),
    playing: members.some(([, s]) => s.playing?.slot === slot),
    queued: members.some(([, s]) => typeof s.queued === 'object' && s.queued?.slot === slot),
  };
}

/** A scene: it plays if at least one of its clips plays (with a clip of another scene launched,
 *  both play), it's queued if a track is waiting for the next boundary to launch its
 *  clip of the row. */
export interface SceneState {
  readonly clips: boolean;
  readonly playing: boolean;
  readonly queued: boolean;
}

/** `tracks`: the playing tracks (not the groups), with their state. */
export function sceneState(tracks: readonly (readonly [Track, TrackSessionState])[], slot: number): SceneState {
  const withClip = tracks.filter(([t]) => t.slots[slot]);
  return {
    clips: withClip.length > 0,
    playing: withClip.some(([, s]) => s.playing?.slot === slot),
    queued: withClip.some(([, s]) => typeof s.queued === 'object' && s.queued?.slot === slot),
  };
}

/** Clip `id` in the track's slots (null if it's gone). */
export function slotClip(track: Track, id: ClipId): Clip | null {
  return track.slots.find(c => c?.id === id) ?? null;
}

function slotOf(track: Track, id: ClipId): { slot: number } | null {
  const slot = track.slots.findIndex(c => c?.id === id);
  return slot < 0 ? null : { slot };
}

/** A clip without loop ends by itself: after its length it no longer plays. */
function playingClip(track: Track, id: ClipId, elapsed: number, roll?: LiveLoop): TrackSessionState['playing'] {
  const slot = track.slots.findIndex(c => c?.id === id);
  if (slot < 0 || elapsed >= track.slots[slot]!.playLength) return null;
  return roll ? { slot, elapsed, loop: { start: roll.start, length: roll.length } } : { slot, elapsed };
}
