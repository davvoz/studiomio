/* The DJ view's decks, as plain reckoning: whether the project is a two-deck one, which tracks are
 * the two decks (the first on side A and the first on side B of the crossfader), which clip each one plays, will play or has loaded
 * (stopped), and where it is in it in bars and 8-bar phrases. No DOM: the view and its painters read these. */
import type { Beats } from '../../core/music-time';
import type { LiveLoop, TrackSessionState } from '../../engine/session';
import type { Clip } from '../../model/clip';
import type { CrossfadeSide } from '../../model/crossfader';
import type { Project } from '../../model/project';
import { BusTrack, GroupTrack, type Track } from '../../model/track';

/** Techno is mixed by phrases: the grid marks one every 8 bars. */
export const PHRASE_BARS = 8;

export const DECK_SIDES: readonly CrossfadeSide[] = ['A', 'B'];

/** The decks the DJ view has: a project with more tracks than this is a live set, not a DJ one. */
export const DECK_COUNT = 2;

/** The tracks that play clips (audio and MIDI): groups play through theirs, buses are effect returns. */
export function clipTrackCount(p: Project): number {
  return p.tracks.filter(t => !(t instanceof GroupTrack || t instanceof BusTrack)).length;
}

/** Whether the project can be played as two decks: no more clip tracks than decks. */
export const fitsDecks = (p: Project): boolean => clipTrackCount(p) <= DECK_COUNT;

/** The deck of each crossfader side: its first track (groups play through their tracks, so they don't count). */
export function djDecks(p: Project): Record<CrossfadeSide, Track | null> {
  const first = (side: CrossfadeSide) => p.tracks.find(t => !(t instanceof GroupTrack) && t.mixer.crossfade === side) ?? null;
  return { A: first('A'), B: first('B') };
}

/** The slots of a deck that hold a clip, in order: its list of tracks to play. */
export function deckClipSlots(track: Track): number[] {
  return track.slots.flatMap((clip, slot) => (clip ? [slot] : []));
}

/** The clip a stopped deck shows, and how far into it (beats since it started) it had got. */
export interface LoadedClip {
  readonly slot: number;
  readonly elapsed: Beats;
}

/** What a deck is doing now. */
export interface DeckReading {
  /** The clip shown: the playing one, otherwise the queued one, otherwise the loaded one, otherwise none. */
  readonly clip: Clip | null;
  /** Its slot, or null without a clip. */
  readonly slot: number | null;
  readonly playing: boolean;
  /** The slot that will start at the next boundary, if any. */
  readonly queued: number | null;
  /** Beats since the clip started (0 if it isn't playing yet; for a loaded clip, where it stopped). */
  readonly elapsed: Beats;
  /** The clip's beat now (where a queued clip will start); null after the end of a clip that doesn't loop. */
  readonly position: Beats | null;
  /** The live loop, as it is or will be once the change is heard. */
  readonly loop: LiveLoop | null;
}

export function readDeck(track: Track, state: TrackSessionState, loaded: LoadedClip | null = null): DeckReading {
  const queued = typeof state.queued === 'object' && state.queued ? state.queued.slot : null;
  if (state.playing) {
    const clip = track.slots[state.playing.slot] ?? null;
    const elapsed = state.playing.elapsed;
    const position = clip?.contentBeatAt(elapsed) ?? null;
    return { clip, slot: state.playing.slot, playing: true, queued, elapsed, position, loop: state.playing.loop ?? null };
  }
  const next = queued === null ? null : track.slots[queued] ?? null;
  if (next) return { clip: next, slot: queued, playing: false, queued, elapsed: 0, position: next.region.start, loop: null };
  const clip = loaded ? track.slots[loaded.slot] ?? null : null;
  if (!clip || !loaded) return { clip: null, slot: null, playing: false, queued, elapsed: 0, position: null, loop: null };
  return { clip, slot: loaded.slot, playing: false, queued, elapsed: loaded.elapsed, position: clip.contentBeatAt(loaded.elapsed), loop: null };
}

/** The clip's stretch of content as the overview shows it: from the earliest of start and loop to where it wraps or ends. */
export function contentSpan(clip: Clip): { readonly start: Beats; readonly end: Beats } {
  const { region, loop } = clip;
  return loop.enabled
    ? { start: Math.min(region.start, loop.start), end: loop.end }
    : { start: region.start, end: region.end };
}

/** Where the deck is, in words for its header: bar, bar of the phrase, bars to the loop's wrap or to the end. */
export interface DeckPlace {
  /** 1-based, counted from the clip's beat 0. */
  readonly bar: number;
  /** 1 … PHRASE_BARS. */
  readonly phraseBar: number;
  /** Whole bars left before the loop wraps or the clip ends (the current one included). */
  readonly barsLeft: number;
  /** What `barsLeft` runs to. */
  readonly until: 'loop' | 'end';
}

export function deckPlace(clip: Clip, position: Beats, beatsPerBar: Beats): DeckPlace {
  const bar = Math.floor(position / beatsPerBar);
  const end = clip.loop.enabled ? clip.loop.end : clip.region.end;
  return {
    bar: bar + 1,
    phraseBar: (((bar % PHRASE_BARS) + PHRASE_BARS) % PHRASE_BARS) + 1,
    barsLeft: Math.max(0, Math.ceil((end - position) / beatsPerBar - 1e-9)),
    until: clip.loop.enabled ? 'loop' : 'end',
  };
}

/** The header's text: "bar 37 · 5/8 · 28 bars to the loop". */
export function placeText(place: DeckPlace): string {
  const left = place.until === 'loop' ? 'to the loop' : 'to the end';
  const bars = place.barsLeft === 1 ? 'bar' : 'bars';
  return `bar ${place.bar} · ${place.phraseBar}/${PHRASE_BARS} · ${place.barsLeft} ${bars} ${left}`;
}

/** The header's line for a deck: where it is (in a live loop, its size instead of the bars left),
 *  "next · …" for a clip waiting to start, "stopped · …" for the loaded one, or "stopped". */
export function deckStatus(reading: DeckReading, beatsPerBar: Beats): string {
  if (!reading.clip || reading.position === null) return 'stopped';
  const place = deckPlace(reading.clip, reading.position, beatsPerBar);
  if (!reading.playing) return `${reading.queued === reading.slot ? 'next' : 'stopped'} · ${placeText(place)}`;
  // in a live loop the clip's own end doesn't come: the loop's size stands in its place
  return reading.loop
    ? `bar ${place.bar} · ${place.phraseBar}/${PHRASE_BARS} · loop ${loopText(reading.loop.length, beatsPerBar)}`
    : placeText(place);
}

/** A live loop's size on its button: "1/4" … "16", in bars. */
export function loopLabel(length: Beats, beatsPerBar: Beats): string {
  const bars = length / beatsPerBar;
  return bars >= 1 ? String(Math.round(bars * 100) / 100) : `1/${Math.round(1 / bars)}`;
}

/** A live loop's size in words: "4 bars", "1 bar", "1/2 bar". */
export function loopText(length: Beats, beatsPerBar: Beats): string {
  const label = loopLabel(length, beatsPerBar);
  return `${label} ${length > beatsPerBar ? 'bars' : 'bar'}`;
}

/** The live loop sizes the deck offers, in beats: a beat, half a bar, then 1 to 16 bars. */
export function loopLengths(beatsPerBar: Beats): Beats[] {
  const bars = [1, 2, 4, 8, 16].map(n => n * beatsPerBar);
  return [...new Set([1, beatsPerBar / 2, ...bars])].filter(b => b >= 1).sort((a, b) => a - b);
}
