import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../../src/core/id';
import type { WarpJob } from '../../src/dsp/stretch/warp-renderer';
import { ClipAudio } from '../../src/engine/clip-audio';
import { RenderCache } from '../../src/engine/render-cache';
import { SampleLibrary, type DspBackend } from '../../src/engine/sample-library';
import type { AudioClip } from '../../src/model/audio-clip';
import { Project } from '../../src/model/project';
import type { SampleRef } from '../../src/model/sample';
import { addSample, addTrack, placeSample, setTempo } from '../../src/store/edits';
import { ProjectStore } from '../../src/store/project-store';
import { importSampleToSlot } from '../../src/store/session-edits';
import { FakeGraph } from '../helpers/fake-audio';

interface Request {
  readonly key: string | undefined;
  readonly background: boolean;
  readonly finish: () => void;
}

/** DSP that keeps the render requests waiting until the test finishes them. */
class WaitingDsp implements DspBackend {
  readonly requests: Request[] = [];
  readonly hurried: string[] = [];
  async loadSource() {}
  async dropSource() {}
  renderWarp(_id: string, job: WarpJob, key?: string, background = false): Promise<Float32Array[]> {
    return new Promise(resolve => {
      this.requests.push({ key, background, finish: () => resolve([new Float32Array(job.outLength), new Float32Array(job.outLength)]) });
    });
  }
  hurryWarp(key: string) {
    this.hurried.push(key);
  }
}

/** A render of a 1-second stereo sample at its own tempo: 44100 frames × 2 channels × 4 bytes. */
const RENDER_BYTES = 44100 * 2 * 4;

/** Two audio tracks at 120 BPM and four 1-second stereo samples (equal samples would share their
 *  render): the first three in slots 1 and 0 of the second track and in slot 0 of the first. */
async function rig(aheadBytes?: number) {
  const ids = sequentialIds();
  const store = new ProjectStore(Project.empty('t', ids, 4), ids);
  store.apply(addTrack('audio'));
  store.apply(addTrack('audio'));
  const dsp = new WaitingDsp();
  const library = new SampleLibrary(dsp);
  const samples = Array.from({ length: 4 }, (_, i): SampleRef => ({
    id: ids.next('sample'), name: `loop ${i}`, file: `audio/loop${i}.wav`, sampleRate: 44100, channels: 2, frames: 44100,
    analysis: { tempo: 120, sensitivity: 0.5, transients: [] },
  }));
  for (const sample of samples) store.apply(addSample(sample));
  const silence = () => ({ channels: [new Float32Array(44100), new Float32Array(44100)], sampleRate: 44100 });
  await Promise.all(samples.map(sample => library.add(sample.id, silence())));
  const [a, b] = store.project.tracks.map(t => t.id);
  store.apply(importSampleToSlot(samples[0], b, 1));
  store.apply(importSampleToSlot(samples[1], b, 0));
  store.apply(importSampleToSlot(samples[2], a, 0));
  const renders = new RenderCache((id, job, key, background) => library.render(id, job, key, background), { hurry: key => library.hurry(key) });
  const clips = new ClipAudio(new FakeGraph(), library, renders, aheadBytes);
  const prepare = () => {
    clips.setProject(store.project);
    clips.prepareAhead(store.project);
  };
  const slot = (track: number, index: number) => store.project.tracks[track].slots[index] as AudioClip;
  return { store, dsp, clips, prepare, slot, timelineSample: samples[3], a };
}

const settle = () => new Promise(r => setTimeout(r, 0));

describe('ClipAudio: renders prepared in advance', () => {
  it('prepares the session slots in the background, scene by scene; the clip is ready when they arrive', async () => {
    const r = await rig();
    r.prepare();
    expect(r.dsp.requests.map(q => q.key)).toEqual([r.slot(0, 0).id, r.slot(1, 0).id, r.slot(1, 1).id]);
    expect(r.dsp.requests.every(q => q.background)).toBe(true);
    expect(r.clips.preparing(r.slot(1, 1))).toBe(true);
    r.dsp.requests[2].finish();
    await settle();
    expect(r.clips.preparing(r.slot(1, 1))).toBe(false);
    expect(r.clips.playable(r.slot(1, 1))).not.toBeNull();
  });

  it('asks once per render, however many times the project changes', async () => {
    const r = await rig();
    r.prepare();
    r.prepare();
    expect(r.dsp.requests).toHaveLength(3);
  });

  it('the timeline first, then the slots while they fit in the memory for the renders ahead', async () => {
    // room for the timeline's clip and one slot's
    const r = await rig(2.5 * RENDER_BYTES);
    r.store.apply(placeSample(r.a, r.timelineSample.id, 0));
    r.prepare();
    const timeline = r.store.project.tracks[0].arrangement[0].clip;
    expect(r.dsp.requests.map(q => q.key)).toEqual([timeline.id, r.slot(0, 0).id]);
    expect(r.clips.preparing(r.slot(1, 1))).toBe(true);
  });

  it('a clip launched while its render waits in the background moves it ahead', async () => {
    const r = await rig();
    r.prepare();
    expect(r.clips.playable(r.slot(1, 1))).toBeNull();
    expect(r.dsp.hurried).toEqual([r.slot(1, 1).id]);
    expect(r.dsp.requests).toHaveLength(3);
  });

  it('a new tempo prepares them again', async () => {
    const r = await rig();
    r.prepare();
    for (const q of r.dsp.requests) q.finish();
    await settle();
    expect(r.clips.preparing(r.slot(1, 0))).toBe(false);
    r.store.apply(setTempo(140));
    r.prepare();
    expect(r.clips.preparing(r.slot(1, 0))).toBe(true);
    expect(r.dsp.requests).toHaveLength(6);
  });

  it('a clip without warp is never being prepared', async () => {
    const r = await rig();
    r.prepare();
    expect(r.clips.preparing(r.slot(1, 0).withWarp({ enabled: false }))).toBe(false);
  });
});
