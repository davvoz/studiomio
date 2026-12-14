/* The loop brace moved with the arrows, as in Live: once it's clicked (selected), ←/→ move it by
 * the grid, ↑/↓ by its own length (from one round to the next), Ctrl+←/→ shorten or lengthen it by
 * the grid, Ctrl+↑/↓ double or halve it. The same for the arrangement's loop and the clip's. */
import type { Beats } from '../core/music-time';
import { ownedByField } from './keymap';
import type { BeatRange } from './loop-drag';

/** The tooltip of the editors' Loop button: it also explains the arrows. */
export const LOOP_TITLE = 'Clip loop on or off (Ctrl+L). Click the loop band to select it: ←/→ move it by the grid, '
  + '↑/↓ by its length, Ctrl+←/→ shorten or lengthen it, Ctrl+↑/↓ double or halve it';

export type LoopArrow ='left' | 'right' | 'up' | 'down';

const ARROWS: { readonly [key: string]: LoopArrow | undefined } = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
};

/** The shortest loop the keys leave. */
const MIN_LEN = 1 / 16;
const EPS = 1e-9;

/** How far each arrow moves the loop (its length `len`, the grid `grid`). */
const MOVE: { readonly [A in LoopArrow]: (len: Beats, grid: Beats) => Beats } = {
  left: (_len, grid) => -grid,
  right: (_len, grid) => grid,
  up: len => len,
  down: len => -len,
};

/** The new length with Ctrl. */
const LENGTH: { readonly [A in LoopArrow]: (len: Beats, grid: Beats) => Beats } = {
  left: (len, grid) => len - grid,
  right: (len, grid) => len + grid,
  up: len => len * 2,
  down: len => len / 2,
};

/** The loop after an arrow (with `ctrl` its length changes, the start stays), or null if it
 *  wouldn't change: it doesn't go before `floor` and doesn't get shorter than 1/16. */
export function steppedLoop(loop: BeatRange, arrow: LoopArrow, ctrl: boolean, grid: Beats, floor: Beats = -Infinity): BeatRange | null {
  const len = loop.end - loop.start;
  if (ctrl) {
    const next = LENGTH[arrow](len, grid);
    return next < MIN_LEN - EPS ? null : { start: loop.start, end: loop.start + next };
  }
  const start = Math.max(floor, loop.start + MOVE[arrow](len, grid));
  return Math.abs(start - loop.start) < EPS ? null : { start, end: start + len };
}

/** A view whose loop the arrows can move. */
export interface LoopKeysHost {
  /** The loop, the grid and the lowest beat allowed, or null if the loop here isn't selected. */
  selectedLoop(): { readonly loop: BeatRange; readonly grid: Beats; readonly floor?: Beats } | null;
  /** Moves the loop (`resized`: Ctrl, only the length changed). */
  setLoop(range: BeatRange, resized: boolean): void;
}

/** The arrows (also with Ctrl) go to the selected loop before anything else listening on
 *  `target`: register it before the view's other keys. With Shift or Alt they're left alone. */
export function bindLoopKeys(target: Document | HTMLElement, host: LoopKeysHost): void {
  target.addEventListener('keydown', ev => {
    const e = ev as KeyboardEvent, arrow = ARROWS[e.key];
    if (!arrow || e.shiftKey || e.altKey || ownedByField(e.target as HTMLElement | null, e)) return;
    const selected = host.selectedLoop();
    if (!selected) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const ctrl = e.ctrlKey || e.metaKey;
    const next = steppedLoop(selected.loop, arrow, ctrl, selected.grid, selected.floor);
    if (next) host.setLoop(next, ctrl);
  });
}
