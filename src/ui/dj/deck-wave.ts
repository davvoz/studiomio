/* Drawing a DJ deck on canvas. The scrolling wave shows WAVE_BARS bars of what the deck plays,
 * measured in beats of the transport: each pixel column is a moment, and the clip's beat heard then
 * comes from the clip itself (loops included), so two decks in phase have their kicks one under the
 * other. The grid is the clip's own: beats, bars, and 8-bar phrases with their bar number. The
 * overview shows the whole clip, its loop, the phrases and where the deck is. A live loop is
 * shaded on both, between its edges: the wave runs on through it and jumps back at its end. */
import type { Beats, Seconds } from '../../core/music-time';
import type { LiveLoop } from '../../engine/session';
import type { Clip } from '../../model/clip';
import { BACKGROUND, LABEL } from '../kit/canvas';
import type { Peaks } from '../waveform';
import { contentSpan, PHRASE_BARS } from './dj-decks';

/** How many bars the scrolling wave shows. */
export const WAVE_BARS = 8;
/** Where the playhead stands, as a fraction of the width: a third behind, two thirds ahead. */
export const PLAYHEAD_AT = 1 / 3;

/** A loaded sample's peaks, and how a clip beat becomes one of its seconds (warp). */
export interface DeckSound {
  readonly peaks: Peaks;
  readonly toSeconds: (b: Beats) => Seconds;
  /** The clip's gain: the wave is as tall as it's heard. */
  readonly gain: number;
}

/** What a deck shows now. */
export interface DeckPicture {
  readonly clip: Clip | null;
  /** Beats since the clip started (0 if it isn't playing). */
  readonly elapsed: Beats;
  /** The clip's beat now, null after the end. */
  readonly position: Beats | null;
  readonly beatsPerBar: Beats;
  /** Null for a MIDI clip or a sample not loaded yet: only the grid is drawn. */
  readonly sound: DeckSound | null;
  /** The deck's live loop, if it has one. */
  readonly loop: LiveLoop | null;
}

/** A pixel column of the scrolling wave: the clip beats it covers (null where nothing plays). */
type Column = { readonly from: Beats; readonly to: Beats } | null;

const PHRASE_LINE = 'rgba(255,255,255,0.55)';
const BAR_LINE = 'rgba(255,255,255,0.2)';
const BEAT_LINE = 'rgba(255,255,255,0.07)';
const WRAP_LINE = '#ff9d2e';
const PLAYHEAD = '#ffffff';
const LOOP_FILL = 'rgba(70, 220, 120, 0.16)';
const LOOP_EDGE = '#46dc78';

/** A live loop's stretch between two x, shaded with its edges. */
function paintLoop(g: CanvasRenderingContext2D, x0: number, x1: number, height: number): void {
  g.fillStyle = LOOP_FILL;
  g.fillRect(x0, 0, x1 - x0, height);
  g.fillStyle = LOOP_EDGE;
  g.fillRect(Math.round(x0), 0, 2, height);
  g.fillRect(Math.round(x1) - 2, 0, 2, height);
}

/** The clip beats under each pixel column, from the playhead's moment backwards and forwards. */
export function waveColumns(clip: Clip, elapsed: Beats, width: number, beatsPerBar: Beats): Column[] {
  const perPx = (WAVE_BARS * beatsPerBar) / width, head = width * PLAYHEAD_AT;
  const columns: Column[] = [];
  for (let x = 0; x < width; x++) {
    const at = elapsed + (x - head) * perPx;
    const from = at < 0 ? null : clip.contentBeatAt(at);
    columns.push(from === null ? null : { from, to: from + perPx });
  }
  return columns;
}

/** The kind of grid line between two consecutive columns: none, beat, bar, phrase, or the loop's wrap. */
export type GridLine = 'beat' | 'bar' | 'phrase' | 'wrap' | null;

export function gridLine(prev: Column, col: Column, beatsPerBar: Beats): GridLine {
  if (!prev || !col) return null;
  if (col.from < prev.from) return 'wrap';
  const crossed = (step: number) => Math.floor(col.from / step + 1e-9) !== Math.floor(prev.from / step + 1e-9);
  if (crossed(beatsPerBar * PHRASE_BARS)) return 'phrase';
  if (crossed(beatsPerBar)) return 'bar';
  return crossed(1) ? 'beat' : null;
}

const LINE_COLOR: Record<Exclude<GridLine, null>, string> = { beat: BEAT_LINE, bar: BAR_LINE, phrase: PHRASE_LINE, wrap: WRAP_LINE };

function paintGrid(g: CanvasRenderingContext2D, columns: readonly Column[], height: number, beatsPerBar: Beats): void {
  g.font = '10px system-ui, sans-serif';
  g.textBaseline = 'top';
  for (let x = 1; x < columns.length; x++) {
    const kind = gridLine(columns[x - 1], columns[x], beatsPerBar);
    if (!kind) continue;
    g.fillStyle = LINE_COLOR[kind];
    g.fillRect(x, 0, kind === 'phrase' || kind === 'wrap' ? 2 : 1, height);
    if (kind === 'phrase') {
      g.fillStyle = LABEL;
      g.fillText(String(Math.round(columns[x]!.from / beatsPerBar) + 1), x + 4, 3);
    }
  }
}

/** One pixel column of the wave: the peaks between two clip beats, scaled by the clip's gain. */
function waveBar(g: CanvasRenderingContext2D, x: number, sound: DeckSound, from: Beats, to: Beats, mid: number, amp: number): void {
  const [lo, hi] = sound.peaks.range(sound.toSeconds(from), sound.toSeconds(to));
  const y0 = mid - Math.min(1, hi * sound.gain) * amp, y1 = mid - Math.max(-1, lo * sound.gain) * amp;
  g.fillRect(x, y0, 1, Math.max(1, y1 - y0));
}

/** The wave, through the clip's warp: what's behind the playhead is dimmer. */
function paintColumns(g: CanvasRenderingContext2D, columns: readonly Column[], height: number, sound: DeckSound, color: string): void {
  const mid = height / 2, amp = height / 2 - 2, head = Math.round(columns.length * PLAYHEAD_AT);
  g.fillStyle = color;
  for (let x = 0; x < columns.length; x++) {
    const col = columns[x];
    if (!col) continue;
    g.globalAlpha = x < head ? 0.45 : 1;
    waveBar(g, x, sound, col.from, col.to, mid, amp);
  }
  g.globalAlpha = 1;
}

export function paintDeckWave(g: CanvasRenderingContext2D, width: number, height: number, pic: DeckPicture): void {
  g.fillStyle = BACKGROUND;
  g.fillRect(0, 0, width, height);
  if (pic.clip && pic.loop) {
    // the columns run linearly in beats since the clip's start: the loop sits between two x
    const perPx = (WAVE_BARS * pic.beatsPerBar) / width, head = width * PLAYHEAD_AT;
    const xOf = (e: Beats) => head + (e - pic.elapsed) / perPx;
    paintLoop(g, xOf(pic.loop.start), xOf(pic.loop.start + pic.loop.length), height);
  }
  if (pic.clip) {
    const columns = waveColumns(pic.clip, pic.elapsed, width, pic.beatsPerBar);
    paintGrid(g, columns, height, pic.beatsPerBar);
    if (pic.sound) paintColumns(g, columns, height, pic.sound, pic.clip.color);
  }
  g.fillStyle = PLAYHEAD;
  g.fillRect(Math.round(width * PLAYHEAD_AT) - 1, 0, 2, height);
}

/** The whole clip: wave, phrases, the loop and the deck's place. */
export function paintDeckOverview(g: CanvasRenderingContext2D, width: number, height: number, pic: DeckPicture): void {
  g.fillStyle = BACKGROUND;
  g.fillRect(0, 0, width, height);
  const clip = pic.clip;
  if (!clip) return;
  const span = contentSpan(clip), perPx = (span.end - span.start) / width;
  const xOf = (b: Beats) => (b - span.start) / perPx;
  if (pic.sound) {
    g.fillStyle = clip.color;
    for (let x = 0; x < width; x++) waveBar(g, x, pic.sound, span.start + x * perPx, span.start + (x + 1) * perPx, height / 2, height / 2 - 1);
  }
  const phrase = pic.beatsPerBar * PHRASE_BARS;
  g.fillStyle = BAR_LINE;
  for (let b = Math.ceil(span.start / phrase) * phrase; b < span.end; b += phrase) g.fillRect(Math.round(xOf(b)), 0, 1, height);
  if (clip.loop.enabled && clip.loop.start > span.start) {
    // what plays only once, before the loop
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(0, 0, xOf(clip.loop.start), height);
    g.fillStyle = WRAP_LINE;
    g.fillRect(Math.round(xOf(clip.loop.start)), 0, 2, height);
  }
  const from = pic.loop ? clip.contentBeatAt(pic.loop.start) : null;
  // a live loop across the clip's own wrap isn't one stretch of content: it's left unshaded
  if (pic.loop && from !== null && from + pic.loop.length <= span.end + 1e-9) paintLoop(g, xOf(from), xOf(from + pic.loop.length), height);
  if (pic.position !== null) {
    g.fillStyle = PLAYHEAD;
    g.fillRect(Math.round(xOf(pic.position)) - 1, 0, 2, height);
  }
}
