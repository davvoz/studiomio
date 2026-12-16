import { describe, expect, it } from 'vitest';
import { stallMs, StallLog } from '../../src/ui/diagnostics/stall-log';

const mem = { freeMB: 500, totalMB: 16000, appMB: 4000, heapMB: 1900 };

describe('stall log', () => {
  it('a timer gap over the threshold is a UI stall, with the memory read before it', () => {
    const log = new StallLog(300);
    log.tick(0);
    log.memory(mem);
    expect(log.tick(50)).toBeNull();
    const s = log.tick(2050)!;
    expect(s).toMatchObject({ kind: 'ui', start: 50, end: 2050, before: mem });
    expect(stallMs(s)).toBe(2000);
  });

  it('frames stopping alone is a screen stall; with the timer stopped too it is one UI stall', () => {
    const log = new StallLog(300);
    log.frame(0);
    for (let t = 0; t <= 1000; t += 50) log.tick(t); // the timer keeps going
    expect(log.frame(1000)?.kind).toBe('screen');
    log.frame(1016);
    // the thread stops 3 s: the frame is seen first, then the timer
    expect(log.frame(4016)?.kind).toBe('screen');
    expect(log.tick(4020)).toMatchObject({ kind: 'ui', start: 1000, end: 4020 });
    expect(log.stalls.map(s => s.kind)).toEqual(['screen', 'ui']);
  });

  it('keeps the latest stalls, starts again after the window was hidden, and gives the longest gaps', () => {
    const log = new StallLog(300, 2);
    log.tick(0);
    for (let t = 1000; t <= 4000; t += 1000) log.tick(t);
    expect(log.stalls.map(s => s.end)).toEqual([3000, 4000]);
    log.restart();
    expect(log.tick(60000)).toBeNull(); // no gap across the hidden time
    expect(log.takeMax()).toEqual({ tick: 1000, frame: 0 });
    expect(log.takeMax()).toEqual({ tick: 0, frame: 0 });
  });
});
