/* The APC40 mkII while the DJ view is on screen. The first two columns of the grid are the decks'
 * tracks (deck A, then deck B) as in the session: one slot per scene, scrolled with the arrows. The
 * six columns on the right are the decks' controls, deck A in the top two rows and deck B in the
 * two below:
 *
 *     1/4  1/2  1    2    4    8
 *     16   ·    ·    ·    ◀    ▶
 *
 * (the live loop's sizes in bars; ◀ ▶ move the loop, or jump). The bottom row is free. Everything
 * else on the controller stays as in the session. Here there's only the map and the colours. */
import type { CrossfadeSide } from '../../model/crossfader';
import type { LoopLight } from '../../ui/dj/deck-controls';
import { COLOR } from './protocol';

/** The grid's columns of the decks' tracks: deck A, deck B. */
const DECK_COLUMNS: readonly CrossfadeSide[] = ['A', 'B'];
/** The controls' first column, and how many columns and rows each deck's controls have. */
const CONTROLS_FROM = DECK_COLUMNS.length;
const CONTROL_COLUMNS = 6;
const CONTROL_ROWS = 2;

/** What a grid pad is in the DJ layout: a slot of a deck's track (its scene is the row's), one of
 *  the deck's loop sizes, ◀ or ▶; null for a free one. */
export type DjPad =
  | { readonly kind: 'slot'; readonly side: CrossfadeSide }
  | { readonly kind: 'loop'; readonly side: CrossfadeSide; readonly index: number }
  | { readonly kind: 'jump'; readonly side: CrossfadeSide; readonly direction: -1 | 1 }
  | null;

/** The pads of a deck's second row of controls, after the first's six sizes. */
const SECOND_ROW: readonly (Exclude<DjPad, null | { kind: 'slot' }> | null)[] = [
  { kind: 'loop', side: 'A', index: CONTROL_COLUMNS }, null, null, null,
  { kind: 'jump', side: 'A', direction: -1 }, { kind: 'jump', side: 'A', direction: 1 },
];

export function djPad(col: number, row: number): DjPad {
  if (col < CONTROLS_FROM) return { kind: 'slot', side: DECK_COLUMNS[col] };
  const deck = Math.floor(row / CONTROL_ROWS);
  if (deck >= DECK_COLUMNS.length) return null;
  const side = DECK_COLUMNS[deck], c = col - CONTROLS_FROM;
  if (row % CONTROL_ROWS === 0) return { kind: 'loop', side, index: c };
  const pad = SECOND_ROW[c];
  return pad ? { ...pad, side } : null;
}

/** A loop size's pad: bright green for the deck's loop, dark green for the size ◀ ▶ jump by,
 *  dimly lit otherwise (like the screen's fill and outline). */
export function loopPadColor(light: LoopLight): number {
  switch (light) {
    case 'on': return COLOR.green;
    case 'chosen': return COLOR.greenHalf;
    case 'off': return COLOR.dim;
  }
}

/** ◀ ▶: white while the deck plays (they work then), dimly lit otherwise. */
export const jumpPadColor = (playing: boolean): number => (playing ? COLOR.white : COLOR.dim);
