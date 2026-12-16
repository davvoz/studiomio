import { describe, expect, it } from 'vitest';
import type { DeviceId } from '../../src/core/id';
import { paramSpec } from '../../src/devices/device-type';
import { paramFromUnit } from '../../src/devices/params';
import { instrumentType } from '../../src/devices/registry';
import { INSTRUMENT_DEVICE } from '../../src/model/envelope';
import { MASTER } from '../../src/model/project';
import {
  chainItems, checkRacks, macroIndex, macroOf, macroParam, moveDevice as layoutMove, newRack, parentOf, rackOf, type ChainItem, type DeviceKey,
} from '../../src/model/rack';
import type { MidiTrack } from '../../src/model/track';
import { ProjectCodec } from '../../src/persistence/project-codec';
import { addEffect, loadEffectPreset, moveEffect, removeEffect, setInstrument } from '../../src/store/edits';
import {
  addEffectToRack, groupDevices, mapMacro, moveDevice, moveRack, nestRack, removeRack, renameMacro, setMacro, setMacroMode,
  setMappingRange, ungroupRack, unmapParam,
} from '../../src/store/rack-edits';
import { setup } from '../helpers/fixtures';

/** A MIDI track with three Delays: [instrument, a, b, c]. */
function rig() {
  const s = setup({ midi: 1 });
  const t = s.track(0);
  for (let i = 0; i < 3; i++) s.store.apply(addEffect(t, 'delay', 'Delay'));
  const track = () => s.store.project.tracks[0] as MidiTrack;
  const [a, b, c] = track().effects.map(e => e.id);
  const fx = (id: DeviceId) => track().effects.find(e => e.id === id)!;
  const order = () => track().chainKeys;
  const racks = () => track().racks;
  return { ...s, t, track, a, b, c, fx, order, racks };
}

describe('rack: groups', () => {
  it('Ctrl+G: consecutive devices become a rack with 8 macros; it can be undone; it can be ungrouped', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.b, r.a]));
    expect(r.racks()).toHaveLength(1);
    const rack = r.racks()[0];
    expect(rack.devices).toEqual([r.a, r.b]);
    expect(rack.macros).toHaveLength(8);
    expect(r.store.undoLabel).toBe('Group into a rack');
    expect(chainItems(r.order(), r.racks()).map(x => (x.kind === 'rack' ? 'rack' : x.key))).toEqual([INSTRUMENT_DEVICE, 'rack', r.c]);
    r.store.undo();
    expect(r.racks()).toEqual([]);
    r.store.redo();
    r.store.apply(ungroupRack(r.t, rack.id));
    expect(r.racks()).toEqual([]);
    expect(r.order()).toEqual([INSTRUMENT_DEVICE, r.a, r.b, r.c]); // the devices stay where they are
  });

  it('the racks in the order of the chain: those not inside another, whatever order they were made in', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.c]));
    r.store.apply(groupDevices(r.t, [r.a, r.b]));
    r.store.apply(groupDevices(r.t, [r.a])); // inside the second one
    const [ab, c] = [rackOf(r.racks(), r.b), rackOf(r.racks(), r.c)];
    expect(r.racks()[0]).toBe(ab); // the bigger first
    expect(r.store.project.chainRacksOf(r.t)).toEqual([ab, c]);
  });

  it('Instrument Rack: the instrument with its effects', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [INSTRUMENT_DEVICE, r.a]));
    expect(r.racks()[0].devices).toEqual([INSTRUMENT_DEVICE, r.a]);
    expect(() => r.store.apply(removeRack(r.t, r.racks()[0].id))).toThrow(/instrument/);
  });

  it('◂: an effect enters an Instrument Rack with only the instrument', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [INSTRUMENT_DEVICE]));
    r.store.apply(moveDevice(r.t, r.a, -1));
    expect([r.order(), r.racks()[0].devices]).toEqual([[INSTRUMENT_DEVICE, r.a, r.b, r.c], [INSTRUMENT_DEVICE, r.a]]);
    // outside a rack, instead, it doesn't go in front of the instrument
    r.store.apply(ungroupRack(r.t, r.racks()[0].id));
    r.store.apply(moveDevice(r.t, r.a, -1));
    expect(r.order()).toEqual([INSTRUMENT_DEVICE, r.a, r.b, r.c]);
  });

  it('non-consecutive devices aren\'t grouped, nor a piece of a rack with something outside', () => {
    const r = rig();
    expect(() => r.store.apply(groupDevices(r.t, [r.a, r.c]))).toThrow(/consecutive/);
    r.store.apply(groupDevices(r.t, [r.a, r.b]));
    expect(() => r.store.apply(groupDevices(r.t, [r.b, r.c]))).toThrow(/piece of a rack/);
  });

  it('the rules: a rack with scattered devices isn\'t valid', () => {
    const rack = newRack('r' as DeviceId, ['a', 'c'] as DeviceKey[]);
    expect(() => checkRacks(['a', 'b', 'c'] as DeviceKey[], [rack])).toThrow(/consecutive/);
    expect(() => checkRacks(['a', 'c', 'b'] as DeviceKey[], [rack])).not.toThrow();
  });

  it('◂ ▸: inside the rack they swap; from the edge they leave, next to it they enter, and the sound doesn\'t change order', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.a, r.b]));
    const id = r.racks()[0].id;
    r.store.apply(moveDevice(r.t, r.a, 1));
    expect([r.order(), r.racks()[0].devices]).toEqual([[INSTRUMENT_DEVICE, r.b, r.a, r.c], [r.b, r.a]]);
    r.store.apply(moveDevice(r.t, r.a, 1)); // from the right edge: it leaves
    expect([r.order(), r.racks()[0].devices]).toEqual([[INSTRUMENT_DEVICE, r.b, r.a, r.c], [r.b]]);
    r.store.apply(moveDevice(r.t, r.c, -1)); // c swaps with a
    r.store.apply(moveDevice(r.t, r.c, -1)); // c next to the rack: it goes in
    expect([r.order(), r.racks()[0].devices]).toEqual([[INSTRUMENT_DEVICE, r.b, r.c, r.a], [r.b, r.c]]);
    // the whole rack moves past the element next to it, but not before the instrument
    r.store.apply(moveRack(r.t, id, 1));
    expect(r.order()).toEqual([INSTRUMENT_DEVICE, r.a, r.b, r.c]);
    r.store.apply(moveRack(r.t, id, -1));
    r.store.apply(moveRack(r.t, id, -1));
    expect(r.order()).toEqual([INSTRUMENT_DEVICE, r.b, r.c, r.a]);
    // alone in a rack, a device drags the rack along
    const lone = layoutMove([INSTRUMENT_DEVICE, r.a, r.b] as DeviceKey[], [newRack('x' as DeviceId, [r.b])], r.b, -1);
    expect(lone.order).toEqual([INSTRUMENT_DEVICE, r.b, r.a]);
    expect(lone.racks[0].devices).toEqual([r.b]);
  });

  it('a removed effect leaves the rack and the macros; the empty rack disappears', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.a, r.b]));
    const id = r.racks()[0].id;
    r.store.apply(mapMacro(r.t, id, 0, r.a, 'mix'));
    r.store.apply(removeEffect(r.t, r.a));
    expect(r.racks()[0].devices).toEqual([r.b]);
    expect(r.racks()[0].macros[0].mappings).toEqual([]);
    r.store.apply(removeEffect(r.t, r.b));
    expect(r.racks()).toEqual([]);
  });

  it('an effect added to the rack goes at its end; a deleted rack takes its effects away', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.a]));
    const id = r.racks()[0].id;
    r.store.apply(addEffectToRack(r.t, id, 'delay', 'Delay'));
    const added = r.racks()[0].devices[1];
    expect(r.order()).toEqual([INSTRUMENT_DEVICE, r.a, added, r.b, r.c]);
    r.store.apply(removeRack(r.t, id));
    expect(r.order()).toEqual([INSTRUMENT_DEVICE, r.b, r.c]);
    expect(r.racks()).toEqual([]);
  });

  it('moving an effect by index inside someone else\'s rack isn\'t allowed', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.a, r.b]));
    expect(() => r.store.apply(moveEffect(r.t, r.c, 1))).toThrow(/consecutive/);
  });
});

describe('rack: macro', () => {
  it('a macro moves the mapped parameters between minimum and maximum; the first mapped doesn\'t jump', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.a, r.b]));
    const id = r.racks()[0].id;
    r.store.apply(mapMacro(r.t, id, 0, r.a, 'mix')); // mix 30 (0..100): the macro goes to 30% of 127
    expect(r.racks()[0].macros[0].value).toBeCloseTo(0.3 * 127, 9);
    expect(r.fx(r.a).params.mix).toBe(30);
    r.store.apply(mapMacro(r.t, id, 0, r.b, 'feedback')); // the second follows the macro
    expect(r.fx(r.b).params.feedback).toBe(Math.round(0.3 * 95));
    r.store.apply(setMacro(r.t, id, 0, 127));
    expect([r.fx(r.a).params.mix, r.fx(r.b).params.feedback]).toEqual([100, 95]);
    r.store.apply(setMappingRange(r.t, r.a, 'mix', { min: 80, max: 20 })); // al contrario
    expect(r.fx(r.a).params.mix).toBe(20);
    r.store.apply(setMacro(r.t, id, 0, 0));
    expect([r.fx(r.a).params.mix, r.fx(r.b).params.feedback]).toEqual([80, 0]);
    r.store.apply(setMacro(r.t, id, 0, 63.5));
    expect(r.fx(r.a).params.mix).toBeCloseTo(50, 9);
    expect(r.store.undoLabel).toBe('Macro');
  });

  it('a macro on a logarithmic parameter follows the knob (in octaves), and on the choices it snaps', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [INSTRUMENT_DEVICE, r.a]));
    const id = r.racks()[0].id;
    const cutoff = paramSpec(instrumentType('analog')!, 'cutoff')!;
    r.store.apply(mapMacro(r.t, id, 1, INSTRUMENT_DEVICE, 'cutoff'));
    r.store.apply(setMacro(r.t, id, 1, 127 / 2));
    expect(r.track().instrument.params.cutoff).toBeCloseTo(paramFromUnit(cutoff, 0.5), 6);
    r.store.apply(mapMacro(r.t, id, 2, r.a, 'pingPong'));
    r.store.apply(setMacro(r.t, id, 2, 70));
    expect(r.fx(r.a).params.pingPong).toBe(1);
    r.store.apply(setMacro(r.t, id, 2, 50));
    expect(r.fx(r.a).params.pingPong).toBe(0);
  });

  it('a parameter goes on a single macro; it\'s removed; only parameters of the rack', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.a]));
    const id = r.racks()[0].id;
    r.store.apply(mapMacro(r.t, id, 0, r.a, 'mix'));
    r.store.apply(mapMacro(r.t, id, 3, r.a, 'mix'));
    expect(r.racks()[0].macros.map(m => m.mappings.length)).toEqual([0, 0, 0, 1, 0, 0, 0, 0]);
    r.store.apply(unmapParam(r.t, r.a, 'mix'));
    expect(r.racks()[0].macros[3].mappings).toEqual([]);
    expect(() => r.store.apply(mapMacro(r.t, id, 0, r.b, 'mix'))).toThrow(/rack's devices/);
    expect(() => r.store.apply(mapMacro(r.t, id, 0, r.a, 'none'))).toThrow(/not found/);
  });

  it('a preset doesn\'t move the mapped parameters; another instrument loses the mappings', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [INSTRUMENT_DEVICE, r.a]));
    const id = r.racks()[0].id;
    r.store.apply(mapMacro(r.t, id, 0, r.a, 'feedback'));
    r.store.apply(mapMacro(r.t, id, 1, INSTRUMENT_DEVICE, 'cutoff'));
    r.store.apply(setMacro(r.t, id, 0, 0));
    r.store.apply(loadEffectPreset(r.t, r.a, 'Dub', { feedback: 75, mix: 40 }));
    expect(r.fx(r.a).params).toMatchObject({ feedback: 0, mix: 40 });
    r.store.apply(setInstrument(r.t, { type: 'drums', preset: null, params: {} }));
    expect(r.racks()[0].macros[1].mappings).toEqual([]);
    expect(r.racks()[0].macros[0].mappings).toHaveLength(1);
  });

  it('the macros\' names: their own, or the first mapped parameter; the macros as parameters', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.a]));
    const id = r.racks()[0].id;
    r.store.apply(renameMacro(r.t, id, 2, 'Space'));
    expect(r.racks()[0].macros[2].name).toBe('Space');
    expect([macroParam(0), macroIndex('macro8'), macroIndex('cutoff')]).toEqual(['macro1', 7, -1]);
  });

  it('the master too has the racks', () => {
    const r = rig();
    r.store.apply(addEffect(MASTER, 'delay', 'Delay'));
    const m = r.store.project.masterEffects[0].id;
    r.store.apply(groupDevices(MASTER, [m]));
    const id = r.store.project.masterRacks[0].id;
    r.store.apply(mapMacro(MASTER, id, 0, m, 'mix'));
    r.store.apply(setMacro(MASTER, id, 0, 127));
    expect(r.store.project.masterEffects[0].params.mix).toBe(100);
    r.store.apply(removeEffect(MASTER, m));
    expect(r.store.project.masterRacks).toEqual([]);
  });

  it('they\'re saved and reopened; a version 7 file opens without racks', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [INSTRUMENT_DEVICE, r.a]));
    const id = r.racks()[0].id;
    r.store.apply(mapMacro(r.t, id, 0, r.a, 'mix'));
    r.store.apply(setMappingRange(r.t, r.a, 'mix', { min: 10, max: 60 }));
    r.store.apply(renameMacro(r.t, id, 0, 'Wet'));
    const codec = new ProjectCodec();
    const back = codec.parse(codec.stringify(r.store.project));
    expect(back.tracks[0].racks).toEqual(r.racks());
    const json = JSON.parse(codec.stringify(r.store.project));
    json.version = 7;
    delete json.tracks[0].racks;
    expect(codec.decode(json).tracks[0].racks).toEqual([]);
  });
});

describe('rack: toggle and button macros', () => {
  /** A rack with the Delay `a` and the Tape Stop. */
  function rigWithStop() {
    const r = rig();
    r.store.apply(addEffect(r.t, 'tapeStop', 'Tape Stop'));
    const stop = r.track().effects[3].id;
    r.store.apply(groupDevices(r.t, [r.c, stop]));
    return { ...r, stop, id: r.racks()[0].id, macro: (i: number) => r.racks()[0].macros[i] };
  }

  it('a switch mapped to an empty macro turns it into a toggle', () => {
    const r = rigWithStop();
    r.store.apply(mapMacro(r.t, r.id, 0, r.stop, 'stop'));
    expect(r.macro(0)).toMatchObject({ mode: 'toggle', value: 0 });
    // another parameter on the same macro goes to the end of its travel
    r.store.apply(mapMacro(r.t, r.id, 0, r.c, 'mix'));
    expect(r.fx(r.c).params.mix).toBe(0);
    r.store.apply(setMacro(r.t, r.id, 0, 127));
    expect([r.fx(r.stop).params.stop, r.fx(r.c).params.mix]).toEqual([1, 100]);
  });

  it('the choices with more options and the macros already used stay as they are', () => {
    const r = rigWithStop();
    r.store.apply(mapMacro(r.t, r.id, 0, r.stop, 'curve')); // three curves
    expect(r.macro(0).mode).toBeUndefined();
    r.store.apply(mapMacro(r.t, r.id, 1, r.c, 'mix'));
    r.store.apply(mapMacro(r.t, r.id, 1, r.stop, 'stop'));
    expect(r.macro(1).mode).toBeUndefined();
  });

  it('toggle and button snap: on from halfway up, off below', () => {
    const r = rigWithStop();
    r.store.apply(mapMacro(r.t, r.id, 0, r.c, 'mix'));
    r.store.apply(setMacro(r.t, r.id, 0, 80));
    r.store.apply(setMacroMode(r.t, r.id, 0, 'toggle'));
    expect([r.macro(0).value, r.fx(r.c).params.mix]).toEqual([127, 100]);
    expect(r.store.undoLabel).toBe('Macro: Toggle');
    r.store.apply(setMacro(r.t, r.id, 0, 40));
    expect(r.macro(0).value).toBe(0);
    r.store.apply(setMacro(r.t, r.id, 0, 64));
    expect(r.macro(0).value).toBe(127);
    // the button starts off; back to a knob it no longer has the kind
    r.store.apply(setMacroMode(r.t, r.id, 0, 'button'));
    expect([r.macro(0).value, r.fx(r.c).params.mix]).toEqual([0, 0]);
    r.store.apply(setMacroMode(r.t, r.id, 0, 'knob'));
    expect('mode' in r.macro(0)).toBe(false);
    r.store.apply(setMacro(r.t, r.id, 0, 40));
    expect(r.macro(0).value).toBe(40);
  });

  it('the button held down doesn\'t enter the history', () => {
    const r = rigWithStop();
    r.store.apply(mapMacro(r.t, r.id, 0, r.c, 'mix'));
    r.store.apply(setMacroMode(r.t, r.id, 0, 'button'));
    const label = r.store.undoLabel;
    r.store.apply(setMacro(r.t, r.id, 0, 127), { transient: true });
    expect(r.fx(r.c).params.mix).toBe(100);
    r.store.apply(setMacro(r.t, r.id, 0, 0), { transient: true });
    expect(r.store.undoLabel).toBe(label);
    r.store.undo();
    expect(r.macro(0).mode).toBeUndefined(); // the last step was the kind change
  });

  it('the kind is saved (the knobs don\'t write it); an unknown kind is a knob', () => {
    const r = rigWithStop();
    r.store.apply(mapMacro(r.t, r.id, 0, r.stop, 'stop'));
    r.store.apply(setMacroMode(r.t, r.id, 1, 'button'));
    const codec = new ProjectCodec();
    const json = JSON.parse(codec.stringify(r.store.project));
    const macros = json.tracks[0].racks[0].macros;
    expect(macros.slice(0, 3).map((m: { mode?: string }) => m.mode)).toEqual(['toggle', 'button', undefined]);
    expect(codec.decode(json).tracks[0].racks).toEqual(r.racks());
    macros[0].mode = 'lever';
    expect(codec.decode(json).tracks[0].racks[0].macros[0].mode).toBeUndefined();
  });
});

describe('racks inside racks', () => {
  /** What the chain is like: the devices, and the racks as lists of theirs. */
  const shape = (r: ReturnType<typeof rig>): unknown[] => {
    const racks = r.racks();
    const show = (items: ChainItem[]): unknown[] =>
      items.map(x => (x.kind === 'device' ? x.key : show(chainItems(r.order(), racks, x.rack))));
    return show(chainItems(r.order(), racks));
  };

  /** [instrument, outer(inner(a, b), c)]. */
  function nested() {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.a, r.b]));
    const inner = r.racks()[0].id;
    r.store.apply(groupDevices(r.t, [r.a, r.b, r.c]));
    const outer = r.racks().find(x => x.id !== inner)!.id;
    const rack = (id: DeviceId) => r.racks().find(x => x.id === id)!;
    return { ...r, inner, outer, rack };
  }

  it('Ctrl+G on a rack and a device: the rack goes inside the new one; inside a rack, the new one goes inside it', () => {
    const r = nested();
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [[r.a, r.b], r.c]]);
    expect(parentOf(r.racks(), r.rack(r.inner))?.id).toBe(r.outer);
    expect(rackOf(r.racks(), r.a)?.id).toBe(r.inner);
    expect(rackOf(r.racks(), r.c)?.id).toBe(r.outer);
    // a single device, inside the inner rack
    r.store.apply(groupDevices(r.t, [r.b]));
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [[r.a, [r.b]], r.c]]);
    // the same devices as a rack: the new one goes around it
    r.store.apply(groupDevices(r.t, [r.a, r.b, r.c]));
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [[[r.a, [r.b]], r.c]]]);
    expect(() => checkRacks(r.order(), r.racks())).not.toThrow();
  });

  it('the outer ungrouped, the inner stays; the inner ungrouped, its devices stay in the outer', () => {
    const r = nested();
    r.store.apply(ungroupRack(r.t, r.inner));
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [r.a, r.b, r.c]]);
    r.store.undo();
    r.store.apply(ungroupRack(r.t, r.outer));
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [r.a, r.b], r.c]);
  });

  it('an outer macro moves the parameters inside and the inner macros, which move theirs', () => {
    const r = nested();
    r.store.apply(mapMacro(r.t, r.inner, 0, r.a, 'mix')); // mix 30: the inner macro goes to 30%
    r.store.apply(mapMacro(r.t, r.outer, 0, r.inner, macroParam(0)));
    // the outer macro takes the position of the inner one: no jumps
    expect(r.rack(r.outer).macros[0].value).toBeCloseTo(0.3 * 127, 9);
    expect(r.fx(r.a).params.mix).toBeCloseTo(30, 9);
    r.store.apply(setMacro(r.t, r.outer, 0, 127));
    expect(r.rack(r.inner).macros[0].value).toBe(127);
    expect(r.fx(r.a).params.mix).toBe(100);
    r.store.apply(setMappingRange(r.t, r.inner, macroParam(0), { min: 0, max: 63.5 }));
    expect(r.fx(r.a).params.mix).toBeCloseTo(50, 9);
    // the mapped inner macro can't be turned by itself: the outer one moves it
    r.store.apply(setMacro(r.t, r.inner, 0, 0));
    expect(r.rack(r.inner).macros[0].value).toBe(63.5);
    expect(macroOf(r.racks(), r.inner, macroParam(0))).toMatchObject({ rack: { id: r.outer }, index: 0 });
    // a parameter inside also directly; it goes on a single macro, also between different racks
    r.store.apply(mapMacro(r.t, r.inner, 1, r.b, 'feedback'));
    r.store.apply(mapMacro(r.t, r.outer, 1, r.b, 'feedback'));
    expect(r.rack(r.inner).macros[1].mappings).toEqual([]);
    expect(macroOf(r.racks(), r.b, 'feedback')).toMatchObject({ rack: { id: r.outer }, index: 1 });
    // the macros of an outer rack aren't mapped, nor those of the rack itself
    expect(() => r.store.apply(mapMacro(r.t, r.inner, 2, r.outer, macroParam(0)))).toThrow(/rack's devices/);
    expect(() => r.store.apply(mapMacro(r.t, r.inner, 2, r.inner, macroParam(1)))).toThrow(/rack's devices/);
  });

  it('the inner rack ungrouped or removed, the mappings on its macros disappear', () => {
    const r = nested();
    r.store.apply(mapMacro(r.t, r.outer, 0, r.inner, macroParam(2)));
    r.store.apply(ungroupRack(r.t, r.inner));
    expect(r.rack(r.outer).macros[0].mappings).toEqual([]);
    r.store.undo();
    r.store.apply(removeEffect(r.t, r.a));
    r.store.apply(removeEffect(r.t, r.b));
    expect(r.racks().map(x => x.id)).toEqual([r.outer]);
    expect(r.rack(r.outer).macros[0].mappings).toEqual([]);
  });

  it('◂ ▸: a device leaves an inner rack into the outer rack, and from there enters the rack next to it', () => {
    const r = nested();
    r.store.apply(moveDevice(r.t, r.b, 1)); // from the edge of the inner rack: it leaves, it stays in the outer
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [[r.a], r.b, r.c]]);
    r.store.apply(moveDevice(r.t, r.c, -1)); // swaps with b
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [[r.a], r.c, r.b]]);
    r.store.apply(moveDevice(r.t, r.c, -1)); // next to the inner rack: it enters
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [[r.a, r.c], r.b]]);
    expect(() => checkRacks(r.order(), r.racks())).not.toThrow();
  });

  it('an inner rack moves among its neighbours, leaves from the edge, and goes inside the rack next to it', () => {
    const r = nested();
    r.store.apply(moveRack(r.t, r.inner, 1));
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [r.c, [r.a, r.b]]]);
    r.store.apply(mapMacro(r.t, r.outer, 0, r.a, 'mix'));
    r.store.apply(moveRack(r.t, r.inner, 1)); // from the edge: it leaves, and the outer macro no longer moves it
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [r.c], [r.a, r.b]]);
    expect(r.rack(r.outer).macros[0].mappings).toEqual([]);
    r.store.apply(nestRack(r.t, r.inner, -1)); // inside the previous rack, at the end
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [r.c, [r.a, r.b]]]);
    expect(r.order()).toEqual([INSTRUMENT_DEVICE, r.c, r.a, r.b]); // the sound doesn't change order
    expect(r.store.undoLabel).toBe('Put in the rack');
  });

  it('the only rack of a rack drags the outer one along', () => {
    const r = rig();
    r.store.apply(groupDevices(r.t, [r.a, r.b]));
    const inner = r.racks()[0].id;
    r.store.apply(groupDevices(r.t, [r.a, r.b]));
    r.store.apply(moveRack(r.t, inner, 1));
    expect(r.order()).toEqual([INSTRUMENT_DEVICE, r.c, r.a, r.b]);
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, r.c, [[r.a, r.b]]]);
  });

  it('an effect added to the inner rack is also in the outer one', () => {
    const r = nested();
    r.store.apply(addEffectToRack(r.t, r.inner, 'delay', 'Delay'));
    const added = r.rack(r.inner).devices[2];
    expect(r.order()).toEqual([INSTRUMENT_DEVICE, r.a, r.b, added, r.c]);
    expect(shape(r)).toEqual([INSTRUMENT_DEVICE, [[r.a, r.b, added], r.c]]);
    r.store.apply(removeRack(r.t, r.outer)); // with everything it has inside
    expect([r.order(), r.racks()]).toEqual([[INSTRUMENT_DEVICE], []]);
  });

  it('they are saved and reopened', () => {
    const r = nested();
    r.store.apply(mapMacro(r.t, r.outer, 0, r.inner, macroParam(0)));
    const codec = new ProjectCodec();
    expect(codec.parse(codec.stringify(r.store.project)).tracks[0].racks).toEqual(r.racks());
  });
});
