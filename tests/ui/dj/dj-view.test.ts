// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { TrackId } from '../../../src/core/id';
import type { TrackSessionState } from '../../../src/engine/session';
import type { PlaybackEngine } from '../../../src/engine/playback-engine';
import { MASTER } from '../../../src/model/project';
import { addBus, addEffect, addTrack, setCrossfader, setMixer } from '../../../src/store/edits';
import { groupDevices, mapMacro, setMacro, setMacroMode } from '../../../src/store/rack-edits';
import { importSampleToSlot } from '../../../src/store/session-edits';
import { DjView } from '../../../src/ui/dj/dj-view';
import { PeakStore } from '../../../src/ui/waveform';
import { setup } from '../../helpers/fixtures';

/** Two audio tracks on sides A and B, each with clips in slots 0 and 2, and an engine that does nothing. */
function rig() {
  const s = setup({ audio: 2, sample: true });
  const sample = s.store.project.sample(s.sampleId)!;
  for (const i of [0, 1]) {
    s.store.apply(setMixer(s.track(i), { crossfade: i === 0 ? 'A' : 'B' }));
    s.store.apply(importSampleToSlot(sample, s.track(i), 0));
    s.store.apply(importSampleToSlot(sample, s.track(i), 2));
  }
  const states = new Map<TrackId, TrackSessionState>();
  const engine = {
    playing: false,
    launchSlot: vi.fn(), stopTrack: vi.fn(), liveLoop: vi.fn(), liveJump: vi.fn(), onSessionChange: vi.fn(),
    sessionState: (t: { id: TrackId }) => states.get(t.id) ?? { playing: null, queued: null, followsArrangement: true },
  };
  /** The clips whose audio is still being prepared. */
  const preparing = new Set<string>();
  const clips = { preparing: (clip: { id: string }) => preparing.has(clip.id) };
  const view = new DjView({ store: s.store, engine: engine as unknown as PlaybackEngine, peaks: new PeakStore(() => undefined), clips });
  const deck = (side: 'a' | 'b') => view.element.querySelector<HTMLElement>(`.dj-console-deck.side-${side}`)!;
  return { ...s, engine, states, view, deck, preparing };
}

describe('the DJ view', () => {
  it('without tracks on the crossfader explains how to make the decks', () => {
    const s = setup({ audio: 1 });
    const engine = { onSessionChange: vi.fn(), sessionState: vi.fn() } as unknown as PlaybackEngine;
    const view = new DjView({ store: s.store, engine, peaks: new PeakStore(() => undefined), clips: { preparing: () => false } });
    expect(view.element.querySelector('.dj-empty')?.textContent).toContain('side A');
    expect(view.element.querySelector('.dj-deck')).toBeNull();
  });

  it('in a live set of more than two tracks explains why there are no decks; buses don\'t count', () => {
    const r = rig();
    r.view.show(true);
    r.store.apply(addBus());
    expect(r.view.element.querySelectorAll('.dj-deck')).toHaveLength(2);
    expect(r.view.showsDecks).toBe(true);
    r.store.apply(addTrack('midi'));
    expect(r.view.element.querySelector('.dj-deck')).toBeNull();
    expect(r.view.element.querySelector('.dj-empty')?.textContent).toContain('This project has 3 tracks');
    expect(r.view.showsDecks).toBe(false);
  });

  it('shows a deck per side, with its wave, overview and the clips of its slots, which a click launches', () => {
    const r = rig();
    expect(r.view.element.querySelectorAll('.dj-deck canvas.dj-wave')).toHaveLength(2);
    expect(r.view.element.querySelectorAll('.dj-deck canvas.dj-overview')).toHaveLength(2);
    const clips = r.deck('b').querySelectorAll<HTMLButtonElement>('.dj-clip');
    expect(clips).toHaveLength(2);
    clips[1].click();
    expect(r.engine.launchSlot).toHaveBeenCalledWith(r.track(1), 2);
    r.deck('a').querySelector<HTMLButtonElement>('.dj-stop')!.click();
    expect(r.engine.stopTrack).toHaveBeenCalledWith(r.track(0));
  });

  it('a clip button pulses while its audio is being prepared, then stops', async () => {
    const r = rig();
    r.view.show(true);
    const second = r.store.project.track(r.track(1))!.slots[2]!;
    r.preparing.add(second.id);
    const buttons = () => [...r.deck('b').querySelectorAll<HTMLButtonElement>('.dj-clip')];
    await vi.waitFor(() => expect(buttons().map(b => b.classList.contains('preparing'))).toEqual([false, true]));
    r.preparing.delete(second.id);
    await vi.waitFor(() => expect(buttons()[1].classList.contains('preparing')).toBe(false));
  });

  it('a loop size loops the deck, again lets it go; slip goes with the letting go', () => {
    const r = rig();
    const sizes = [...r.deck('a').querySelectorAll<HTMLButtonElement>('.dj-loop')];
    expect(sizes.map(b => b.textContent)).toEqual(['1/4', '1/2', '1', '2', '4', '8', '16']);
    sizes[4].click();
    expect(r.engine.liveLoop).toHaveBeenLastCalledWith(r.track(0), 16, false);
    r.states.set(r.track(0), { playing: { slot: 0, elapsed: 3, loop: { start: 0, length: 16 } }, queued: null, followsArrangement: false });
    const slip = r.deck('a').querySelector<HTMLButtonElement>('.dj-slip')!;
    slip.click();
    expect(slip.classList.contains('on')).toBe(true);
    sizes[4].click();
    expect(r.engine.liveLoop).toHaveBeenLastCalledWith(r.track(0), null, true);
    sizes[0].click(); // another size changes the loop
    expect(r.engine.liveLoop).toHaveBeenLastCalledWith(r.track(0), 1, true);
    r.deck('b').querySelectorAll<HTMLButtonElement>('.dj-loop')[2].click(); // deck B: its own slip, off
    expect(r.engine.liveLoop).toHaveBeenLastCalledWith(r.track(1), 4, false);
  });

  it('◀ ▶ move the loop by its size; without a loop they jump by the size last chosen, a phrase at first', () => {
    const r = rig();
    const [back, ahead] = r.deck('a').querySelectorAll<HTMLButtonElement>('.dj-jump');
    ahead.click();
    expect(r.engine.liveJump).toHaveBeenLastCalledWith(r.track(0), 32); // 8 bars
    r.deck('a').querySelectorAll<HTMLButtonElement>('.dj-loop')[3].click(); // 2 bars chosen
    back.click();
    expect(r.engine.liveJump).toHaveBeenLastCalledWith(r.track(0), -8);
    r.states.set(r.track(0), { playing: { slot: 0, elapsed: 3, loop: { start: 0, length: 2 } }, queued: null, followsArrangement: false });
    ahead.click();
    expect(r.engine.liveJump).toHaveBeenLastCalledWith(r.track(0), 2);
  });

  it('a deck\'s fader and the crossfader move the project, and follow it', () => {
    const r = rig();
    const fader = r.deck('a').querySelector<HTMLInputElement>('.dj-fader input')!;
    fader.value = '-6';
    fader.dispatchEvent(new Event('input'));
    expect(r.store.project.track(r.track(0))!.mixer.volumeDb).toBe(-6);
    const xf = r.view.element.querySelector<HTMLInputElement>('input.crossfader')!;
    r.store.apply(setCrossfader(-0.5));
    expect(Number(xf.value)).toBe(-0.5);
    xf.value = '1';
    xf.dispatchEvent(new Event('input'));
    expect(r.store.project.crossfader).toBe(1);
  });

  it('shows the macros of the deck\'s first rack and of the master\'s, buttons as keys', () => {
    const r = rig();
    expect(r.deck('a').querySelector('.dj-macros')).toBeNull();
    r.store.apply(addEffect(r.track(0), 'delay', 'Delay'));
    const delay = r.store.project.track(r.track(0))!.effects[0].id;
    r.store.apply(groupDevices(r.track(0), [delay]));
    r.store.apply(addEffect(MASTER, 'tapeStop', 'Tape Stop'));
    r.store.apply(groupDevices(MASTER, [r.store.project.masterEffects[0].id]));
    const masterRack = r.store.project.masterRacks[0].id;
    r.store.apply(mapMacro(MASTER, masterRack, 0, masterRackEffect(r), 'stop'));
    r.store.apply(setMacroMode(MASTER, masterRack, 0, 'button'));
    expect(r.deck('a').querySelectorAll('.dj-macros .macro')).toHaveLength(8);
    const key = r.view.element.querySelector<HTMLButtonElement>('.dj-master .macro-key.button')!;
    key.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1 }));
    expect(r.store.project.masterRacks[0].macros[0].value).toBe(127);
    // a held button undoes itself: it isn't an undo step
    expect(r.store.undoLabel).not.toBe('Macro');
    // a macro moved elsewhere (a controller) is followed
    const rack = r.store.project.racksOf(r.track(0))[0].id;
    r.store.apply(setMacro(r.track(0), rack, 2, 90));
    expect(r.deck('a').querySelectorAll('.dj-macros .macro')[2].querySelector('.knob-readout')!.textContent).toBe('90');
  });
});

const masterRackEffect = (r: ReturnType<typeof rig>) => r.store.project.masterEffects[0].id;
