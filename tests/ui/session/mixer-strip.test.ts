// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { UiState } from '../../../src/ui/ui-state';
import { MeterBoard } from '../../../src/ui/meters/meter-board';
import { MasterStripView, TrackStrip } from '../../../src/ui/session/mixer-strip';
import { setup } from '../../helpers/fixtures';

describe('the crossfader in the session mixer', () => {
  it('A and B put the track on a side (again: on neither); the master\'s fader moves it, a double click to the middle', () => {
    const s = setup({ midi: 1 });
    const t = s.track(0);
    const actions = { ui: new UiState(), openDevices: () => {} };
    const meters = new MeterBoard(() => null);
    const strip = new TrackStrip(t, s.store, actions, meters);
    const master = new MasterStripView(s.store, actions, meters);
    const button = (side: string) => strip.element.querySelector<HTMLButtonElement>(`.xfade-${side}`)!;
    const update = () => {
      strip.update(s.store.project.track(t)!, s.store.project.buses);
      master.update(s.store.project);
    };
    const lit = () => ['a', 'b'].filter(x => button(x).classList.contains('on'));
    button('a').click();
    update();
    expect(s.store.project.track(t)!.mixer.crossfade).toBe('A');
    expect(lit()).toEqual(['a']);
    button('b').click();
    update();
    expect(lit()).toEqual(['b']);
    button('b').click();
    update();
    expect(s.store.project.track(t)!.mixer.crossfade).toBeUndefined();
    expect(lit()).toEqual([]);

    const fader = master.element.querySelector<HTMLInputElement>('input.crossfader')!;
    fader.value = '-0.6';
    fader.dispatchEvent(new Event('input'));
    fader.value = '-1';
    fader.dispatchEvent(new Event('input'));
    fader.dispatchEvent(new Event('change'));
    expect(s.store.project.crossfader).toBe(-1);
    s.store.undo(); // the drag is a single step
    expect(s.store.project.crossfader).toBe(0);
    s.store.redo();
    fader.dispatchEvent(new Event('dblclick'));
    update();
    expect(s.store.project.crossfader).toBe(0);
    expect(fader.value).toBe('0');
  });
});
