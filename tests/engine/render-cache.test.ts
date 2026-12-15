import { describe, expect, it, vi } from 'vitest';
import { oneAtATime } from '../../src/core/async';
import { asId } from '../../src/core/id';
import type { WarpJob } from '../../src/dsp/stretch/warp-renderer';
import { RenderCache, renderKey } from '../../src/engine/render-cache';

const job = (outLength: number): WarpJob => ({ points: [[0, 0], [outLength, 100]], outLength, transpose: 0, settings: { mode: 'repitch' } });
const sid = asId<'sample'>('sample-1');

describe('RenderCache', () => {
  it('equal requests in progress are merged, then the result is ready', async () => {
    const render = vi.fn(async (_s, j: WarpJob) => [new Float32Array(j.outLength)]);
    const cache = new RenderCache(render);
    const k = renderKey(sid, job(10));
    const [a, b] = await Promise.all([cache.ensure(k, sid, job(10)), cache.ensure(k, sid, job(10))]);
    expect(a).toBe(b);
    expect(render).toHaveBeenCalledTimes(1);
    expect(cache.get(k)).toBe(a);
  });

  it('beyond the budget it discards the least recently used renders', async () => {
    const cache = new RenderCache(async (_s, j) => [new Float32Array(j.outLength)], { budgetBytes: 1300 }); // three renders of ~400 bytes fit, not four
    const keys = [100, 101, 102].map(n => renderKey(sid, job(n)));
    await oneAtATime([100, 101, 102], async (n, i) => { await cache.ensure(keys[i], sid, job(n)); });
    cache.get(keys[0]); // the first becomes the most recent again
    await cache.ensure(renderKey(sid, job(103)), sid, job(103));
    expect(cache.get(keys[0])).toBeDefined();
    expect(cache.get(keys[1])).toBeUndefined();
    expect(cache.usedBytes).toBeLessThanOrEqual(1300);
  });

  it('an error doesn\'t stay in the cache', async () => {
    let fail = true;
    const cache = new RenderCache(async () => {
      if (fail) throw new Error('no');
      return [new Float32Array(1)];
    });
    const k = renderKey(sid, job(1));
    await expect(cache.ensure(k, sid, job(1))).rejects.toThrow('no');
    fail = false;
    await expect(cache.ensure(k, sid, job(1))).resolves.toHaveLength(1);
  });

  it('the key depends on the whole job', () => {
    expect(renderKey(sid, job(1))).not.toBe(renderKey(sid, { ...job(1), transpose: 1 }));
    expect(renderKey(sid, job(1))).toBe(renderKey(sid, job(1)));
  });

  it('a background render asked for now moves ahead, once; asked for in the background it stays behind', async () => {
    const hurry = vi.fn();
    const render = vi.fn(async (_s, j: WarpJob) => [new Float32Array(j.outLength)]);
    const cache = new RenderCache(render, { hurry });
    const k = renderKey(sid, job(10));
    const first = cache.ensure(k, sid, job(10), 'clip-1', 'background');
    expect(render).toHaveBeenCalledWith(sid, job(10), 'clip-1', true);
    void cache.ensure(k, sid, job(10), 'clip-2', 'background');
    expect(hurry).not.toHaveBeenCalled();
    void cache.ensure(k, sid, job(10), 'clip-2');
    cache.rush(k);
    expect(hurry.mock.calls).toEqual([['clip-1']]);
    await first;
    expect(cache.has(k)).toBe(true);
    expect(render).toHaveBeenCalledTimes(1);
  });
});
