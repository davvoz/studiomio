import { describe, expect, it, vi } from 'vitest';
import { FIXED } from '../../src/control/palette';
import { PALETTE } from '../../src/model/colors';
import { sequentialIds, type TrackId } from '../../src/core/id';
import { Apc40, INSTRUMENT_KEY, type DetailView, type SurfaceEngine } from '../../src/control/apc40/apc40';
import type { SurfaceDj, SurfaceRecorder } from '../../src/control/session-surface';
import { SessionRecorder } from '../../src/app/session-recorder';
import {
  ANIMATION, CC, COLOR, CROSSFADE_LED, STOP_LED, dbToFader, RING, dongleChallenge, faderToDb, IDENTITY_REQUEST, introduction, ON, knobToPan, MODE, NOTE, padAt, padNote, paletteIndex, panToKnob,
} from '../../src/control/apc40/protocol';
import { deckEffect, djPad } from '../../src/control/apc40/dj-layout';
import type { SpringHolder } from '../../src/control/macro-pads';
import { DeckControls } from '../../src/ui/dj/deck-controls';
import { paramFromUnit, paramToUnit } from '../../src/devices/params';
import { paramsOf, resolveParams } from '../../src/devices/device-type';
import { effectType, instrumentType } from '../../src/devices/registry';
import type { TrackSessionState } from '../../src/engine/session';
import { MidiClip } from '../../src/model/midi-clip';
import { MASTER, Project, type ChainOwner } from '../../src/model/project';
import type { MidiTrack, Track } from '../../src/model/track';
import { addEffect, addTrack, groupTracks, setMixer, setSlot } from '../../src/store/edits';
import { groupDevices, mapMacro, setMacro, setMacroMode } from '../../src/store/rack-edits';
import { INSTRUMENT_DEVICE, targetKey, type ModTarget } from '../../src/model/envelope';
import { ProjectStore } from '../../src/store/project-store';
import { setSceneColor } from '../../src/store/session-edits';
import { UiState } from '../../src/ui/ui-state';
import { FakeRecorder } from '../helpers/surface';

/** The replies of a real APC40 mkII (from the MIDI monitor). */
const IDENTITY_REPLY = [0xf0, 0x7e, 0x00, 0x06, 0x02, 0x47, 0x29, 0x00, 0x19, 0x00, 0x01, 0x00, 0x01, 0x00, 0x7f, 0x7f, 0x7f, 0x7f, 0x41, 0xf7];
const DONGLE_REPLY = [0xf0, 0x47, 0x00, 0x29, 0x51, 0x00, 0x10, ...new Array(16).fill(0), 0xf7];

class FakeEngine implements SurfaceEngine {
  playing = false;
  position = 0;
  metronomeOn = false;
  readonly calls: string[] = [];
  readonly states = new Map<TrackId, TrackSessionState>();
  /** The playing curves: the offset of each target ("owner|key"). */
  readonly curves = new Map<string, number>();
  launchSlot(track: TrackId, slot: number) { this.calls.push(`slot ${track} ${slot}`); }
  liveLoop(track: TrackId, length: number | null) { this.calls.push(`loop ${track} ${length}`); }
  slipOut(track: TrackId) { this.calls.push(`loop ${track} null slip`); }
  liveJump(track: TrackId, by: number) { this.calls.push(`jump ${track} ${by}`); }
  launchScene(index: number) { this.calls.push(`scene ${index}`); }
  stopTrack(track: TrackId) { this.calls.push(`stop ${track}`); }
  stopAllClips() { this.calls.push('stop all'); }
  sessionState(track: Track): TrackSessionState {
    return this.states.get(track.id) ?? { playing: null, queued: null, followsArrangement: true };
  }
  modulationAt(owner: ChainOwner, target: ModTarget): number | null {
    return this.curves.get(`${owner}|${targetKey(target)}`) ?? null;
  }
}

/** `tracks` MIDI tracks and `scenes` scenes; a red clip in each slot (t, s) of `clips`. */
function rig(opts: {
  tracks?: number; scenes?: number; clips?: readonly (readonly [number, number])[]; recorder?: (store: ProjectStore) => SurfaceRecorder;
  dj?: (store: ProjectStore, engine: FakeEngine) => SurfaceDj;
  springs?: SpringHolder;
} = {}) {
  const ids = sequentialIds();
  const store = new ProjectStore(Project.empty('t', ids, opts.scenes ?? 8), ids);
  for (let i = 0; i < (opts.tracks ?? 3); i++) store.apply(addTrack('midi'));
  const t = (i: number): TrackId => store.project.tracks[i].id;
  for (const [ti, s] of opts.clips ?? []) store.apply(setSlot(t(ti), s, MidiClip.empty(ids.next('clip'), 'c', '#ff0000', 4)));
  const ui = new UiState();
  const engine = new FakeEngine();
  const fake = new FakeRecorder();
  const recorder = opts.recorder?.(store) ?? fake;
  const said: string[] = [];
  const opened: string[] = [];
  let detail: DetailView = null;
  let clock = 0;
  const out: number[][] = [];
  const arrangement = { recording: false, toggle() { this.recording = !this.recording; } };
  const host = {
    dj: opts.dj?.(store, engine),
    springs: opts.springs,
    store, ui, engine, recorder, arrangementRecorder: arrangement,
    togglePlay: () => { engine.playing = !engine.playing; },
    stopAndRewind: () => { engine.playing = false; engine.position = 0; },
    toggleMetronome: () => { engine.metronomeOn = !engine.metronomeOn; },
    openDevices: (owner: ChainOwner) => { detail = 'devices'; opened.push(`devices ${owner}`); },
    openClip: () => { detail = 'clip'; opened.push('clip'); },
    get detail() { return detail; },
    closeDetail: () => { detail = null; },
    say: (text: string) => { said.push(text); },
  };
  const apc = new Apc40(host, data => out.push(data), () => clock);
  /** The startup as with Live: identity (device ID 0), introduction, challenge, reply. */
  const start = () => {
    apc.start();
    apc.receive(IDENTITY_REPLY);
    clock += 250;
    apc.tick();
    apc.receive(DONGLE_REPLY);
  };
  const press = (note: number, channel = 0) => apc.receive([0x90 | channel, note, 127]);
  const release = (note: number, channel = 0) => apc.receive([0x80 | channel, note, 0]);
  const cc = (n: number, value: number, channel = 0) => apc.receive([0xb0 | channel, n, value]);
  /** Rounds until everything waiting has gone out (the messages per round are limited). */
  const settle = () => {
    for (let i = 0, n = -1; i < 50 && n !== out.length; i++) {
      n = out.length;
      apc.tick();
    }
  };
  /** The last value sent to a LED (note) or to a ring (CC). */
  const led = (note: number, channel = 0) => {
    settle();
    return out.findLast(m => m[0] === (0x90 | channel) && m[1] === note)?.[2];
  };
  /** The last message to a pad: channel (the mode: steady, pulse, blink) and colour. */
  const pad = (note: number) => {
    settle();
    const m = out.findLast(x => (x[0] & 0xf0) === 0x90 && x[1] === note);
    return m && { mode: m[0] & 0x0f, color: m[2] };
  };
  const ring = (n: number) => {
    settle();
    return out.findLast(m => m[0] === 0xb0 && m[1] === n)?.[2];
  };
  return {
    store, ui, engine, recorder: fake, arrangement, apc, out, said, start, opened, t, press, release, cc, led, pad, ring, settle,
    advance: (ms: number) => { clock += ms; },
    setDetail: (d: DetailView) => { detail = d; },
  };
}

describe('APC40 mkII protocol', () => {
  it('the introduction puts the controller in Ableton mode', () => {
    expect(introduction()).toEqual([0xf0, 0x47, 0x00, 0x29, 0x60, 0x00, 0x04, 0x41, 11, 0x00, 0x00, 0xf7]);
    expect(introduction(MODE.generic)[7]).toBe(0x40);
  });

  it('grid: the top row is 32..39, the bottom one 0..7', () => {
    expect(padNote(0, 0)).toBe(32);
    expect(padNote(7, 4)).toBe(7);
    for (let n = 0; n < 40; n++) {
      const p = padAt(n)!;
      expect(padNote(p.col, p.row)).toBe(n);
    }
    expect(padAt(40)).toBeNull();
  });

  it('faders as in Live: 0 is silent, 0 dB at 85%, +6 at the top, and back', () => {
    expect(faderToDb(0)).toBeLessThanOrEqual(-70);
    expect(faderToDb(127)).toBe(6);
    expect(Math.abs(faderToDb(dbToFader(0)))).toBeLessThan(0.3);
    for (const v of [10, 40, 80, 108, 120]) expect(dbToFader(faderToDb(v))).toBe(v);
  });

  it('pan: 64 is the centre', () => {
    expect(knobToPan(64)).toBe(0);
    expect(knobToPan(0)).toBe(-1);
    expect(knobToPan(127)).toBe(1);
    for (const v of [0, 20, 64, 100, 127]) expect(panToKnob(knobToPan(v))).toBe(v);
  });

  it('the clip\'s colour goes to the pad of the nearest hue', () => {
    expect(paletteIndex('#ff0000')).toBe(COLOR.red);
    expect(paletteIndex('#00ff00')).toBe(COLOR.green);
    // a dark colour takes the full hue, not an almost off pad
    expect(paletteIndex('#330000')).toBe(COLOR.red);
  });

  it('each colour of the palette has its pad, different from the others', () => {
    const pads = PALETTE.map(paletteIndex);
    expect(PALETTE.every(c => FIXED.has(c))).toBe(true);
    expect(new Set(pads).size).toBe(PALETTE.length);
    expect(paletteIndex(PALETTE[0].toUpperCase())).toBe(pads[0]);
  });

  it('the colours of the old palette, still in older projects, keep their pads', () => {
    expect(paletteIndex('#f03c46')).toBe(5);
    expect(paletteIndex('#9ad85b')).toBe(16);
    expect(paletteIndex('#8fa3b8')).toBe(119);
  });
});

describe('APC40 on the session', () => {
  it('on connection, as in Live: identity, introduction with the obtained device ID, challenge, then the LEDs', () => {
    const r = rig({ tracks: 3, clips: [[0, 0]] });
    r.apc.start();
    expect(r.out).toEqual([[...IDENTITY_REQUEST]]);
    r.apc.tick();
    expect(r.out).toHaveLength(1); // waiting for the answer
    r.apc.receive([...IDENTITY_REPLY.slice(0, 13), 0x05, ...IDENTITY_REPLY.slice(14)]); // device ID 5
    expect(r.out[1]).toEqual(introduction(MODE.ableton, 5));
    r.advance(250);
    r.apc.tick();
    const challenge = r.out[2];
    expect(challenge.slice(0, 7)).toEqual([0xf0, 0x47, 0x05, 0x29, 0x50, 0x00, 0x10]);
    expect(challenge).toHaveLength(24);
    expect(r.ui.sessionRing).toBeNull(); // no LEDs or controls before the reply
    r.press(padNote(0, 0));
    expect(r.engine.calls).toEqual([]);
    r.apc.receive([0xf0, 0x47, 0x05, 0x29, 0x51, 0x00, 0x10, ...new Array(16).fill(0), 0xf7]);
    expect(r.ui.sessionRing).toEqual({ track: 0, scene: 0, width: 8, height: 5 });
  });

  it("if the controller doesn't respond at startup, it goes on anyway", () => {
    const r = rig();
    r.apc.start();
    r.advance(1100);
    r.apc.tick();
    expect(r.out[1]).toEqual(introduction(MODE.ableton, 0));
    r.advance(250);
    r.apc.tick();
    r.advance(1100);
    r.apc.tick();
    expect(r.apc.ready).toBe(true);
  });

  it('the challenge: two numbers of 8 nibbles', () => {
    expect(dongleChallenge(0, 0x12345678, 0x0abcdef0)).toEqual([
      0xf0, 0x47, 0x00, 0x29, 0x50, 0x00, 0x10, 1, 2, 3, 4, 5, 6, 7, 8, 0, 0xa, 0xb, 0xc, 0xd, 0xe, 0xf, 0, 0xf7,
    ]);
  });

  it("after the startup: 8×5 box at the top left and all the LEDs, lit at 127 as in Live", () => {
    const r = rig({ tracks: 3, clips: [[0, 0]] });
    r.start();
    expect(r.ui.sessionRing).toEqual({ track: 0, scene: 0, width: 8, height: 5 });
    expect(r.led(padNote(0, 0))).toBe(COLOR.red);
    expect(r.led(padNote(1, 0))).toBe(COLOR.off);
    expect(r.led(NOTE.activator, 0)).toBe(ON);
    expect(r.led(NOTE.activator, 5)).toBe(0); // track that doesn't exist
  });

  it('the buttons of the scenes with clips take the scene\'s colour (white if it has none)', () => {
    const r = rig({ tracks: 2, clips: [[0, 0], [1, 1]] });
    r.start();
    r.store.apply(setSceneColor(r.store.project.scenes[1].id, '#ff0000'));
    r.store.apply(setSceneColor(r.store.project.scenes[2].id, '#0000ff')); // empty row: off
    expect(r.led(NOTE.sceneLaunch)).toBe(COLOR.white);
    expect(r.led(NOTE.sceneLaunch + 1)).toBe(COLOR.red);
    expect(r.led(NOTE.sceneLaunch + 2)).toBe(COLOR.off);
  });

  it('sends only the LEDs that change, and in small bursts', () => {
    const r = rig({ clips: [[0, 0]] });
    r.start();
    expect(r.out.length).toBeLessThanOrEqual(3 + 32); // identity, introduction, challenge + a round
    r.settle();
    const n = r.out.length;
    r.apc.tick();
    expect(r.out).toHaveLength(n);
  });

  it('the pads launch the box\'s clips, the scenes the rows, the stops stop', () => {
    const r = rig({ tracks: 3 });
    r.start();
    r.press(padNote(1, 2));
    r.press(NOTE.sceneLaunch + 3);
    r.press(NOTE.clipStop, 2);
    r.press(NOTE.stopAllClips);
    r.press(padNote(5, 0)); // no track there
    expect(r.engine.calls).toEqual([`slot ${r.t(1)} 2`, 'scene 3', `stop ${r.t(2)}`, 'stop all']);
  });

  it('arrows: the box moves and stays inside the project; Shift moves by a page', () => {
    const r = rig({ tracks: 20, scenes: 12 });
    r.start();
    expect(r.led(NOTE.up)).toBe(0);
    expect(r.led(NOTE.down)).toBe(ON);
    r.press(NOTE.down);
    r.press(NOTE.right);
    expect(r.ui.sessionRing).toMatchObject({ track: 1, scene: 1 });
    expect(r.led(NOTE.up)).toBe(ON);
    r.press(NOTE.shift);
    r.press(NOTE.right);
    r.press(NOTE.down);
    r.release(NOTE.shift);
    expect(r.ui.sessionRing).toMatchObject({ track: 9, scene: 6 });
    r.press(NOTE.right);
    r.press(NOTE.right);
    r.press(NOTE.right);
    r.press(NOTE.right);
    expect(r.ui.sessionRing).toMatchObject({ track: 12, scene: 6 }); // 20 − 8
    expect(r.led(NOTE.right)).toBe(0);
    expect(r.led(NOTE.down)).toBe(ON); // scene 11 is still below
    // now the first pad is track 12, scene 6
    r.press(padNote(0, 0));
    expect(r.engine.calls).toEqual([`slot ${r.t(12)} 6`]);
  });

  it('Bank on: the arrows go by pages also without Shift', () => {
    const r = rig({ tracks: 20 });
    r.start();
    r.press(NOTE.bank);
    expect(r.led(NOTE.bank)).toBe(ON);
    r.press(NOTE.right);
    expect(r.ui.sessionRing?.track).toBe(8);
  });

  it('Shift + grid: the block map, and a pad brings the box there', () => {
    const r = rig({ tracks: 20, scenes: 12, clips: [[17, 11]] });
    r.start();
    r.press(NOTE.shift);
    expect(r.led(padNote(0, 0))).toBe(COLOR.white); // the box is here
    expect(r.led(padNote(1, 0))).toBe(COLOR.dim);
    expect(r.led(padNote(2, 2))).toBe(COLOR.amber); // the clip of track 17, scene 11
    expect(r.led(padNote(3, 0))).toBe(COLOR.off); // beyond the tracks
    r.press(padNote(2, 2));
    r.release(NOTE.shift);
    expect(r.ui.sessionRing).toMatchObject({ track: 12, scene: 7 }); // it comes back into the project
    expect(r.led(padNote(5, 4))).toBe(COLOR.red); // track 17, scene 11
  });

  it("as in Live: the playing clip is steady green, the queued one blinks (the APC does it), without continuous traffic", () => {
    const r = rig({ clips: [[0, 0], [0, 1]] });
    r.engine.playing = true;
    r.engine.states.set(r.t(0), { playing: { slot: 0, elapsed: 0 }, queued: null, followsArrangement: false });
    r.engine.position = 0.1;
    r.start();
    expect(r.pad(padNote(0, 0))).toEqual({ mode: 0, color: COLOR.green });
    expect(r.pad(padNote(0, 1))).toEqual({ mode: 0, color: COLOR.red });
    expect(r.led(NOTE.clipStop, 0)).toBe(1); // the stops have their own scale: 1 on
    expect(r.led(NOTE.stopAllClips)).toBe(ON);
    // time passes: nothing is sent
    const n = r.out.length;
    for (let beat = 0.1; beat < 8; beat += 0.05) {
      r.engine.position = beat;
      r.apc.tick();
    }
    expect(r.out).toHaveLength(n);
    // a launch: the queued clip blinks
    r.engine.states.set(r.t(0), { playing: { slot: 0, elapsed: 0 }, queued: { slot: 1 }, followsArrangement: false });
    // like Live's Blink(GREEN, BLACK, 24): green on channel 0, off on channel 14
    r.settle();
    expect(r.out.filter(m => (m[0] & 0xf0) === 0x90 && m[1] === padNote(0, 1)).slice(-2)).toEqual([[0x90, padNote(0, 1), COLOR.green], [0x9e, padNote(0, 1), 0]]);
    // also the scene (RGB button) blinks the same way
    expect(r.out.filter(m => m[1] === NOTE.sceneLaunch + 1).slice(-2)).toEqual([[0x90, NOTE.sceneLaunch + 1, COLOR.green], [0x9e, NOTE.sceneLaunch + 1, 0]]);
    // it starts: now it pulses, the other goes back to its colour
    r.engine.states.set(r.t(0), { playing: { slot: 1, elapsed: 0 }, queued: null, followsArrangement: false });
    expect(r.pad(padNote(0, 1))).toEqual({ mode: 0, color: COLOR.green });
    expect(r.pad(padNote(0, 0))).toEqual({ mode: 0, color: COLOR.red });
  });

  it('the scene one of whose clips plays is steady green, also two scenes together', () => {
    const r = rig({ tracks: 3, clips: [[0, 0], [1, 0], [0, 1]] });
    r.engine.playing = true;
    r.engine.states.set(r.t(0), { playing: { slot: 0, elapsed: 0 }, queued: null, followsArrangement: false });
    r.engine.states.set(r.t(1), { playing: { slot: 0, elapsed: 0 }, queued: null, followsArrangement: false });
    r.start();
    r.settle();
    r.store.apply(setSceneColor(r.store.project.scenes[1].id, '#ff0000'));
    expect(r.led(NOTE.sceneLaunch)).toBe(COLOR.green);
    expect(r.led(NOTE.sceneLaunch + 1)).toBe(COLOR.red);
    // track 1 switches to the clip of scene 2: both light up, without animations
    r.engine.states.set(r.t(0), { playing: { slot: 1, elapsed: 0 }, queued: null, followsArrangement: false });
    r.settle();
    expect(r.led(NOTE.sceneLaunch)).toBe(COLOR.green);
    expect(r.led(NOTE.sceneLaunch + 1)).toBe(COLOR.green);
    expect(r.out.filter(m => m[1] === NOTE.sceneLaunch || m[1] === NOTE.sceneLaunch + 1).every(m => m[0] === 0x90)).toBe(true);
    // nothing of scene 1 plays any more: it goes back to white (it has clips but no colour)
    r.engine.states.set(r.t(1), { playing: null, queued: null, followsArrangement: false });
    r.settle();
    expect(r.led(NOTE.sceneLaunch)).toBe(COLOR.white);
  });

  it('activator and solo change the mixer, and the LEDs follow it', () => {
    const r = rig();
    r.start();
    r.press(NOTE.activator, 1);
    r.press(NOTE.solo, 2);
    expect(r.store.project.tracks[1].mixer.mute).toBe(true);
    expect(r.store.project.tracks[2].mixer.solo).toBe(true);
    expect(r.led(NOTE.activator, 1)).toBe(0);
    expect(r.led(NOTE.solo, 2)).toBe(ON);
  });

  it('faders: the last value is applied at every round, and a sweep is a single undo', () => {
    const r = rig();
    r.start();
    r.advance(1000);
    r.cc(CC.trackFader, 20, 1);
    r.cc(CC.trackFader, 60, 1);
    r.apc.tick();
    expect(r.store.project.tracks[1].mixer.volumeDb).toBe(faderToDb(60));
    r.advance(50);
    r.cc(CC.trackFader, 127, 1);
    r.apc.tick();
    r.cc(CC.masterFader, 0);
    r.apc.tick();
    expect(r.store.project.tracks[1].mixer.volumeDb).toBe(6);
    expect(r.store.project.master.volumeDb).toBeLessThanOrEqual(-70);
    r.advance(1000);
    r.apc.tick();
    r.store.undo();
    r.store.undo();
    expect(r.store.project.tracks[1].mixer.volumeDb).toBe(0);
  });

  it('A|B cycles the track\'s side (none, A, B, none) with its light, the crossfader moves (a sweep is one undo)', () => {
    const r = rig();
    r.start();
    expect(r.led(NOTE.crossfadeAssign, 1)).toBe(CROSSFADE_LED.none);
    const sides = [1, 2, 3].map(() => {
      r.press(NOTE.crossfadeAssign, 1);
      return [r.store.project.tracks[1].mixer.crossfade, r.led(NOTE.crossfadeAssign, 1)];
    });
    expect(sides).toEqual([['A', CROSSFADE_LED.A], ['B', CROSSFADE_LED.B], [undefined, CROSSFADE_LED.none]]);
    expect(r.said).toEqual([]);
    r.advance(1000);
    r.cc(CC.crossfader, 0);
    r.apc.tick();
    expect(r.store.project.crossfader).toBe(-1);
    r.advance(50);
    r.cc(CC.crossfader, 127);
    r.apc.tick();
    expect(r.store.project.crossfader).toBe(1);
    r.advance(1000);
    r.apc.tick();
    r.store.undo();
    expect(r.store.project.crossfader).toBe(0);
  });

  it('right after connecting the faders\' positions don\'t touch the project', () => {
    const r = rig();
    r.start();
    r.cc(CC.trackFader, 0, 0);
    r.apc.tick();
    expect(r.store.project.tracks[0].mixer.volumeDb).toBe(0);
  });

  it('top knobs: the pan, with the ring lit', () => {
    const r = rig();
    r.start();
    expect(r.ring(CC.trackRing)).toBe(3);
    expect(r.ring(CC.trackRing + 5)).toBe(0);
    expect(r.ring(CC.trackKnob)).toBe(64);
    r.advance(1000);
    r.cc(CC.trackKnob + 2, 0);
    r.apc.tick();
    expect(r.store.project.tracks[2].mixer.pan).toBe(-1);
  });

  it('while a knob is turned its value isn\'t sent back; still, it\'s aligned to the parameter', () => {
    const r = rig();
    r.start();
    r.press(NOTE.trackSelect, 0);
    r.settle();
    r.advance(1000);
    const track = r.store.project.tracks[0] as MidiTrack;
    const synth = instrumentType(track.instrument.type)!;
    // a choice parameter: the rounded value isn't the knob's
    const i = paramsOf(synth).slice(0, 8).findIndex(p => p.kind === 'choice');
    expect(i).toBeGreaterThanOrEqual(0);
    const spec = paramsOf(synth)[i];
    const n = r.out.length;
    r.cc(CC.deviceKnob + i, 70);
    r.apc.tick();
    r.advance(100);
    r.cc(CC.deviceKnob + i, 71);
    r.apc.tick();
    expect(r.out.slice(n).filter(m => m[0] === 0xb0 && m[1] === CC.deviceKnob + i)).toEqual([]);
    r.advance(400);
    const aligned = Math.round(paramToUnit(spec, paramFromUnit(spec, 71 / 127)) * 127);
    if (aligned !== 71) expect(r.ring(CC.deviceKnob + i)).toBe(aligned);
  });

  it('an error in the round doesn\'t stop the controller and is said only once', () => {
    const r = rig();
    r.start();
    r.settle();
    const real = r.engine.sessionState.bind(r.engine);
    r.engine.sessionState = () => { throw new Error('broken'); };
    r.apc.tick();
    r.apc.tick();
    expect(r.said.filter(t => t.includes('broken'))).toHaveLength(1);
    r.engine.sessionState = real;
    r.press(NOTE.activator, 0);
    expect(r.store.project.tracks[0].mixer.mute).toBe(true);
  });

  it('Track Select chooses the track; Master the master', () => {
    const r = rig();
    r.start();
    r.press(NOTE.trackSelect, 2);
    expect(r.ui.track).toBe(r.t(2));
    expect(r.led(NOTE.trackSelect, 2)).toBe(ON);
    r.press(NOTE.master);
    expect(r.ui.track).toBeNull();
    expect(r.led(NOTE.master)).toBe(ON);
    expect(r.led(NOTE.trackSelect, 2)).toBe(0);
    // from the app: choosing a track removes the master
    r.ui.selectTrack(r.t(0));
    r.apc.tick();
    expect(r.led(NOTE.master)).toBe(0);
    expect(r.led(NOTE.trackSelect, 0)).toBe(ON);
  });

  it('Device Control: the 8 knobs move the instrument, then the effects, in banks of 8', () => {
    const r = rig();
    r.store.apply(addEffect(r.t(0), 'delay', 'Delay'));
    r.start();
    expect(r.ring(CC.deviceRing)).toBe(0); // no track chosen
    r.press(NOTE.trackSelect, 0);
    expect(r.ui.controlledDevice).toEqual({ owner: r.t(0), device: INSTRUMENT_KEY });
    const track = r.store.project.tracks[0] as MidiTrack;
    const synth = instrumentType(track.instrument.type)!;
    const first = paramsOf(synth)[0];
    expect(r.ring(CC.deviceKnob)).toBe(Math.round(paramToUnit(first, resolveParams(synth, {})[first.id]) * 127));
    r.advance(1000);
    r.cc(CC.deviceKnob, 127);
    r.apc.tick();
    expect((r.store.project.tracks[0] as MidiTrack).instrument.params[first.id]).toBe(paramFromUnit(first, 1));

    // banks: the knobs move to parameters 9..16
    expect(r.led(NOTE.bankRight)).toBe(paramsOf(synth).length > 8 ? ON : 0);
    r.press(NOTE.bankRight);
    if (paramsOf(synth).length > 8) expect(r.said.at(-1)).toContain('bank 2');

    // to the next device: the delay
    r.press(NOTE.deviceRight);
    const delayId = r.store.project.tracks[0].effects[0].id;
    expect(r.ui.controlledDevice).toEqual({ owner: r.t(0), device: delayId });
    expect(r.opened.at(-1)).toBe(`devices ${r.t(0)}`);
    expect(r.led(NOTE.deviceRight)).toBe(0);
    expect(r.led(NOTE.deviceLeft)).toBe(ON);
    const delay = paramsOf(effectType('delay')!);
    r.cc(CC.deviceKnob + 4, 0); // the delay's fifth parameter: the feedback
    r.apc.tick();
    expect(r.store.project.tracks[0].effects[0].params[delay[4].id]).toBe(paramFromUnit(delay[4], 0));
    // Device On/Off turns the effect off
    expect(r.led(NOTE.deviceOnOff)).toBe(ON);
    r.press(NOTE.deviceOnOff);
    expect(r.store.project.tracks[0].effects[0].enabled).toBe(false);
    expect(r.led(NOTE.deviceOnOff)).toBe(0);
  });

  it('a rack is the first device: the 8 knobs move the macros, and the macros the mapped parameters', () => {
    const r = rig();
    r.store.apply(addEffect(r.t(0), 'delay', 'Delay'));
    const delay = r.store.project.tracks[0].effects[0].id;
    r.store.apply(groupDevices(r.t(0), [INSTRUMENT_DEVICE, delay]));
    const rack = r.store.project.tracks[0].racks[0];
    r.store.apply(mapMacro(r.t(0), rack.id, 1, delay, 'mix'));
    r.start();
    r.press(NOTE.trackSelect, 0);
    expect(r.ui.controlledDevice).toEqual({ owner: r.t(0), device: rack.id });
    expect(r.said).toHaveLength(0);
    expect(r.ring(CC.deviceKnob + 1)).toBe(Math.round(0.3 * 127)); // the delay's mix is at 30%
    r.advance(1000);
    r.cc(CC.deviceKnob + 1, 127);
    r.apc.tick();
    expect(r.store.project.tracks[0].racks[0].macros[1].value).toBe(127);
    expect(r.store.project.tracks[0].effects[0].params.mix).toBe(100);
    // after the rack, its devices; a mapped parameter doesn't move from its knob
    r.press(NOTE.deviceRight);
    r.press(NOTE.deviceRight);
    expect(r.ui.controlledDevice).toEqual({ owner: r.t(0), device: delay });
    const mix = paramsOf(effectType('delay')!).findIndex(p => p.id === 'mix');
    r.cc(CC.deviceKnob + mix, 0);
    r.apc.tick();
    expect(r.store.project.tracks[0].effects[0].params.mix).toBe(100);
    expect(r.said.at(-1)).toContain('macro 2');
  });

  it('with a device chosen, shortly after all the Device rings are resent (the APC40 may lose the first ones)', () => {
    const r = rig();
    r.start();
    const knobs = () => r.out.filter(m => m[0] === 0xb0 && m[1] >= CC.deviceKnob && m[1] < CC.deviceRing + 8).length;
    r.press(NOTE.trackSelect, 0);
    r.settle();
    const first = knobs();
    expect(first).toBe(16); // type and value of the 8 knobs
    r.release(NOTE.trackSelect, 0);
    r.settle();
    expect(knobs()).toBe(first); // not right away
    r.advance(300);
    r.settle();
    expect(knobs()).toBe(first + 16); // then all, also those that stayed the same
    r.advance(1000);
    r.settle();
    expect(knobs()).toBe(first + 16); // and only once
    // to the next device: its rings, and again shortly after
    r.store.apply(addEffect(r.t(0), 'delay', 'Delay'));
    r.press(NOTE.deviceRight);
    r.settle();
    const moved = knobs();
    r.advance(300);
    r.settle();
    expect(knobs()).toBe(moved + 16);
  });

  it('with a playing curve the ring shows the value that\'s heard, and the knob starts from there', () => {
    const r = rig();
    r.start();
    r.press(NOTE.trackSelect, 0);
    const synth = instrumentType((r.store.project.tracks[0] as MidiTrack).instrument.type)!;
    const i = paramsOf(synth).slice(0, 8).findIndex(p => p.kind === 'number');
    const spec = paramsOf(synth)[i];
    const base = paramToUnit(spec, resolveParams(synth, {})[spec.id]);
    expect(r.ring(CC.deviceKnob + i)).toBe(Math.round(base * 127));
    const offset = base > 0.5 ? -0.25 : 0.25;
    r.engine.curves.set(`${r.t(0)}|instrument:${spec.id}`, offset);
    expect(r.ring(CC.deviceKnob + i)).toBe(Math.round((base + offset) * 127));
    // turned: the parameter goes where needed for the knob's value to be heard
    r.advance(1000);
    const heard = Math.round((base + offset) * 127) + 3;
    r.cc(CC.deviceKnob + i, heard);
    r.apc.tick();
    expect((r.store.project.tracks[0] as MidiTrack).instrument.params[spec.id]).toBeCloseTo(paramFromUnit(spec, heard / 127 - offset), 9);
    // the curve over the ring goes back to the parameter
    r.engine.curves.delete(`${r.t(0)}|instrument:${spec.id}`);
    r.advance(1000);
    expect(r.ring(CC.deviceKnob + i)).toBe(Math.round(paramToUnit(spec, paramFromUnit(spec, heard / 127 - offset)) * 127));
  });

  it('a curve on a macro: the macro\'s ring follows it', () => {
    const r = rig();
    r.store.apply(addEffect(r.t(0), 'delay', 'Delay'));
    const delay = r.store.project.tracks[0].effects[0].id;
    r.store.apply(groupDevices(r.t(0), [INSTRUMENT_DEVICE, delay]));
    const rack = r.store.project.tracks[0].racks[0];
    r.store.apply(mapMacro(r.t(0), rack.id, 2, delay, 'mix'));
    r.start();
    r.press(NOTE.trackSelect, 0);
    expect(r.ui.controlledDevice).toEqual({ owner: r.t(0), device: rack.id });
    const before = r.ring(CC.deviceKnob + 2)!;
    r.engine.curves.set(`${r.t(0)}|${rack.id}:macro3`, 0.5); // the third macro
    const macro = r.store.project.tracks[0].racks[0].macros[2].value / 127;
    expect(r.ring(CC.deviceKnob + 2)).toBe(Math.round(Math.min(1, macro + 0.5) * 127));
    expect(r.ring(CC.deviceKnob + 2)).not.toBe(before);
  });

  it('Device Lock: the knobs stay on the device even changing track', () => {
    const r = rig();
    r.store.apply(addEffect(MASTER, 'eq', 'EQ'));
    r.start();
    r.press(NOTE.master);
    const eq = r.store.project.masterEffects[0].id;
    expect(r.ui.controlledDevice).toEqual({ owner: MASTER, device: eq });
    r.press(NOTE.deviceLock);
    r.press(NOTE.trackSelect, 1);
    expect(r.ui.controlledDevice).toEqual({ owner: MASTER, device: eq });
    expect(r.led(NOTE.deviceLock)).toBe(ON);
    r.press(NOTE.deviceLock);
    expect(r.ui.controlledDevice).toEqual({ owner: r.t(1), device: INSTRUMENT_KEY });
  });

  it('transport, metronome and tempo', () => {
    const r = rig();
    r.start();
    r.press(NOTE.play);
    expect(r.engine.playing).toBe(true);
    expect(r.led(NOTE.play)).toBe(ON);
    r.press(NOTE.metronome);
    expect(r.led(NOTE.metronome)).toBe(ON);
    r.cc(CC.tempo, 3);
    r.cc(CC.tempo, 127);
    r.apc.tick();
    expect(r.store.project.tempo.bpm).toBe(122);
    r.press(NOTE.shift);
    r.cc(CC.tempo, 5);
    r.apc.tick();
    expect(r.store.project.tempo.bpm).toBe(122.5);
    r.press(NOTE.play); // Shift + Play: stops and goes back to the start
    expect(r.engine.playing).toBe(false);
  });

  it('Tap Tempo: the tempo from the hits', () => {
    const r = rig();
    r.start();
    for (let i = 0; i < 4; i++) {
      r.press(NOTE.tapTempo);
      r.advance(500);
    }
    r.apc.tick();
    expect(r.store.project.tempo.bpm).toBe(120);
    r.advance(3000); // after a pause the count restarts
    for (let i = 0; i < 3; i++) {
      r.press(NOTE.tapTempo);
      r.advance(400);
    }
    expect(r.store.project.tempo.bpm).toBe(150);
  });

  it('Clip/Device View and Detail View open and close the bottom area', () => {
    const r = rig({ clips: [[0, 2]] });
    r.start();
    r.press(NOTE.trackSelect, 0);
    r.press(NOTE.detailView);
    expect(r.opened).toEqual([`devices ${r.t(0)}`]);
    expect(r.led(NOTE.detailView)).toBe(ON);
    r.press(NOTE.clipDeviceView);
    expect(r.opened.at(-1)).toBe('clip');
    r.press(NOTE.detailView);
    expect(r.led(NOTE.detailView)).toBe(0);
  });

  it('what studiomio doesn\'t have yet it says in the status bar', () => {
    const r = rig();
    r.start();
    r.press(NOTE.sends);
    expect(r.said.at(-1)).toContain('The sends');
    expect(r.led(NOTE.sends)).toBe(0);
  });

  it('REC is Arrangement Record: it turns it on and off, and lights up while recording', () => {
    const r = rig();
    r.start();
    expect(r.led(NOTE.record)).toBe(0);
    r.press(NOTE.record);
    expect(r.arrangement.recording).toBe(true);
    expect(r.led(NOTE.record)).toBeGreaterThan(0);
    r.press(NOTE.record);
    expect(r.arrangement.recording).toBe(false);
    expect(r.led(NOTE.record)).toBe(0);
  });

  it('the box comes back in if tracks are removed', () => {
    const r = rig({ tracks: 12 });
    r.start();
    r.press(NOTE.shift);
    r.press(NOTE.right);
    r.release(NOTE.shift);
    expect(r.ui.sessionRing?.track).toBe(4);
    const p = r.store.project;
    r.store.load(Project.create({
      id: p.id, name: p.name, tempo: p.tempo, signature: p.signature, tracks: p.tracks.slice(0, 9), scenes: p.scenes,
      samples: p.samples, loop: p.loop, master: p.master, masterEffects: p.masterEffects, launchQuantization: p.launchQuantization,
    }));
    r.apc.tick();
    expect(r.ui.sessionRing?.track).toBe(1);
  });

  it('disconnecting it: LEDs off, generic mode, no box', () => {
    const r = rig({ clips: [[0, 0]] });
    r.start();
    r.settle();
    r.apc.stop();
    expect(r.led(padNote(0, 0))).toBe(0);
    expect(r.led(NOTE.activator, 0)).toBe(0);
    expect(r.out.at(-1)).toEqual(introduction(MODE.generic));
    expect(r.ui.sessionRing).toBeNull();
    expect(r.ui.controlledDevice).toBeNull();
  });
});

describe('APC40 mkII: recording into the slots', () => {
  it("Record Arm arms a MIDI track (like ⌨) and lights up; an audio track or an empty column don't", () => {
    const r = rig({ tracks: 2 });
    r.store.apply(addTrack('audio'));
    r.start();
    r.press(NOTE.recordArm, 1);
    expect([...r.ui.keyboardTracks]).toEqual([r.t(1)]);
    expect(r.led(NOTE.recordArm, 1)).toBe(ON);
    expect(r.led(NOTE.recordArm, 0)).toBe(0);
    r.press(NOTE.recordArm, 1);
    expect(r.ui.keyboardTracks.size).toBe(0);
    expect(r.led(NOTE.recordArm, 1)).toBe(0);
    r.press(NOTE.recordArm, 2);
    expect(r.ui.keyboardTracks.size).toBe(0);
    expect(r.said.at(-1)).toContain('only MIDI tracks record');
    const said = r.said.length;
    r.press(NOTE.recordArm, 5);
    expect(r.said).toHaveLength(said);
  });

  it('a pad does what a click on the slot does: on an armed track the empty slots record, the clips launch', () => {
    const r = rig({ tracks: 2, clips: [[0, 1]] });
    r.start();
    r.ui.toggleKeyboardTrack(r.t(0));
    r.press(padNote(0, 0));
    expect(r.recorder.calls).toEqual([`record ${r.t(0)} 0`]);
    // the pad of the slot it's recording into ends the take
    r.press(padNote(0, 0));
    expect(r.recorder.calls).toHaveLength(2);
    expect(r.recorder.recordingSlot(r.t(0))).toBeNull();
    // a clip launches; a track that isn't armed stops
    r.press(padNote(0, 1));
    r.press(padNote(1, 0));
    expect(r.engine.calls).toEqual([`slot ${r.t(0)} 1`, `slot ${r.t(1)} 0`]);
    expect(r.recorder.calls).toHaveLength(2);
  });

  it('while a track records, its ● slots end the take, as in the session; the recording slot with a clip too', () => {
    const r = rig({ tracks: 1, clips: [[0, 2]] });
    r.start();
    // recording "Record here" over the clip of slot 2 (the session arms the track to record)
    r.ui.toggleKeyboardTrack(r.t(0));
    r.recorder.slots.set(r.t(0), 2);
    r.press(padNote(0, 2));
    expect(r.recorder.calls).toEqual([`record ${r.t(0)} 2`]);
    r.recorder.slots.set(r.t(0), 2);
    r.press(padNote(0, 0));
    expect(r.recorder.calls.at(-1)).toBe(`record ${r.t(0)} 0`);
    expect(r.engine.calls).toEqual([]);
  });

  it('the pads of an armed audio track and of a group launch as before', () => {
    const r = rig({ tracks: 2 });
    r.store.apply(addTrack('audio'));
    r.store.apply(groupTracks([r.t(0), r.t(1)]));
    r.start();
    const group = r.store.project.tracks.find(t => t.kind === 'group')!;
    const audio = r.store.project.tracks.find(t => t.kind === 'audio')!;
    r.ui.toggleKeyboardTrack(group.id);
    r.ui.toggleKeyboardTrack(audio.id);
    const col = (id: TrackId) => r.store.project.visibleTracks.findIndex(t => t.id === id);
    r.press(padNote(col(group.id), 0));
    r.press(padNote(col(audio.id), 0));
    expect(r.recorder.calls).toEqual([]);
    expect(r.engine.calls).toEqual([`slot ${group.id} 0`, `slot ${audio.id} 0`]);
  });

  it('the empty slots of an armed track are dark red, the one recording blinks red, then the clip plays green', () => {
    const r = rig({ tracks: 2, clips: [[0, 1]] });
    r.start();
    r.ui.toggleKeyboardTrack(r.t(0));
    expect(r.pad(padNote(0, 0))).toEqual({ mode: 0, color: COLOR.redHalf });
    expect(r.pad(padNote(0, 1))).toEqual({ mode: 0, color: COLOR.red });
    expect(r.pad(padNote(1, 0))).toEqual({ mode: 0, color: COLOR.off });
    r.press(padNote(0, 0));
    r.settle();
    expect(r.out.filter(m => (m[0] & 0xf0) === 0x90 && m[1] === padNote(0, 0)).slice(-2)).toEqual([[0x90, padNote(0, 0), COLOR.red], [0x9e, padNote(0, 0), 0]]);
    // the take ended at the boundary: the new clip plays
    r.recorder.slots.clear();
    r.store.apply(setSlot(r.t(0), 0, MidiClip.empty(r.store.ids.next('clip'), 'take', '#00ff00', 4)));
    r.engine.states.set(r.t(0), { playing: { slot: 0, elapsed: 0 }, queued: null, followsArrangement: false });
    expect(r.pad(padNote(0, 0))).toEqual({ mode: 0, color: COLOR.green });
    // disarmed: the empty slots go dark
    r.ui.toggleKeyboardTrack(r.t(0));
    expect(r.pad(padNote(0, 2))).toEqual({ mode: 0, color: COLOR.off });
  });

  it('Session turns overdub on and off and lights up; the playing clip of an armed track blinks red', () => {
    const r = rig({ tracks: 2, clips: [[0, 0], [1, 0]] });
    r.start();
    r.ui.toggleKeyboardTrack(r.t(0));
    for (const t of [r.t(0), r.t(1)]) r.engine.states.set(t, { playing: { slot: 0, elapsed: 0 }, queued: null, followsArrangement: false });
    expect(r.led(NOTE.session)).toBe(0);
    expect(r.pad(padNote(0, 0))).toEqual({ mode: 0, color: COLOR.green });
    r.press(NOTE.session);
    expect(r.recorder.overdub).toBe(true);
    expect(r.led(NOTE.session)).toBe(ON);
    expect(r.out.filter(m => (m[0] & 0xf0) === 0x90 && m[1] === padNote(0, 0)).slice(-2)).toEqual([[0x90, padNote(0, 0), COLOR.red], [0x9e, padNote(0, 0), 0]]);
    // the track that isn't armed keeps playing green
    expect(r.pad(padNote(1, 0))).toEqual({ mode: 0, color: COLOR.green });
    r.press(NOTE.session);
    expect(r.recorder.overdub).toBe(false);
    expect(r.pad(padNote(0, 0))).toEqual({ mode: 0, color: COLOR.green });
    expect(r.led(NOTE.session)).toBe(0);
  });

  it("with the app's recorder: the pad starts the take, the notes go in, the pad again makes the clip", () => {
    vi.useFakeTimers();
    try {
      const clock = { playing: false, sessionClock: 0, launched: [] as string[] };
      const engine = {
        get playing() { return clock.playing; },
        get sessionClock() { return clock.sessionClock; },
        get nextBoundary() { return Math.ceil(clock.sessionClock / 4 - 1e-9) * 4; },
        startRecording: () => { clock.playing = true; return clock.sessionClock; },
        launchSlot: (track: TrackId, slot: number) => { clock.launched.push(`${track} ${slot}`); },
        sessionState: () => ({ playing: null, queued: null, followsArrangement: true }),
        onStateChange: () => () => undefined,
      };
      let app: SessionRecorder | null = null;
      const r = rig({ tracks: 1, recorder: store => (app = new SessionRecorder(engine, store, () => 4, () => undefined)) });
      r.start();
      r.ui.toggleKeyboardTrack(r.t(0));
      r.press(padNote(0, 0));
      expect(app!.recordingSlot(r.t(0))).toBe(0);
      app!.press(r.t(0), 60, 100);
      clock.sessionClock = 1;
      app!.release(r.t(0), 60);
      clock.sessionClock = 2.5;
      r.press(padNote(0, 0));
      expect(clock.launched).toEqual([`${r.t(0)} 0`]);
      clock.sessionClock = 4;
      vi.advanceTimersByTime(100);
      expect(app!.recordingSlot(r.t(0))).toBeNull();
      const clip = r.store.project.track(r.t(0))!.slots[0] as MidiClip;
      expect(clip.notes.map(n => [n.pitch, n.start, n.duration])).toEqual([[60, 0, 1]]);
    } finally {
      vi.useRealTimers();
    }
  });
});

/** The DJ view on screen: track 3 is deck A (clips in slots 0, 2, 6), track 1 deck B (slot 1). Deck A
 *  has a rack (macro 1 on the delay's mix, macro 5 on its feedback); the master's rack has macro 1 as a
 *  button, 2 a toggle, 3 a knob and 4 a spring, the others move nothing. */
function djRig() {
  let visible = true;
  let controls: DeckControls | undefined;
  const holds: string[] = [];
  const r = rig({
    tracks: 3, scenes: 8, clips: [[2, 0], [2, 2], [2, 6], [0, 1]],
    dj: (store, engine) => {
      controls = new DeckControls(() => store.project, engine);
      return { get visible() { return visible; }, controls };
    },
    springs: { hold: (owner, rack, index, down) => { holds.push(`${owner} ${rack} ${index} ${down ? 'down' : 'up'}`); } },
  });
  r.store.apply(setMixer(r.t(2), { crossfade: 'A' }));
  r.store.apply(setMixer(r.t(0), { crossfade: 'B' }));
  const rackOn = (owner: ChainOwner, params: readonly string[]) => {
    r.store.apply(addEffect(owner, 'delay', 'Delay'));
    const delay = r.store.project.effectsOf(owner)[0].id;
    r.store.apply(groupDevices(owner, [delay]));
    const rack = r.store.project.racksOf(owner)[0];
    params.forEach((param, i) => { if (param) r.store.apply(mapMacro(owner, rack.id, i, delay, param)); });
    return rack.id;
  };
  const deckRack = rackOn(r.t(2), ['mix', '', '', '', 'feedback']);
  const masterRack = rackOn(MASTER, ['mix', 'feedback', 'lowCut', 'highCut']);
  (['button', 'toggle', 'knob', 'spring'] as const).forEach((mode, i) => r.store.apply(setMacroMode(MASTER, masterRack, i, mode)));
  r.store.apply(setMacro(MASTER, masterRack, 2, 40));
  r.store.apply(setMacro(MASTER, masterRack, 1, 0));
  const colors = (col: number) => [0, 1, 2, 3].map(row => r.pad(padNote(col, row))?.color);
  /** A half's controls in row `n` (columns 2-4 of deck A, 6-8 of deck B). */
  const row = (n: number, side: 'A' | 'B' = 'A') => [1, 2, 3].map(c => r.pad(padNote(c + (side === 'A' ? 0 : 4), n))?.color);
  const effects = () => [0, 1, 2, 3, 4, 5, 6, 7].map(col => r.pad(padNote(col, 4))?.color);
  const master = (i: number) => r.store.project.racksOf(MASTER)[0].macros[i].value;
  const deckMacro = (i: number) => r.store.project.racksOf(r.t(2))[0].macros[i].value;
  return {
    ...r, a: r.t(2), b: r.t(0), colors, row, effects, master, deckMacro, holds, masterRack, deckRack,
    controls: () => {
      if (!controls) throw new Error('no DJ view');
      return controls;
    },
    show: (v: boolean) => { visible = v; },
  };
}

describe('APC40 mkII: the DJ layout', () => {
  const RED = paletteIndex('#ff0000');
  const { off, white, yellow, yellowDark, sky, skyDark, amberDark, red, redDark, magenta, magentaDark } = COLOR;

  it('the map: deck A on the left half, deck B on the right one, the master\'s effects along the bottom row', () => {
    expect([djPad(0, 0), djPad(0, 3), djPad(4, 2)]).toEqual([{ kind: 'slot', side: 'A' }, { kind: 'slot', side: 'A' }, { kind: 'slot', side: 'B' }]);
    expect([djPad(1, 0), djPad(3, 1), djPad(1, 2), djPad(5, 0)]).toEqual([
      { kind: 'loop', side: 'A', index: 0 }, { kind: 'loop', side: 'A', index: 5 }, { kind: 'loop', side: 'A', index: 6 }, { kind: 'loop', side: 'B', index: 0 },
    ]);
    expect([djPad(2, 2), djPad(7, 2)]).toEqual([{ kind: 'jump', side: 'A', direction: -1 }, { kind: 'jump', side: 'B', direction: 1 }]);
    expect([djPad(1, 3), djPad(6, 3), djPad(3, 3), djPad(7, 3)]).toEqual([{ kind: 'slip', side: 'A' }, { kind: 'stop', side: 'B' }, null, null]);
    expect([djPad(0, 4), djPad(7, 4)]).toEqual([{ kind: 'fx', index: 0 }, { kind: 'fx', index: 7 }]);
  });

  it('the decks\' slots light as in the session, four at a time; each kind of control has its own dark hue, a phrase outlined in white; the effects magenta', () => {
    const r = djRig();
    r.start();
    expect(r.ui.sessionRing?.height).toBe(4);
    expect(r.colors(0)).toEqual([RED, off, RED, off]);
    expect(r.colors(4)).toEqual([off, RED, off, off]);
    // 1 beat, 1/2 bar, 1 | 2, 4, 8 (a phrase, chosen) | 16, ◀, ▶ | Slip, ■, -
    expect([r.row(0), r.row(1), r.row(2), r.row(3)]).toEqual([[yellowDark, yellowDark, yellowDark], [yellowDark, yellowDark, white], [yellowDark, skyDark, skyDark], [amberDark, redDark, off]]);
    expect([0, 1, 2, 3].map(n => r.row(n, 'B'))).toEqual([0, 1, 2, 3].map(n => r.row(n)));
    // macros 1-4 move something, 5-8 nothing
    expect(r.effects()).toEqual([magentaDark, magentaDark, magentaDark, magentaDark, off, off, off, off]);
    expect(r.led(NOTE.sceneLaunch)).toBe(COLOR.white);
  });

  it('the pads launch the decks\' slots, loop, jump, slip and stop; the scenes work as in the session', () => {
    const r = djRig();
    r.start();
    r.press(padNote(0, 2));
    r.press(padNote(4, 1));
    r.press(padNote(1, 0)); // 1 beat
    r.press(padNote(2, 2)); // ◀ by the chosen size
    r.press(padNote(7, 2)); // deck B ▶ by a phrase
    r.press(padNote(6, 3)); // deck B ■
    r.press(padNote(5, 3)); // deck B Slip
    r.press(padNote(3, 3)); // free
    r.press(NOTE.sceneLaunch);
    expect(r.engine.calls).toEqual([
      `slot ${r.a} 2`, `slot ${r.b} 1`, `loop ${r.a} 1`, `jump ${r.a} -1`, `jump ${r.b} 32`, `stop ${r.b}`, 'scene 0',
    ]);
    expect(r.controls().slips(r.b)).toBe(true);
    expect(r.row(3, 'B')[0]).toBe(COLOR.amber);
    expect(r.row(0)[0]).toBe(white); // the size chosen
  });

  it('the buttons below the first column of each half are its deck\'s; the others do nothing', () => {
    const r = djRig();
    r.start();
    r.press(NOTE.clipStop, 0);
    r.press(NOTE.clipStop, 4);
    r.press(NOTE.clipStop, 1);
    r.press(NOTE.solo, 4);
    r.press(NOTE.activator, 2);
    expect(r.engine.calls).toEqual([`stop ${r.a}`, `stop ${r.b}`]);
    expect(r.store.project.track(r.b)?.mixer.solo).toBe(true);
    expect(r.store.project.tracks.map(t => t.mixer.mute)).toEqual([false, false, false]);
    expect([r.led(NOTE.solo, 4), r.led(NOTE.activator, 0), r.led(NOTE.activator, 1)]).toEqual([ON, ON, 0]);
    expect([r.led(NOTE.crossfadeAssign, 0), r.led(NOTE.crossfadeAssign, 4)]).toEqual([CROSSFADE_LED.A, CROSSFADE_LED.B]);
  });

  it('the knobs above are the decks\' macros 1-4, the faders the volume and macros 5-7; with Shift they\'re the session\'s', () => {
    const r = djRig();
    r.start();
    expect([r.ring(CC.trackRing), r.ring(CC.trackRing + 3), r.ring(CC.trackRing + 4)]).toEqual([RING.volume, RING.volume, RING.off]);
    r.advance(1000);
    r.cc(CC.trackKnob, 100);
    r.cc(CC.trackFader, dbToFader(-6), 0);
    r.cc(CC.trackFader, 127, 1); // macro 5
    r.cc(CC.trackFader, dbToFader(-12), 4);
    r.cc(CC.trackKnob + 5, 20); // deck B has no rack
    r.apc.tick();
    expect([r.deckMacro(0), r.deckMacro(4)]).toEqual([100, 127]);
    expect(r.store.project.track(r.a)?.mixer.volumeDb).toBeCloseTo(-6, 0);
    expect(r.store.project.track(r.b)?.mixer.volumeDb).toBeCloseTo(-12, 0);
    expect(r.store.project.tracks.map(t => t.mixer.pan)).toEqual([0, 0, 0]);
    r.press(NOTE.shift);
    r.cc(CC.trackKnob + 1, 0);
    r.apc.tick();
    r.release(NOTE.shift);
    expect(r.store.project.tracks[1].mixer.pan).toBe(knobToPan(0));
  });

  it('a Button effect is on while its pad is held; with Shift it latches until pressed again; holding isn\'t an undo step', () => {
    const r = djRig();
    r.start();
    const steps = r.store.undoLabel;
    r.press(padNote(0, 4));
    expect([r.master(0), r.effects()[0]]).toEqual([127, magenta]);
    r.release(padNote(0, 4));
    expect([r.master(0), r.effects()[0]]).toEqual([0, magentaDark]);
    r.press(NOTE.shift);
    r.press(padNote(0, 4));
    r.release(padNote(0, 4));
    r.release(NOTE.shift);
    // latched it pulses between bright and dark magenta
    expect(r.master(0)).toBe(127);
    expect(r.out.filter(m => m[1] === padNote(0, 4)).slice(-2)).toEqual([[0x90, padNote(0, 4), magenta], [0x90 | (ANIMATION.pulse + 2), padNote(0, 4), magentaDark]]);
    r.press(padNote(0, 4));
    r.release(padNote(0, 4));
    expect(r.master(0)).toBe(0);
    expect(r.store.undoLabel).toBe(steps);
  });

  it('a Toggle effect turns on and off at each press, a Knob one goes to the top and back, a Spring one is held for its return', () => {
    const r = djRig();
    r.start();
    r.press(padNote(1, 4));
    r.release(padNote(1, 4));
    expect([r.master(1), r.effects()[1]]).toEqual([127, magenta]);
    r.press(padNote(1, 4));
    expect(r.master(1)).toBe(0);
    r.press(padNote(2, 4));
    expect(r.master(2)).toBe(127);
    r.release(padNote(2, 4));
    expect(r.master(2)).toBe(40);
    r.press(padNote(3, 4));
    expect(r.master(3)).toBe(127);
    r.release(padNote(3, 4));
    expect(r.holds).toEqual([`${MASTER} ${r.masterRack} 3 down`, `${MASTER} ${r.masterRack} 3 up`]);
  });

  it('the arrows scroll the decks\' slots four at a time with Shift; Shift shows the block map but for the effects', () => {
    const r = djRig();
    r.start();
    r.press(NOTE.down);
    r.press(NOTE.down);
    r.press(NOTE.down);
    expect(r.ui.sessionRing?.scene).toBe(3);
    expect(r.colors(0)).toEqual([off, off, off, RED]);
    r.press(padNote(0, 3));
    expect(r.engine.calls).toEqual([`slot ${r.a} 6`]);
    r.press(NOTE.shift);
    expect(r.pad(padNote(0, 0))?.color).toBe(COLOR.white);
    expect(r.effects()[0]).toBe(magentaDark);
    r.press(NOTE.up);
    r.release(NOTE.shift);
    expect(r.ui.sessionRing?.scene).toBe(0);
  });

  it('in a loop its size is bright yellow, ◀ ▶ sky blue, ■ red, and the same size lets go', () => {
    const r = djRig();
    r.engine.states.set(r.a, { playing: { slot: 2, elapsed: 5, loop: { start: 4, length: 4 } }, queued: null, followsArrangement: false });
    r.start();
    expect(r.colors(0)[2]).toBe(COLOR.green);
    expect([r.row(0), r.row(1), r.row(2), r.row(3)]).toEqual([[yellowDark, yellowDark, yellow], [yellowDark, yellowDark, yellowDark], [yellowDark, sky, sky], [amberDark, red, off]]);
    expect(r.row(2, 'B')).toEqual([yellowDark, skyDark, skyDark]);
    r.press(padNote(3, 2));
    r.press(padNote(3, 0));
    expect(r.engine.calls).toEqual([`jump ${r.a} 4`, `loop ${r.a} null`]);
  });

  it('Clip Stop and Select of each half\'s columns 2-4 play its deck\'s second rack, macros 1-6; with Shift they latch', () => {
    expect([deckEffect(NOTE.clipStop, 1), deckEffect(NOTE.trackSelect, 3), deckEffect(NOTE.clipStop, 5), deckEffect(NOTE.trackSelect, 6)]).toEqual([
      { side: 'A', index: 0 }, { side: 'A', index: 5 }, { side: 'B', index: 0 }, { side: 'B', index: 4 },
    ]);
    expect([deckEffect(NOTE.clipStop, 0), deckEffect(NOTE.trackSelect, 4), deckEffect(NOTE.solo, 1)]).toEqual([null, null, null]);
    const r = djRig();
    r.store.apply(addEffect(r.a, 'delay', 'Delay'));
    const delay = r.store.project.effectsOf(r.a).at(-1)?.id;
    if (!delay) throw new Error('no delay');
    r.store.apply(groupDevices(r.a, [delay]));
    const fxRack = r.store.project.chainRacksOf(r.a)[1].id;
    r.store.apply(mapMacro(r.a, fxRack, 0, delay, 'mix'));
    r.store.apply(mapMacro(r.a, fxRack, 4, delay, 'feedback'));
    r.store.apply(setMacroMode(r.a, fxRack, 0, 'button'));
    const fx = (i: number) => r.store.project.chainRacksOf(r.a)[1].macros[i].value;
    r.start();
    r.press(NOTE.clipStop, 1);
    expect([fx(0), r.led(NOTE.clipStop, 1)]).toEqual([127, STOP_LED.on]);
    r.release(NOTE.clipStop, 1);
    expect([fx(0), r.led(NOTE.clipStop, 1)]).toEqual([0, STOP_LED.off]);
    r.press(NOTE.shift);
    r.press(NOTE.trackSelect, 2); // macro 5
    r.release(NOTE.trackSelect, 2);
    r.press(NOTE.clipStop, 1);
    r.release(NOTE.clipStop, 1);
    r.release(NOTE.shift);
    expect([fx(4), r.led(NOTE.trackSelect, 2), fx(0), r.led(NOTE.clipStop, 1)]).toEqual([127, ON, 127, STOP_LED.blink]);
    r.press(NOTE.clipStop, 1);
    expect(fx(0)).toBe(0);
    r.press(NOTE.clipStop, 5); // deck B has no second rack
    expect(r.engine.calls).toEqual([]);
    expect(r.ui.track).not.toBe(r.a);
  });

  it('leaving the DJ view the controller is the session again; a held effect still lets go', () => {
    const r = djRig();
    r.start();
    r.press(padNote(0, 4));
    r.show(false);
    r.release(padNote(0, 4));
    expect(r.master(0)).toBe(0);
    expect(r.ui.sessionRing?.height).toBe(5);
    expect([0, 1, 2, 3, 4].map(row => r.pad(padNote(2, row))?.color)).toEqual([RED, off, RED, off, off]);
    r.press(padNote(2, 0));
    expect(r.engine.calls).toEqual([`slot ${r.a} 0`]);
  });
});
