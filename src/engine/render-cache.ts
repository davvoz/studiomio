import type { SampleId } from '../core/id';
import type { WarpJob } from '../dsp/stretch/warp-renderer';

export type RenderFn = (sampleId: SampleId, job: WarpJob, supersedeKey?: string, background?: boolean) => Promise<Float32Array[]>;

/** A background render requested with this supersede key is needed now. */
export type HurryFn = (supersedeKey: string) => void;

/** How soon a render is needed: now (a clip about to play) or in the background (prepared in advance). */
export type Urgency = 'now' | 'background';

interface Pending {
  readonly promise: Promise<Float32Array[]>;
  readonly supersedeKey: string | undefined;
  background: boolean;
}

/** Key of a render: two clips with the same sample and the same warp share the result. */
export const renderKey = (sampleId: SampleId, job: WarpJob): string => `${sampleId}|${JSON.stringify(job)}`;

const bytesOf = (channels: readonly Float32Array[]) => channels.reduce((s, c) => s + c.byteLength, 0);

/** Warp renders already computed, by job content. Equal requests in progress are
 *  merged (a background one asked for now moves ahead); beyond the memory budget the least
 *  recently used renders are discarded. */
export class RenderCache {
  /** In order of use: the last is the most recent. */
  private readonly done = new Map<string, Float32Array[]>();
  private readonly pending = new Map<string, Pending>();
  private bytes = 0;

  /** Memory the renders may take; beyond it the least recently used go. */
  readonly budgetBytes: number;
  private readonly hurry: HurryFn;

  constructor(private readonly render: RenderFn, options: { readonly budgetBytes?: number; readonly hurry?: HurryFn } = {}) {
    // a minute of stereo render takes about 20 MB: the hour of a DJ set (1.2 GB) is prepared all
    // in advance, within the three quarters that ClipAudio may fill ahead
    this.budgetBytes = options.budgetBytes ?? 2 * 1024 * 1024 * 1024;
    this.hurry = options.hurry ?? (() => {});
  }

  get size(): number {
    return this.done.size;
  }

  get usedBytes(): number {
    return this.bytes;
  }

  /** True if the render is ready (without counting it as used). */
  has(key: string): boolean {
    return this.done.has(key);
  }

  /** The render, if it's ready. */
  get(key: string): Float32Array[] | undefined {
    const v = this.done.get(key);
    if (v) {
      this.done.delete(key);
      this.done.set(key, v);
    }
    return v;
  }

  /** The render ready or on its way. `supersedeKey` (e.g. the clip's id): a new request
   *  with the same key makes the old one useless, and it's no longer awaited. `urgency`:
   *  'background' waits behind the renders needed now. */
  ensure(key: string, sampleId: SampleId, job: WarpJob, supersedeKey?: string, urgency: Urgency = 'now'): Promise<Float32Array[]> {
    const ready = this.get(key);
    if (ready) return Promise.resolve(ready);
    const background = urgency === 'background';
    const waiting = this.pending.get(key);
    if (waiting) {
      if (!background) this.rush(key);
      return waiting.promise;
    }
    const promise = this.render(sampleId, job, supersedeKey, background).then(
      channels => {
        this.pending.delete(key);
        this.store(key, channels);
        return channels;
      },
      err => {
        this.pending.delete(key);
        throw err;
      },
    );
    this.pending.set(key, { promise, supersedeKey, background });
    return promise;
  }

  /** A render on its way in the background is needed now: it moves ahead. */
  rush(key: string): void {
    const waiting = this.pending.get(key);
    if (!waiting?.background) return;
    waiting.background = false;
    if (waiting.supersedeKey !== undefined) this.hurry(waiting.supersedeKey);
  }

  clear(): void {
    this.done.clear();
    this.bytes = 0;
  }

  private store(key: string, channels: Float32Array[]): void {
    this.done.set(key, channels);
    this.bytes += bytesOf(channels);
    for (const [k, v] of this.done) {
      if (this.bytes <= this.budgetBytes || k === key) break;
      this.done.delete(k);
      this.bytes -= bytesOf(v);
    }
  }
}
