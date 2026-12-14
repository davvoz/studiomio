import { describe, expect, it } from 'vitest';
import { MixerGraph } from '../../src/engine/mixer-graph';
import { crossfadeGain, nextCrossfadeSide } from '../../src/model/crossfader';
import { trackRenderProject } from '../../src/model/track-render';
import { ProjectCodec } from '../../src/persistence/project-codec';
import { addBus, setCrossfader, setMixer, setSend } from '../../src/store/edits';
import { FakeEffects, FakeGraph, FakeMeters, type FakeGain } from '../helpers/fake-audio';
import { setup } from '../helpers/fixtures';

const codec = new ProjectCodec();

describe('crossfader', () => {
  it('a side is full on its own half and fades out on the other, silent at the far end; off it nothing changes', () => {
    expect([-1, 0, 0.5, 1].map(x => crossfadeGain('A', x))).toEqual([1, 1, Math.SQRT1_2, 0]);
    expect([1, 0, -0.5, -1].map(x => crossfadeGain('B', x))).toEqual([1, 1, Math.SQRT1_2, 0]);
    expect(crossfadeGain(undefined, 1)).toBe(1);
    expect([undefined, 'A', 'B'].map(s => nextCrossfadeSide(s as 'A' | 'B' | undefined))).toEqual(['A', 'B', undefined]);
  });

  it('the position stays within −1..1, the middle isn\'t saved; sides and position come back from the file', () => {
    const s = setup({ audio: 2 });
    s.store.apply(setCrossfader(3));
    expect(s.store.project.crossfader).toBe(1);
    s.store.apply(setCrossfader(-0.25));
    s.store.apply(setMixer(s.track(0), { crossfade: 'A' }));
    s.store.apply(setMixer(s.track(1), { crossfade: 'B' }));
    const back = codec.parse(codec.stringify(s.store.project));
    expect(back.crossfader).toBe(-0.25);
    expect(back.tracks.map(t => t.mixer.crossfade)).toEqual(['A', 'B']);
    s.store.apply(setCrossfader(0));
    s.store.apply(setMixer(s.track(1), { crossfade: undefined }));
    const json = codec.encode(s.store.project);
    expect(json).not.toHaveProperty('crossfader');
    expect(JSON.stringify(json.tracks)).not.toContain('"crossfade":"B"');
    const bad = structuredClone(json) as { tracks: { mixer: Record<string, unknown> }[] };
    bad.tracks[0].mixer.crossfade = 'C';
    expect(() => codec.decode(bad)).toThrow(/unknown crossfader side/);
  });

  it('in the mixer it lowers the channel and its sends; a bounce isn\'t touched by it', () => {
    const s = setup({ audio: 2 });
    s.store.apply(addBus());
    const [a, b] = [0, 1].map(s.track);
    const graph = new FakeGraph(), meters = new FakeMeters();
    const mixer = new MixerGraph(graph, new FakeEffects(), graph.destination, meters);
    // the gate is what feeds the channel's meter (the first meter is the master's)
    const gate = (i: number) => graph.gains.find(g => g.outputs.includes(meters.created[i + 1].input as FakeGain))!;
    s.store.apply(setMixer(a, { crossfade: 'A' }));
    s.store.apply(setMixer(b, { crossfade: 'B' }));
    s.store.apply(setSend(a, s.store.project.buses[0].id, 0));
    s.store.apply(setCrossfader(0.5));
    mixer.sync(s.store.project);
    expect(gate(0).gain.value).toBeCloseTo(Math.SQRT1_2);
    expect(gate(1).gain.value).toBe(1);
    expect(gate(2).gain.value).toBe(1); // the bus is on neither side
    s.store.apply(setCrossfader(1));
    mixer.sync(s.store.project);
    expect(gate(0).gain.value).toBe(0);
    // the send's wire goes into the bus; before it, the send gate
    const wire = graph.gains.find(g => g.outputs.includes(mixer.input(s.store.project.buses[0].id) as FakeGain))!;
    const sendGate = graph.gains.find(g => g.outputs.includes(wire))!;
    expect(sendGate.gain.value).toBe(0);
    expect(trackRenderProject(s.store.project, a, 'bounce').track(a)?.mixer.crossfade).toBeUndefined();
  });
});
