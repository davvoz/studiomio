import { describe, expect, it } from 'vitest';
import { asId, sequentialIds } from '../../src/core/id';
import { elapsedAt, enterLoop, exitLoop, jumpBy, nextWrap, type ClipSource } from '../../src/engine/live-loop';
import { PlaybackEngine } from '../../src/engine/playback-engine';
import { sourceSegmentsBetween } from '../../src/engine/segments';
import { MidiClip } from '../../src/model/midi-clip';
import { Project } from '../../src/model/project';
import { addTrack, setSlot } from '../../src/store/edits';
import { ProjectStore } from '../../src/store/project-store';
import { FakeEffects, FakeGraph, FakeInstruments } from '../helpers/fake-audio';

const launched = (origin: number): ClipSource => ({ kind: 'clip', clip: asId('clip-1'), origin });

describe('live loop: reckoning', () => {
  it('a launched clip plays linearly; a looped one wraps on its block', () => {
    const src = launched(10);
    expect(elapsedAt(src, 15)).toBe(5);
    expect(nextWrap(src, 15)).toBe(Infinity);
    const { at, source } = enterLoop(src, 15, 4); // at 5 beats in: the block [4, 8)
    expect(source.roll).toEqual({ start: 4, length: 4, anchor: 14 });
    expect(at).toBe(18); // where the music reaches beat 8: nothing jumps before
    expect(source.continued).toBe(true);
    expect([16, 17.5, 18, 21, 22].map(c => elapsedAt(source, c))).toEqual([6, 7.5, 4, 7, 4]);
    expect(nextWrap(source, 18)).toBe(22);
    expect(nextWrap(source, 19)).toBe(22);
  });

  it('a shorter loop inside a longer one starts where the music reaches its block\'s end', () => {
    const four = enterLoop(launched(0), 5, 4).source; // [4, 8), anchor 4
    const two = enterLoop(four, 9, 2); // at clock 9 it plays 5: the block [4, 6)
    expect(two.source.roll).toEqual({ start: 4, length: 2, anchor: 8 });
    expect(two.at).toBe(10);
  });

  it('a longer loop takes over where the shorter one would wrap, and goes on from there', () => {
    const one = enterLoop(launched(0), 5, 1).source; // the beat [5, 6)
    const four = enterLoop(one, 7.5, 4); // it plays 5.5: the block [4, 8)
    expect(four.at).toBe(8); // the one-beat loop would wrap at clock 8
    expect([8, 9, 10].map(c => elapsedAt(four.source, c))).toEqual([6, 7, 4]);
  });

  it('let go, it goes on from the loop where it would wrap; with slip, back where the clip would be on the nearest beat', () => {
    const looped = enterLoop(launched(0), 5, 4).source;
    const on = exitLoop(looped, 13.5, false)!; // plays 5.5; the loop would wrap at 16
    expect(on.at).toBe(16);
    expect(elapsedAt(on.source, 16)).toBe(8);
    expect(on.source.roll).toBeUndefined();
    const slip = exitLoop(looped, 13.5, true)!;
    expect(slip.at).toBe(14);
    expect(elapsedAt(slip.source, 14)).toBe(14);
    expect(exitLoop(looped, 13.9, true)!.at).toBe(14);
    const late = exitLoop(looped, 14.2, true)!; // a touch after the downbeat: at once, not on the next beat
    expect(late.at).toBe(14.2);
    expect(elapsedAt(late.source, 14.2)).toBeCloseTo(14.2);
    expect(exitLoop(looped, 13.9, true, 14.05)!.at).toBe(14.05); // the beat can no longer change: as soon as possible
    expect(exitLoop(launched(0), 3, false)).toBeNull();
  });

  it('a jump moves the clip by whole beats on the nearest beat; a looping clip moves its loop and keeps its place in it', () => {
    const plain = jumpBy(launched(0), 9.7, 16)!;
    expect(plain.at).toBe(10);
    expect(elapsedAt(plain.source, 10)).toBe(26);
    const late = jumpBy(launched(0), 9.3, 16)!; // a touch after the downbeat: at once, in phase
    expect(late.at).toBe(9.3);
    expect(elapsedAt(late.source, 9.3)).toBeCloseTo(25.3);
    expect(jumpBy(launched(0), 9.7, 16, 10.1)!.at).toBe(10.1); // the beat can no longer change
    expect(jumpBy(launched(0), 9.3, -16)).toBeNull(); // before the clip's start
    expect(elapsedAt(jumpBy(launched(0), 20, -16)!.source, 20)).toBe(4);
    const looped = enterLoop(launched(0), 5, 4).source; // [4, 8)
    const moved = jumpBy(looped, 9.5, 4)!; // at clock 10 it plays 6: in [8, 12) it plays 10
    expect(moved.source.roll).toEqual({ start: 8, length: 4, anchor: 4 });
    expect(elapsedAt(moved.source, 10)).toBe(10);
    expect(moved.source.origin).toBe(0); // slip still comes back where the clip would be
    expect(jumpBy(looped, 9.5, -8)).toBeNull();
    expect(jumpBy(looped, 9.5, -4)!.source.roll?.start).toBe(0);
  });

  it('the segments of a looped clip repeat the block, across the clip\'s own loop', () => {
    const clip = MidiClip.empty(asId('clip-1'), 'c', '#fff', 8); // loops over 8 beats
    const src = enterLoop(launched(0), 9, 4).source; // plays 9: the block [8, 12) = content 0..4 again
    expect(sourceSegmentsBetween(clip, src, 9, 17)).toEqual([
      { start: 8, end: 12, contentStart: 0 }, // whole, as clipSegmentsBetween gives them
      { start: 12, end: 16, contentStart: 0 },
      { start: 16, end: 20, contentStart: 0 },
    ]);
    // a block across the clip's wrap: [6, 10) is content 6..8 then 0..2
    const across = { ...src, roll: { start: 6, length: 4, anchor: 0 } };
    expect(sourceSegmentsBetween(clip, across, 0, 4)).toEqual([
      { start: 0, end: 2, contentStart: 6 },
      { start: 2, end: 4, contentStart: 0 },
    ]);
  });
});

/** 120 BPM (a beat = 0.5 s), a MIDI track with a 16-beat clip in slot 0 playing pitch 60 + b at each beat b. */
function rig() {
  const ids = sequentialIds();
  const store = new ProjectStore(Project.empty('t', ids, 1), ids);
  store.apply(addTrack('midi'));
  const track = store.project.tracks[0].id;
  const notes = Array.from({ length: 16 }, (_, b) => ({ pitch: 60 + b, start: b, duration: 0.5, velocity: 100 }));
  store.apply(setSlot(track, 0, MidiClip.empty(ids.next('clip'), 'A', '#fff', 16).addingNotes(...notes)));
  const graph = new FakeGraph(), instruments = new FakeInstruments();
  let tick: (() => void) | null = null;
  const engine = new PlaybackEngine(graph, { clips: { playable: () => null }, instruments, effects: new FakeEffects() }, {
    timer: { every: (_ms, fn) => { tick = fn; return () => { tick = null; }; } }, startLatency: 0.05, lookahead: 0.2,
  });
  store.onChange(p => engine.setProject(p));
  engine.setProject(store.project);
  const runUntil = (time: number) => {
    while (graph.currentTime < time - 1e-9) {
      graph.currentTime = Math.min(time, graph.currentTime + 0.025);
      tick?.();
    }
  };
  /** The beats of the clip played from instant `from` on, with their instant. */
  const heard = (from = 0) => instruments.created[0].notes.filter(n => n.when >= from - 1e-6).map(n => [n.pitch - 60, +n.when.toFixed(4)]);
  const state = () => engine.sessionState(store.project.tracks[0]);
  return { store, engine, track, runUntil, heard, state };
}

describe('live loop: in the engine', () => {
  it('takes the bar being played and repeats it from where the music reaches its end', () => {
    const r = rig();
    r.engine.launchSlot(r.track, 0);
    r.runUntil(1.3); // around beat 2.5
    r.engine.liveLoop(r.track, 4);
    expect(r.state()).toMatchObject({ playing: { slot: 0, loop: { start: 0, length: 4 } }, queued: null });
    r.runUntil(4.2);
    expect(r.heard(1.5)).toEqual([[3, 1.55], [0, 2.05], [1, 2.55], [2, 3.05], [3, 3.55], [0, 4.05]]);
  });

  it('let go, it goes on from the loop where it would wrap', () => {
    const r = rig();
    r.engine.launchSlot(r.track, 0);
    r.runUntil(1.3);
    r.engine.liveLoop(r.track, 4);
    r.runUntil(4.2);
    r.engine.liveLoop(r.track, null);
    expect(r.state().playing?.loop).toBeUndefined(); // shown off at once, heard at the wrap
    r.runUntil(6.6);
    expect(r.heard(4.5)).toEqual([[1, 4.55], [2, 5.05], [3, 5.55], [4, 6.05], [5, 6.55]]);
  });

  it('let go with slip, it goes back where the clip would be, at once if the nearest beat has gone by', () => {
    const r = rig();
    r.engine.launchSlot(r.track, 0);
    r.runUntil(1.3);
    r.engine.liveLoop(r.track, 4);
    r.runUntil(4.2); // the clock is at about 8.3 beats, scheduled until about 8.7
    r.engine.slipOut(r.track);
    r.runUntil(5.6);
    expect(r.heard(4.5)).toEqual([[9, 4.55], [10, 5.05], [11, 5.55]]);
  });

  it('let go with slip just before a beat already scheduled, it comes back on that beat, not a beat late', () => {
    const r = rig();
    r.engine.launchSlot(r.track, 0);
    r.runUntil(1.3);
    r.engine.liveLoop(r.track, 4);
    r.runUntil(4.375); // the clock is at 8.65 beats, scheduled until about 9.05: beat 9 is already on its way
    r.engine.slipOut(r.track);
    r.runUntil(5.6);
    expect(r.heard(4.5)).toEqual([[9, 4.55], [10, 5.05], [11, 5.55]]);
  });

  it('nothing happens when stopped, on a track following its timeline, or with a launch queued', () => {
    const r = rig();
    r.engine.liveLoop(r.track, 4);
    expect(r.engine.playing).toBe(false);
    r.engine.play(0);
    r.runUntil(0.5);
    r.engine.liveLoop(r.track, 4);
    expect(r.state().playing).toBeNull();
    r.engine.launchSlot(r.track, 0); // queued at the next bar
    r.engine.liveLoop(r.track, 4);
    expect(r.state().queued).toEqual({ slot: 0 });
  });

  it('the loop moves a block ahead and back, in phase; without a loop the clip jumps', () => {
    const r = rig();
    r.engine.launchSlot(r.track, 0);
    r.runUntil(1.3);
    r.engine.liveLoop(r.track, 2); // block [2, 4), from beat 4 = 2.05 s
    r.runUntil(2.3);
    r.engine.liveJump(r.track, 2); // on the next beat (5 = 2.55 s) into [4, 6), at the same point
    expect(r.state().playing?.loop).toEqual({ start: 4, length: 2 });
    r.runUntil(4.2);
    expect(r.heard(2)).toEqual([[2, 2.05], [5, 2.55], [4, 3.05], [5, 3.55], [4, 4.05]]);
    r.engine.liveLoop(r.track, null);
    r.runUntil(5.2); // let go where it would wrap (beat 10 = 5.05 s): on from 6
    r.engine.liveJump(r.track, -4); // beat 10 has gone by: at once, in phase; on beat 11 (5.55 s) it plays 3 instead of 7
    r.runUntil(6.2);
    expect(r.heard(4.5)).toEqual([[5, 4.55], [6, 5.05], [3, 5.55], [4, 6.05]]);
  });

  it('a jump just before a beat already scheduled comes on that beat, not a beat late', () => {
    const r = rig();
    r.engine.launchSlot(r.track, 0);
    r.runUntil(4.375); // the clock is at 8.65 beats, scheduled until about 9.05: beat 9 is already on its way
    r.engine.liveJump(r.track, 4);
    r.runUntil(5.6);
    expect(r.heard(4.5)).toEqual([[13, 4.55], [14, 5.05], [15, 5.55]]);
  });

  it('a launch ends the loop', () => {
    const r = rig();
    r.engine.launchSlot(r.track, 0);
    r.runUntil(1.3);
    r.engine.liveLoop(r.track, 4);
    r.runUntil(2.6);
    r.engine.launchSlot(r.track, 0); // relaunched at the next bar: beat 8 = 4.05 s
    r.runUntil(4.6);
    expect(r.heard(3.5)).toEqual([[3, 3.55], [0, 4.05], [1, 4.55]]);
    expect(r.state().playing?.loop).toBeUndefined();
  });
});
