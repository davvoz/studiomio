/* The APC40 mkII while the DJ view is on screen. The controller is split in two equal halves, deck A
 * on the left (columns 1-4) and deck B on the right (columns 5-8); the master's effects run along the
 * bottom row. Each half of the grid:
 *
 *     slot  1/4   1/2   1
 *     slot  2     4     8
 *     slot  16    ◀     ▶
 *     slot  Slip  ■     ·
 *
 * (the deck's slots, one per scene, scrolled by the arrows; the live loop's sizes in bars; ◀ ▶ move
 * the loop, or jump; Slip; ■ stops the deck). The bottom row is the master's first rack: macro 1 to 8.
 * Above the grid each half's four knobs are macros 1-4 of its deck's first rack; below, its first
 * fader is the deck's volume and the other three are macros 5-7, and its first column of buttons is
 * the deck's (stop, select, mute, solo, arm, A|B); in the other three columns the Clip Stop and Select
 * buttons are the deck's effects, macros 1-6 of its second rack. Here there's only the map and the
 * colours. */
import type { CrossfadeSide } from '../../model/crossfader';
import type { LoopLight } from '../../ui/dj/deck-controls';
import { ANIMATION, COLOR, NOTE, rgbLed, TRACKS } from './protocol';

const SIDES: readonly CrossfadeSide[] = ['A', 'B'];
/** The columns of each half. */
const HALF = TRACKS / SIDES.length;
/** The rows of the decks' slots (and controls); the row after them is the master's effects. */
export const DJ_SLOT_ROWS = 4;
/** The fader of each half that's the deck's volume (the first); the others are macros from here on. */
const FADER_MACROS_FROM = 4;

/** Loop size `index` (see loopLengths), ◀ ▶, Slip, stop. */
type DeckPad =
  | { readonly kind: 'loop'; readonly index: number }
  | { readonly kind: 'jump'; readonly direction: -1 | 1 }
  | { readonly kind: 'slip' }
  | { readonly kind: 'stop' };

/** What a grid pad is in the DJ layout: a slot of a deck's track (its scene is the row's), one of a
 *  deck's controls, macro `index` of the master's rack; null for a free one. */
export type DjPad =
  | { readonly kind: 'slot'; readonly side: CrossfadeSide }
  | (DeckPad & { readonly side: CrossfadeSide })
  | { readonly kind: 'fx'; readonly index: number }
  | null;

/** Each half's controls, right of its slots: by row, three columns. */
const CONTROLS: readonly (readonly (DeckPad | null)[])[] = [
  [{ kind: 'loop', index: 0 }, { kind: 'loop', index: 1 }, { kind: 'loop', index: 2 }],
  [{ kind: 'loop', index: 3 }, { kind: 'loop', index: 4 }, { kind: 'loop', index: 5 }],
  [{ kind: 'loop', index: 6 }, { kind: 'jump', direction: -1 }, { kind: 'jump', direction: 1 }],
  [{ kind: 'slip' }, { kind: 'stop' }, null],
];

/** The deck of a column, and where the column is in its half (0: the first). */
export function djColumn(col: number): { readonly side: CrossfadeSide; readonly place: number } {
  return { side: SIDES[Math.floor(col / HALF)], place: col % HALF };
}

export function djPad(col: number, row: number): DjPad {
  if (row >= DJ_SLOT_ROWS) return { kind: 'fx', index: col };
  const { side, place } = djColumn(col);
  if (place === 0) return { kind: 'slot', side };
  const pad = CONTROLS[row]?.[place - 1];
  return pad ? { ...pad, side } : null;
}

/** The knob above column `col`: macro 1-4 of its deck's rack (0-based). */
export const knobMacro = (col: number): number => djColumn(col).place;

/** The fader of column `col`: its deck's volume, or macro 5-7 of its rack (0-based). */
export function faderTarget(col: number): 'volume' | { readonly macro: number } {
  const { place } = djColumn(col);
  return place === 0 ? 'volume' : { macro: FADER_MACROS_FROM + place - 1 };
}

/** The deck whose buttons (stop, select, mute…) are in column `col`: only the halves' first ones. */
export function deckButtons(col: number): CrossfadeSide | null {
  const { side, place } = djColumn(col);
  return place === 0 ? side : null;
}

/** The deck's rack whose macros its effect buttons play: the second (the first is on the knobs). */
export const DECK_FX_RACK = 1;
/** The rows of buttons, below the grid, that play the decks' effects in the halves' other columns:
 *  Clip Stop macros 1-3, Select macros 4-6. */
const DECK_FX_ROWS: readonly number[] = [NOTE.clipStop, NOTE.trackSelect];

/** The deck effect of button `note` in column `col`: macro `index` of the second rack of deck
 *  `side`; null if that button isn't one. */
export function deckEffect(note: number, col: number): { readonly side: CrossfadeSide; readonly index: number } | null {
  const row = DECK_FX_ROWS.indexOf(note);
  const { side, place } = djColumn(col);
  return row < 0 || place === 0 ? null : { side, index: row * (HALF - 1) + place - 1 };
}

/** Every deck effect button: its note and column. */
export const DECK_FX_BUTTONS: readonly (readonly [note: number, col: number])[] =
  DECK_FX_ROWS.flatMap(note => Array.from({ length: TRACKS }, (_, col) => [note, col] as const)).filter(([note, col]) => deckEffect(note, col));

/* Each kind of pad has its own hue, so that it's told from the others at a glance, and from the
 * slots (green and the clips' colours): full when it's on, dark when it's not. */

/** A loop size's pad: bright yellow for the deck's loop, white for the size ◀ ▶ jump by, dark
 *  yellow otherwise (like the screen's fill and outline). */
export function loopPadColor(light: LoopLight): number {
  switch (light) {
    case 'on': return COLOR.yellow;
    case 'chosen': return COLOR.white;
    case 'off': return COLOR.yellowDark;
  }
}

/** ◀ ▶: sky blue while the deck plays (they work then), dark otherwise. */
export const jumpPadColor = (playing: boolean): number => (playing ? COLOR.sky : COLOR.skyDark);

/** Slip: orange when it's on, dark orange when it's off. */
export const slipPadColor = (on: boolean): number => (on ? COLOR.amber : COLOR.amberDark);

/** ■: red while the deck plays, dark red while stopped (the queued stop blinks: see the caller). */
export const stopPadColor = (playing: boolean): number => (playing ? COLOR.red : COLOR.redDark);

/** How a master effect's pad lights: no macro there, ready, on (held or a switch that's on), latched. */
export type FxLight = 'none' | 'ready' | 'on' | 'latched';

/** A master effect's pad: off without a macro, dark magenta ready, bright magenta while it's on;
 *  latched, it pulses between the two. */
export function fxPadColor(light: FxLight): number {
  switch (light) {
    case 'none': return COLOR.off;
    case 'ready': return COLOR.magentaDark;
    case 'on': return COLOR.magenta;
    case 'latched': return rgbLed(COLOR.magenta, { kind: ANIMATION.pulse, color: COLOR.magentaDark, speed: 12 });
  }
}
