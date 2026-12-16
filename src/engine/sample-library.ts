import type { SampleId } from '../core/id';
import type { WarpJob } from '../dsp/stretch/warp-renderer';
import type { AudioData } from '../dsp/types';
import { toSharedChannels } from '../workers/dsp-service';

/** The part of the DSP needed by the samples and the renders (DspService satisfies it). */
export interface DspBackend {
  loadSource(sourceId: string, audio: AudioData): Promise<void>;
  dropSource(sourceId: string): Promise<void>;
  renderWarp(sourceId: string, job: WarpJob, key?: string, background?: boolean): Promise<Float32Array[]>;
  /** The background render requested with this key is needed now (without it, nothing changes). */
  hurryWarp?(key: string): void;
}

/** Decoded audio of the project's samples, also loaded in the DSP workers: one copy in shared
 *  memory when the page allows it (a long DJ set's samples take more than a GB). */
export class SampleLibrary {
  private readonly audio = new Map<SampleId, AudioData>();

  constructor(private readonly dsp: DspBackend) {}

  has(id: SampleId): boolean {
    return this.audio.has(id);
  }

  get(id: SampleId): AudioData | undefined {
    return this.audio.get(id);
  }

  async add(id: SampleId, data: AudioData): Promise<void> {
    const audio = { channels: toSharedChannels(data.channels), sampleRate: data.sampleRate };
    await this.dsp.loadSource(id, audio);
    this.audio.set(id, audio);
  }

  async remove(id: SampleId): Promise<void> {
    this.audio.delete(id);
    await this.dsp.dropSource(id);
  }

  /** Warp render of a loaded sample (`background`: prepared in advance, behind the urgent ones). */
  render(id: SampleId, job: WarpJob, supersedeKey?: string, background = false): Promise<Float32Array[]> {
    if (!this.audio.has(id)) return Promise.reject(new Error(`sample ${id} not loaded`));
    return this.dsp.renderWarp(id, job, supersedeKey, background);
  }

  /** The background render requested with `supersedeKey` is needed now. */
  hurry(supersedeKey: string): void {
    this.dsp.hurryWarp?.(supersedeKey);
  }
}
