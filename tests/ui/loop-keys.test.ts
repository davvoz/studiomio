// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { BeatRange } from '../../src/ui/loop-drag';
import { bindLoopKeys, steppedLoop } from '../../src/ui/loop-keys';
import { key } from '../helpers/browser';

const loop = { start: 4, end: 8 };

describe('the loop moved with the arrows, as in Live', () => {
  it('←/→ move it by the grid, ↑/↓ by its length', () => {
    expect(steppedLoop(loop, 'right', false, 1)).toEqual({ start: 5, end: 9 });
    expect(steppedLoop(loop, 'left', false, 0.5)).toEqual({ start: 3.5, end: 7.5 });
    expect(steppedLoop(loop, 'up', false, 1)).toEqual({ start: 8, end: 12 });
    expect(steppedLoop(loop, 'down', false, 1)).toEqual({ start: 0, end: 4 });
  });

  it('Ctrl+←/→ shorten or lengthen it by the grid, Ctrl+↑/↓ double or halve it; the start stays', () => {
    expect(steppedLoop(loop, 'right', true, 1)).toEqual({ start: 4, end: 9 });
    expect(steppedLoop(loop, 'left', true, 1)).toEqual({ start: 4, end: 7 });
    expect(steppedLoop(loop, 'up', true, 1)).toEqual({ start: 4, end: 12 });
    expect(steppedLoop(loop, 'down', true, 1)).toEqual({ start: 4, end: 6 });
  });

  it('not before the floor, never empty: then nothing changes', () => {
    expect(steppedLoop({ start: 2, end: 6 }, 'down', false, 1, 0)).toEqual({ start: 0, end: 4 });
    expect(steppedLoop({ start: 0, end: 4 }, 'down', false, 1, 0)).toBeNull();
    expect(steppedLoop({ start: -2, end: 2 }, 'down', false, 1)).toEqual({ start: -6, end: -2 });
    expect(steppedLoop({ start: 0, end: 1 }, 'left', true, 1)).toBeNull();
    expect(steppedLoop({ start: 0, end: 1 / 16 }, 'down', true, 1)).toBeNull();
  });

  it('the keys go to the selected loop before the view\'s others; Shift and Alt are left alone', () => {
    const el = document.createElement('div');
    document.body.append(el);
    let selected = true, current: BeatRange = loop;
    const moves: [BeatRange, boolean][] = [];
    bindLoopKeys(el, {
      selectedLoop: () => (selected ? { loop: current, grid: 1, floor: 0 } : null),
      setLoop: (r, resized) => { moves.push([r, resized]); current = r; },
    });
    let reachedOthers = 0;
    el.addEventListener('keydown', () => { reachedOthers++; });
    el.dispatchEvent(key('ArrowUp'));
    el.dispatchEvent(key('ArrowRight', { ctrlKey: true }));
    expect(moves).toEqual([[{ start: 8, end: 12 }, false], [{ start: 8, end: 13 }, true]]);
    expect(reachedOthers).toBe(0);
    el.dispatchEvent(key('ArrowUp', { shiftKey: true }));
    el.dispatchEvent(key('a'));
    selected = false;
    el.dispatchEvent(key('ArrowUp'));
    expect(moves).toHaveLength(2);
    expect(reachedOthers).toBe(3);
  });
});
