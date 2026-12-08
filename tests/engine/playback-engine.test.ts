import { describe, expect, it } from 'vitest';
import { sequentialIds, type TrackId } from '../../src/core/id';
import { WarpRenderer } from '../../src/dsp/stretch/warp-renderer';
import type { AudioData } from '../../src/dsp/types';
import { ClipAudio } from '../../src/engine/clip-audio';
import { audibleTracks, MixerGraph } from '../../src/engine/mixer-graph';
import { PlaybackEngine } from '../../src/engine/playback-engine';
import { RenderCache } from '../../src/engine/render-cache';
import { SampleLibrary, type DspBackend } from '../../src/engine/sample-library';
import type { AudioClip } from '../../src/model/audio-clip';
import { CLIP_TRANSPOSE } from '../../src/model/envelope';
import type { MidiClip } from '../../src/model/midi-clip';
import { Project } from '../../src/model/project';
import type { MidiTrack } from '../../src/model/track';
import type { SampleRef } from '../../src/model/sample';
import {
  addEffect, addMidiClip, addSample, addTrack, followClipSound, placeSample, removeEffect, removeTrack, setFades, setInstrument, setInstrumentParam, setLoopRegion, setMixer, setTempo, updateClip,
} from '../../src/store/edits';
import { ProjectStore } from '../../src/store/project-store';
import { newSlotMidiClip } from '../../src/store/session-edits';
import { FakeEffects, FakeGain, FakeGraph, FakeInstruments } from '../helpers/fake-audio';
import { drumLoop } from '../helpers/signals';

/** DSP in the same thread, with the real renderer. */
class InlineDsp implements DspBackend {
  private readonly sources = new Map<string, AudioData>();
  renders = 0;
  async loadSource(id: string, audio: AudioData) { this.sources.set(id, audio); }
  async dropSource(id: string) { this.sources.delete(id); }
  async renderWarp(id: string, job: Parameters<WarpRenderer['render']>[1]) {
    this.renders++;
    return new WarpRenderer().render(this.sources.get(id)!, job);
  }
}

/** Project at 120 BPM with an audio track (1-bar loop = 2 s) and a MIDI one. */
async function rig(opts: { prepare?: boolean } = {}) {
  const ids = sequentialIds();
  const store = new ProjectStore(Project.empty('t', ids, 2), ids);
  const audio = { channels: drumLoop(1, 120), sampleRate: 44100 };
  const sample: SampleRef = {
    id: ids.next('sample'), name: 'loop', file: 'audio/loop.wav', sampleRate: 44100, channels: 2,
    frames: audio.channels[0].length, analysis: { tempo: 120, sensitivity: 0.5, transients: [] },
  };
  store.apply(addTrack('audio'));
  store.apply(addTrack('midi'));
  store.apply(addSample(sample));

  const dsp = new InlineDsp();
  const library = new SampleLibrary(dsp);
  await library.add(sample.id, audio);
  const renders = new RenderCache((id, job, key) => library.render(id, job, key));
  const graph = new FakeGraph();
  const clips = new ClipAudio(graph, library, renders);
  let tick: (() => void) | null = null;
  const instruments = new FakeInstruments();
  const effects = new FakeEffects();
  const engine = new PlaybackEngine(graph, { clips, instruments, effects }, {
    timer: { every: (_ms, fn) => { tick = fn; return () => { tick = null; }; } },
    startLatency: 0.05, lookahead: 0.2,
  });
  clips.on('ready', () => engine.refresh());
  const sync = (p: Project) => { clips.setProject(p); engine.setProject(p); };
  store.onChange(sync);
  sync(store.project);

  const t = (i: number): TrackId => store.project.tracks[i].id;
  /** Advances the context's time in steps of 25 ms, like the real timer. */
  const runUntil = (time: number) => {
    while (graph.currentTime < time - 1e-9) {
      graph.currentTime = Math.min(time, graph.currentTime + 0.025);
      tick?.();
    }
  };
  const ready = async () => { if (opts.prepare !== false) await clips.prepare(store.project); };
  return { store, engine, graph, clips, dsp, sample, t, runUntil, ready, instruments, effects };
}

const starts = (g: FakeGraph) => g.sources.filter(s => s.started).map(s => ({
  when: +s.started!.when.toFixed(6), offset: +(s.started!.offset ?? 0).toFixed(6), duration: +(s.started!.duration ?? 0).toFixed(6),
}));

describe('PlaybackEngine: clip audio', () => {
  it('a clip at bar 2 starts after 2 s, at the exact instant', async () => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 4));
    await r.ready();
    r.engine.setProject(r.store.project);
    r.engine.play(0);
    r.runUntil(1.5);
    expect(starts(r.graph)).toEqual([]); // not yet: too far
    r.runUntil(2.0);
    expect(starts(r.graph)).toEqual([{ when: 2.05, offset: 0, duration: 2 }]);
  });

  it('play halfway through a clip: it starts right away, from the right point of the buffer', async () => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    await r.ready();
    r.engine.play(1); // a beat = 0.5 s into the clip
    expect(starts(r.graph)).toEqual([{ when: 0.05, offset: 0.5, duration: 1.5 }]);
  });

  it('changes in a row (dragging a fade): a stretch cut by the first stays cut, the later ones don\'t bring it back', async () => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    await r.ready();
    r.engine.play(0);
    r.runUntil(0.3);
    const pl = () => r.store.project.tracks[0].arrangement[0];
    // three changes 16 ms apart: each one resumes the track 50 ms later, before the previous cut has ended
    for (const fadeOut of [0.5, 0.6, 0.7]) {
      r.store.apply(setFades(r.t(0), pl().id, { fadeOut }), { mergeKey: 'fade-drag' });
      r.graph.currentTime += 0.016;
    }
    const [first, ...later] = r.graph.sources;
    expect(later).toHaveLength(3);
    // the first stretch ends at the first cut (0.3 + 0.05 + 2 ms) and its volume goes down to 0 there for good
    expect(first.stoppedAt).toBeCloseTo(0.352, 6);
    const amp = first.outputs[0] as FakeGain;
    const last = amp.gain.events.at(-1)!;
    expect(last).toMatchObject({ type: 'ramp', value: 0 });
    expect(last.time).toBeCloseTo(0.352, 6);
    // so does each one cut by the next
    for (const [i, s] of later.slice(0, -1).entries()) expect(s.stoppedAt).toBeCloseTo(0.352 + 0.016 * (i + 1), 6);
    expect(later.at(-1)!.stoppedAt).toBeCloseTo(2.05, 6);
  });

  it('timeline loop: each round restarts from the start of the loop', async () => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    r.store.apply(setLoopRegion({ enabled: true, start: 0, end: 2 }));
    await r.ready();
    r.engine.play(0);
    r.runUntil(2.2);
    expect(starts(r.graph)).toEqual([
      { when: 0.05, offset: 0, duration: 1 },
      { when: 1.05, offset: 0, duration: 1 },
      { when: 2.05, offset: 0, duration: 1 },
    ]);
    expect(r.engine.position).toBeCloseTo(0.3, 6); // 2.2 s − 0.05 s of latency = 4.3 beats → 0.3 in the loop
  });

  it('at 60 BPM the clip is rendered at the new tempo and lasts twice as long', async () => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    r.store.apply(setTempo(60));
    await r.ready();
    r.engine.play(0);
    expect(starts(r.graph)).toEqual([{ when: 0.05, offset: 0, duration: 4 }]);
    expect(r.graph.sources[0].buffer!.duration).toBeCloseTo(4, 3);
  });

  it('changing the tempo while playing doesn\'t interrupt: the previous render, then the new one', async () => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    await r.ready();
    r.engine.play(0);
    r.runUntil(0.55); // beat 1
    r.store.apply(setTempo(60));
    // the previous sound fades out while the new one comes in, where the transport will be
    // (0.6 s = beat 1.1): no gap
    const [old, standIn] = r.graph.sources;
    expect(old.stoppedAt).toBeCloseTo(0.602, 9);
    // the new render isn't there yet: the old one (at 120 BPM) read at half speed stays in time
    expect(standIn.started!.when).toBeCloseTo(0.6, 6);
    expect(standIn.started!.offset).toBeCloseTo(0.55, 6); // beat 1.1 at 120 BPM
    expect(standIn.playbackRate.value).toBe(0.5);
    expect(standIn.buffer).toBe(old.buffer);
    await r.clips.prepare(r.store.project); // the render at the new tempo arrives
    r.engine.refresh();
    const last = starts(r.graph).at(-1)!;
    expect(last.when).toBeCloseTo(0.6, 6);
    // without replaying the piece already heard: beat 1.1 at 60 BPM = 1.1 s into the new buffer
    expect(last.offset).toBeCloseTo(1.1, 6);
    expect(r.graph.sources.at(-1)!.playbackRate.value).toBe(1);
  });

  it('editing a clip while playing reschedules only its track, without stopping anything', async () => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    r.store.apply(addMidiClip(r.t(1), 0, 4));
    const pl = r.store.project.tracks[1].arrangement[0];
    const note = (pitch: number, start: number) => ({ pitch, start, duration: 0.5, velocity: 100 });
    r.store.apply(updateClip<MidiClip>('notes', r.t(1), pl.id, c => c.addingNotes(note(60, 0), note(62, 1.2))));
    await r.ready();
    r.engine.play(0);
    r.runUntil(0.55); // beat 1: the first note plays, the second (0.65 s) is already scheduled
    const synth = r.instruments.created[0];
    const audioSources = r.graph.sources.length, stops = synth.stops;
    r.store.apply(updateClip<MidiClip>('new note', r.t(1), pl.id, c => c.addingNotes(note(64, 1.3))));
    expect(synth.stops).toBe(stops);
    expect(synth.retakes.map(t => +t.toFixed(9))).toEqual([0.6]);
    // from 0.6 s the notes arrive again (only once); the one already started continues
    expect(synth.notes.map(n => [n.pitch, +n.when.toFixed(6)])).toEqual([[60, 0.05], [62, 0.65], [64, 0.7]]);
    // the audio track wasn't touched
    expect(r.graph.sources).toHaveLength(audioSources);
    expect(r.graph.sources.every(s => s.stoppedAt === null || s.stoppedAt > 1)).toBe(true);
  });

  it('if the render isn\'t ready the clip starts as soon as it arrives', async () => {
    const r = await rig({ prepare: false });
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    r.engine.play(0);
    expect(starts(r.graph)).toEqual([]);
    await new Promise<void>(res => r.clips.on('ready', () => res()));
    expect(starts(r.graph)).toHaveLength(1); // automatic refresh
    expect(r.dsp.renders).toBe(1); // requested only once
  });

  it('without warp: the original sample, the transpose changes the speed', async () => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    const id = r.store.project.tracks[0].arrangement[0].id;
    r.store.apply(updateClip<AudioClip>('no warp', r.t(0), id, c => c.withWarp({ enabled: false }).withTranspose(12)));
    r.engine.play(1);
    const s = r.graph.sources[0];
    expect(s.playbackRate.value).toBe(2);
    expect(s.started).toMatchObject({ when: 0.05, offset: 1 }); // 0.5 s of timeline at double speed
    expect(s.buffer!).toHaveLength(r.sample.frames); // the original sample, not a render
  });

  it('stop stops everything and notifies', async () => {
    const r = await rig();
    const states: boolean[] = [];
    r.engine.onStateChange(p => states.push(p));
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    await r.ready();
    r.engine.play(0);
    r.engine.stop();
    expect(r.graph.sources.every(s => s.stoppedAt === -1)).toBe(true);
    expect(states).toEqual([true, false]);
    expect(r.engine.playing).toBe(false);
  });
});

describe('PlaybackEngine: MIDI and metronome', () => {
  it('the notes play with the instrument, also in the rounds of the clip\'s loop', async () => {
    const r = await rig();
    r.store.apply(addMidiClip(r.t(1), 0, 4)); // empty 4-beat clip, looping, placed for 4
    const pl = r.store.project.tracks[1].arrangement[0];
    r.store.apply(updateClip<MidiClip>('note', r.t(1), pl.id, c => c
      .withLoop({ enabled: true, start: 0, end: 2 })
      .addingNotes({ pitch: 60, start: 0, duration: 0.5, velocity: 100 }, { pitch: 67, start: 1.5, duration: 1, velocity: 50 })));
    r.engine.play(0);
    r.runUntil(2);
    const synth = r.instruments.created[0];
    const notes = synth.notes.map(n => ({ pitch: n.pitch, when: +n.when.toFixed(6), duration: +n.duration.toFixed(6) }));
    expect(notes).toEqual([
      { pitch: 60, when: 0.05, duration: 0.25 },
      // the second note (1 beat) is cut at the end of the round: it lasts 0.5 beats
      { pitch: 67, when: 0.8, duration: 0.25 },
      { pitch: 60, when: 1.05, duration: 0.25 }, // second round (beat 2)
      { pitch: 67, when: 1.8, duration: 0.25 },
    ]);
    expect(synth.notes[1].velocity).toBe(50);
    // the same notes, for the interface: asking by time intervals
    expect(r.engine.notesStarted(r.t(1), 0, 1)).toEqual([60, 67]);
    expect(r.engine.notesStarted(r.t(1), 1, 1.5)).toEqual([60]);
    r.engine.stop();
    expect(r.engine.notesStarted(r.t(1), 1.5, 3)).toEqual([]);
  });

  it('the instrument follows the track: parameters on the fly, new type = new instrument', async () => {
    const r = await rig();
    const synth = r.instruments.created[0];
    expect(synth.type).toBe('analog');
    r.store.apply(setInstrumentParam(r.t(1), 'cutoff', 500));
    expect(synth.updates.at(-1)?.params.cutoff).toBe(500);
    expect(r.instruments.created).toHaveLength(1);
    r.store.apply(setInstrument(r.t(1), { type: 'other', preset: null, params: {} }));
    expect(synth.disposed).toBe(true);
    expect(r.instruments.created[1].type).toBe('other');
    r.engine.audition(r.t(1), 64, 90, 0.5);
    expect(r.instruments.created[1].notes).toEqual([{ pitch: 64, velocity: 90, when: 0.005, duration: 0.5 }]);
  });

  it('a note played by hand stays on until it\'s released, even with the transport stopped', async () => {
    const r = await rig();
    const synth = r.instruments.created[0];
    r.engine.pressNote(r.t(1), 64, 90);
    expect(synth.held.get(64)).toBe(90);
    r.engine.releaseNote(r.t(1), 64);
    expect(synth.held.size).toBe(0);
  });

  it('a clip with a sound gives it to the instrument when it starts, only once; the project follows it', async () => {
    const r = await rig();
    const bright = { type: 'analog', preset: 'Bright', params: { cutoff: 9000 } };
    r.store.apply(addMidiClip(r.t(1), 0, 2)); // looping, placed for 2 beats
    r.store.apply(addMidiClip(r.t(1), 2, 2));
    const [a, b] = r.store.project.tracks[1].arrangement;
    r.store.apply(updateClip<MidiClip>('short loop', r.t(1), a.id, c => c.withLoop({ enabled: true, start: 0, end: 1 })));
    r.store.apply(updateClip<MidiClip>('sound', r.t(1), b.id, c => c.withSound(bright)));
    const heard: unknown[] = [];
    r.engine.onClipSound((track, sound) => {
      heard.push([track, sound]);
      r.store.apply(followClipSound(track, sound), { transient: true });
    });
    const synth = r.instruments.created[0];
    r.engine.play(0);
    r.runUntil(1.6); // the second clip starts at beat 2 (1.05 s), and does a round
    expect(synth.updates).toEqual([bright]);
    expect(synth.updateTimes.map(t => +t!.toFixed(6))).toEqual([1.05]);
    await Promise.resolve();
    expect(heard).toEqual([[r.t(1), bright]]);
    expect((r.store.project.tracks[1] as MidiTrack).instrument).toBe(bright);
    expect(r.store.canUndo).toBe(true); // the previous steps are still there…
    expect(r.store.undoLabel).toBe('sound'); // …and the sound change isn't one of them
    // retouching the instrument while the clip plays: the clip's sound doesn't come back
    r.store.apply(setInstrumentParam(r.t(1), 'cutoff', 300));
    r.runUntil(2);
    expect(synth.updates.map(u => u.params.cutoff)).toEqual([9000, 300]);
    // after the stop, restarting inside the clip gives back its sound
    r.engine.stop();
    r.engine.play(2.5);
    expect(synth.updates.at(-1)).toBe(bright);
  });

  it('a clip\'s sound for another instrument type is ignored', async () => {
    const r = await rig();
    r.store.apply(addMidiClip(r.t(1), 0, 2));
    const pl = r.store.project.tracks[1].arrangement[0];
    r.store.apply(updateClip<MidiClip>('sound', r.t(1), pl.id, c => c.withSound({ type: 'other', preset: null, params: {} })));
    r.engine.play(0);
    r.runUntil(0.5);
    expect(r.instruments.created).toHaveLength(1);
    expect(r.instruments.created[0].updates).toEqual([]);
  });

  it('the instrument is born with the project\'s tempo and follows it when it changes', async () => {
    const r = await rig();
    const synth = r.instruments.created[0];
    expect(synth.bpm).toBe(120);
    r.store.apply(setInstrumentParam(r.t(1), 'cutoff', 500));
    expect(synth.tempos).toEqual([]);
    r.store.apply(setTempo(140));
    expect(synth.tempos).toEqual([140]);
    r.store.apply(setInstrument(r.t(1), { type: 'other', preset: null, params: {} }));
    expect(r.instruments.created[1].bpm).toBe(140);
  });

  it('the effects know where the transport is: at every start, loop round and jump; stopped at the stop', async () => {
    const r = await rig();
    r.store.apply(setLoopRegion({ enabled: true, start: 1, end: 3 }));
    r.engine.play(0);
    r.runUntil(1.6);
    const bar = { bpm: 120, beatsPerBar: 4 };
    // from 0 to 3 (1.5 s), then again from 1
    expect(r.effects.anchors).toEqual([{ time: 0.05, beat: 0, ...bar }, { time: 1.55, beat: 1, ...bar }]);
    r.engine.seek(2);
    expect(r.effects.anchors.at(-1)).toEqual({ time: expect.closeTo(1.65, 9), beat: 2, ...bar });
    r.engine.stop();
    expect(r.effects.anchors.at(-1)).toBeNull();
  });

  it('the start point moves without interrupting the playback; Stop goes back to it and Play starts there', async () => {
    const r = await rig();
    r.engine.setStart(-3);
    expect([r.engine.start, r.engine.position]).toEqual([0, 0]);
    r.engine.setStart(2);
    expect(r.engine.position).toBe(2);
    r.engine.play();
    r.runUntil(1);
    const anchors = r.effects.anchors.length, at = r.engine.position;
    r.engine.setStart(6);
    expect(r.effects.anchors).toHaveLength(anchors); // nothing rescheduled: it keeps playing
    expect(r.engine.position).toBe(at);
    expect(r.engine.start).toBe(6);
    r.engine.stop();
    expect(r.engine.position).toBe(6);
    r.engine.play();
    expect(r.effects.anchors.at(-1)).toMatchObject({ beat: 6 });
  });

  it('metronome: a click per beat, accent on the first of the bar', async () => {
    const r = await rig();
    r.engine.metronomeOn = true;
    r.engine.play(0);
    r.runUntil(2.0);
    const clicks = r.graph.oscillators.map(o => [+o.started!.when.toFixed(6), o.frequency.value]);
    expect(clicks.slice(0, 5)).toEqual([[0.05, 1600], [0.55, 1000], [1.05, 1000], [1.55, 1000], [2.05, 1600]]);
  });
});

describe('mixer', () => {
  it('solo e mute', async () => {
    const r = await rig();
    const [a, m] = [r.t(0), r.t(1)];
    expect(audibleTracks(r.store.project.tracks)).toEqual(new Set([a, m]));
    r.store.apply(setMixer(a, { solo: true }));
    expect(audibleTracks(r.store.project.tracks)).toEqual(new Set([a]));
    r.store.apply(setMixer(a, { mute: true }));
    expect(audibleTracks(r.store.project.tracks)).toEqual(new Set());
  });

  it('volume and pan in the nodes, channels removed with the tracks', async () => {
    const r = await rig();
    const g = new FakeGraph();
    const mixer = new MixerGraph(g, new FakeEffects());
    r.store.apply(setMixer(r.t(0), { volumeDb: -6, pan: 0.5 }));
    mixer.sync(r.store.project);
    expect(g.gains[4].gain.value).toBeCloseTo(0.501, 3); // [0] bus, [1] master, [2] input, [3] tap, [4] volume
    expect(g.panners[0].pan.value).toBe(0.5);
    mixer.sync(r.store.project.removingTrack(r.t(0)));
    expect(g.gains[4].connected).toBe(false);
  });
});

describe('PlaybackEngine: the rest of its surface', () => {
  it('the real timer ticks until stopped', async () => {
    const { intervalTimer } = await import('../../src/engine/playback-engine');
    let ticks = 0;
    const stop = intervalTimer.every(1, () => { ticks++; });
    await new Promise(r => setTimeout(r, 20));
    stop();
    const seen = ticks;
    await new Promise(r => setTimeout(r, 10));
    expect(seen).toBeGreaterThan(0);
    expect(ticks).toBe(seen);
  });

  it('metronome, levels, monitors, clock, playheads, hand-played notes', async () => {
    const r = await rig();
    r.engine.metronomeOn = true;
    expect(r.engine.metronomeOn).toBe(true);
    expect(r.engine.levels(r.t(0))).toBeNull();
    expect(r.engine.effectMonitor(r.t(0), 'none' as never)).toBeNull();
    r.graph.currentTime = 1.25;
    expect(r.engine.audioTime).toBe(1.25);
    expect(r.engine.playheads(r.t(1))).toEqual([]);
    expect(r.engine.playheads('gone' as TrackId)).toEqual([]);
    r.engine.pressNote(r.t(1), 60, 100);
    r.engine.releaseNote(r.t(1), 60);
    r.engine.audition(r.t(1), 62);
  });

  it('stopping a track with the transport stopped forgets its clip, and says so once', async () => {
    const r = await rig();
    let changes = 0;
    const off = r.engine.onSessionChange(() => { changes++; });
    r.store.apply(newSlotMidiClip({ track: r.t(1), slot: 0 }));
    r.engine.launchSlot(r.t(1), 0);
    r.engine.stop();
    const before = changes;
    r.engine.stopTrack(r.t(1));
    r.engine.stopTrack(r.t(1));
    expect(changes).toBe(before + 1);
    off();
  });

  it('a removed track and a removed modulator leave the engine; scheduling needs a project; dispose stops', async () => {
    const r = await rig();
    r.store.apply(addEffect(r.t(1), 'lfo', 'LFO'));
    r.store.apply(addMidiClip(r.t(1), 0, 4));
    r.engine.play(0);
    r.runUntil(0.5);
    r.store.apply(removeEffect(r.t(1), r.store.project.tracks[1].effects[0].id));
    r.store.apply(removeTrack(r.t(1)));
    r.runUntil(1);
    expect(r.store.project.tracks).toHaveLength(1);
    r.engine.dispose();
    expect(r.engine.playing).toBe(false);
    const bare = new PlaybackEngine(new FakeGraph(), { clips: r.clips, instruments: new FakeInstruments(), effects: new FakeEffects() });
    expect(() => bare.scheduleRange(0, 4)).toThrow('no project');
  });
});

describe('PlaybackEngine: audio clip shapes', () => {
  it('a transpose curve plays a piece per step; the placed fades add a gain; a jump cuts what plays', async () => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    const id = r.store.project.tracks[0].arrangement[0].id;
    r.store.apply(setFades(r.t(0), id, { fadeIn: 0.5, fadeOut: 1 }));
    r.store.apply(updateClip<AudioClip>('curve', r.t(0), id, c => c.withEnvelope(CLIP_TRANSPOSE, [{ beat: 0, value: 0 }, { beat: 2, value: 7 }])));
    await r.clips.prepare(r.store.project);
    r.engine.play(0);
    r.runUntil(0.3);
    const pieces = starts(r.graph).length;
    // the curve steps from 0 to +7 semitones at beat 2: at least two pieces
    expect(pieces).toBeGreaterThanOrEqual(2);
    r.engine.seek(1);
    r.runUntil(1.8);
    r.engine.stop();
    expect(r.graph.sources.some(s => s.stoppedAt !== null)).toBe(true);
  });
});

describe('PlaybackEngine: transpose curve while playing', () => {
  /** A ramp from 0 to `top` semitones over the 4-beat clip (2 s): a piece per semitone. */
  const ramp = async (top: number) => {
    const r = await rig();
    r.store.apply(placeSample(r.t(0), r.sample.id, 0));
    const id = r.store.project.tracks[0].arrangement[0].id;
    const curve = (v: number) => updateClip<AudioClip>('curve', r.t(0), id, c => c.withEnvelope(CLIP_TRANSPOSE, [{ beat: 0, value: 0 }, { beat: 4, value: v }]));
    r.store.apply(curve(top));
    await r.clips.prepare(r.store.project);
    /** The pieces scheduled to start past the lookahead (and its start latency). */
    const far = () => r.graph.sources.filter(s => s.started && s.started.when > r.graph.currentTime + 0.3).length;
    return { ...r, curve, far };
  };

  it('the piece of each semitone is scheduled when it comes near, not all at the start; all of them play', async () => {
    const r = await ramp(24);
    r.engine.play(0);
    expect(starts(r.graph).length).toBeLessThan(8);
    expect(r.far()).toBe(0);
    r.runUntil(2.1);
    expect(starts(r.graph).length).toBeGreaterThanOrEqual(25);
  });

  it('changing the curve over and over (dragging a point) leaves nothing waiting far ahead', async () => {
    const r = await ramp(24);
    r.engine.play(0);
    for (let i = 0; i < 60; i++) {
      r.store.apply(r.curve(12 + (i % 24)));
      r.runUntil(r.graph.currentTime + 0.025);
      expect(r.far()).toBe(0);
    }
  });

  it('a tempo change: each new render announces itself once, however many times it was asked for while computing', async () => {
    const r = await ramp(24);
    r.engine.play(0);
    r.runUntil(0.5);
    let ready = 0;
    r.clips.on('ready', () => ready++);
    r.store.apply(setTempo(110));
    // the renders at the new tempo are computing: every tick asks again for the missing semitones
    r.runUntil(1.5);
    const before = r.graph.sources.length;
    await r.clips.prepare(r.store.project);
    await new Promise(done => setTimeout(done));
    // one per render (the clip and its 24 semitones), not one per request: each one reschedules the track
    expect(ready).toBeLessThanOrEqual(25);
    expect(r.graph.sources.length - before).toBeLessThan(200);
  });
});

describe('PlaybackEngine: what is heard (recording onto the timeline)', () => {
  it('the beat and the clock a latency ago; at a round of the loop only the beat goes back', async () => {
    const r = await rig();
    r.store.apply(setLoopRegion({ enabled: true, start: 0, end: 4 }));
    expect(r.engine.heard(0)).toBeNull();
    r.engine.play(0);
    // 120 BPM: half a second per beat, from 50 ms (the start latency)
    r.runUntil(1.05);
    expect(r.engine.heard(0)).toEqual({ beat: 2, clock: 2 });
    expect(r.engine.heard(1)).toEqual({ beat: 1, clock: 1 });
    r.runUntil(2.3);
    const now = r.engine.heard(0)!, before = r.engine.heard(2)!;
    expect([now.beat, now.clock].map(x => +x.toFixed(6))).toEqual([0.5, 4.5]);
    expect([before.beat, before.clock].map(x => +x.toFixed(6))).toEqual([2.5, 2.5]);
    r.engine.stop();
    expect(r.engine.heard(0)).toBeNull();
  });
});
