/* What the decks' loop controls do, shared by the DJ view and the controllers: a live loop of a
 * size (again to let go, with slip if the deck has it on), ◀ ▶ that move the loop by its size or
 * jump by the size last chosen, and how each size button lights up. It keeps the per-deck choices
 * (slip, last size) so the screen and the APC40 agree. No DOM. */
import type { TrackId } from '../../core/id';
import type { Beats } from '../../core/music-time';
import type { TrackSessionState } from '../../engine/session';
import type { Project } from '../../model/project';
import type { Track } from '../../model/track';
import { PHRASE_BARS } from './dj-decks';

/** What the controls use of the engine (PlaybackEngine already is one). */
export interface DeckEngine {
  sessionState(track: Track): TrackSessionState;
  liveLoop(track: TrackId, length: Beats | null, slip?: boolean): void;
  liveJump(track: TrackId, by: Beats): void;
}

/** A loop size's button: the deck's loop, the size ◀ ▶ jump by (no loop), or neither. */
export type LoopLight = 'on' | 'chosen' | 'off';

export class DeckControls {
  /** The decks whose live loop is let go with slip. */
  private readonly slipping = new Set<TrackId>();
  /** The loop size last chosen on each deck, in beats. */
  private readonly chosen = new Map<TrackId, Beats>();
  private readonly listeners: (() => void)[] = [];

  constructor(private readonly project: () => Project, private readonly engine: DeckEngine) {}

  /** Called when a choice changes (slip, size): what shows it redraws. */
  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  slips(track: TrackId): boolean {
    return this.slipping.has(track);
  }

  toggleSlip(track: TrackId): void {
    if (!this.slipping.delete(track)) this.slipping.add(track);
    this.changed();
  }

  /** A loop of `length` beats on the deck, or out of it if that's the loop it has. */
  toggleLoop(track: TrackId, length: Beats): void {
    const t = this.project().track(track);
    if (!t) return;
    const off = this.engine.sessionState(t).playing?.loop?.length === length;
    this.chosen.set(track, length);
    this.engine.liveLoop(track, off ? null : length, this.slipping.has(track));
    this.changed();
  }

  /** The size ◀ ▶ jump by without a loop: the one last chosen, at first a phrase. */
  chosenSize(track: TrackId): Beats {
    return this.chosen.get(track) ?? PHRASE_BARS * this.project().signature.beatsPerBar;
  }

  /** In a loop, moves it by its size; otherwise jumps by the chosen one. */
  jump(track: TrackId, direction: -1 | 1): void {
    const t = this.project().track(track);
    if (!t) return;
    const size = this.engine.sessionState(t).playing?.loop?.length ?? this.chosenSize(track);
    this.engine.liveJump(track, direction * size);
  }

  /** How the button of a loop size lights up on deck `track` (whose session state is `state`). */
  loopLight(track: TrackId, state: TrackSessionState, length: Beats): LoopLight {
    const loop = state.playing?.loop;
    if (loop) return loop.length === length ? 'on' : 'off';
    return this.chosenSize(track) === length ? 'chosen' : 'off';
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}
