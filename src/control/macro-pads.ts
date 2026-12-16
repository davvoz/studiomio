/* Pads that play a rack's macros as buttons, as the DJ view's switches do. A Button macro is on while
 * the pad is held; a Toggle one turns on and off at each press (an undo step, as on screen); a Knob
 * one goes to the top while held and back where it was on release; a Spring one is pulled to the top
 * and, released, returns by itself in its return time. Latched (Shift on the APC40) a held macro
 * stays on once the pad is released, until the pad is pressed again. Holding isn't an undo step. */
import type { DeviceId } from '../core/id';
import type { ChainOwner } from '../model/project';
import { isSwitchMacro, MACRO_MAX, macroMode, type Macro, type Rack } from '../model/rack';
import type { ProjectStore } from '../store/project-store';
import { setMacro } from '../store/rack-edits';

/** Who returns the spring macros (store/macro-springs): told when one is taken and let go. */
export interface SpringHolder {
  hold(owner: ChainOwner, rack: DeviceId, index: number, down: boolean): void;
}

/** A pad holding a macro: which, where it goes back to, and whether it's latched. */
interface Held {
  readonly owner: ChainOwner;
  readonly rack: DeviceId;
  readonly index: number;
  readonly rest: number;
  readonly spring: boolean;
  readonly latched: boolean;
}

export class MacroPads {
  /** By the pad holding it. */
  private readonly held = new Map<number, Held>();

  constructor(private readonly store: ProjectStore, private readonly springs?: SpringHolder) {}

  /** Pad `pad` pressed on macro `index` of `rack`: `latch` keeps it on once released. Pressed again
   *  while latched, it lets go. */
  press(pad: number, owner: ChainOwner, rack: Rack, index: number, latch: boolean): void {
    const latched = this.held.get(pad);
    if (latched) return this.letGo(pad, latched);
    const m = rack.macros[index];
    if (!m) return;
    const mode = macroMode(m);
    if (mode === 'toggle') {
      this.store.apply(setMacro(owner, rack.id, index, m.value > 0 ? 0 : MACRO_MAX));
      return;
    }
    const spring = mode === 'spring';
    this.held.set(pad, { owner, rack: rack.id, index, rest: mode === 'button' ? 0 : m.value, spring, latched: latch });
    if (spring) this.springs?.hold(owner, rack.id, index, true);
    this.set(owner, rack.id, index, MACRO_MAX);
  }

  /** Pad `pad` released: what it holds goes back, unless it's latched. */
  release(pad: number): void {
    const h = this.held.get(pad);
    if (h && !h.latched) this.letGo(pad, h);
  }

  /** How the pad's macro is: latched by the pad, on (held by it, or a switch that's on), or off. */
  light(pad: number, macro: Macro): 'off' | 'on' | 'latched' {
    const h = this.held.get(pad);
    if (h?.latched) return 'latched';
    return h || (isSwitchMacro(macro) && macro.value > 0) ? 'on' : 'off';
  }

  private letGo(pad: number, h: Held): void {
    this.held.delete(pad);
    if (!this.store.project.racksOf(h.owner).some(r => r.id === h.rack)) return; // the rack is gone
    if (h.spring) this.springs?.hold(h.owner, h.rack, h.index, false);
    else this.set(h.owner, h.rack, h.index, h.rest);
  }

  private set(owner: ChainOwner, rack: DeviceId, index: number, value: number): void {
    this.store.apply(setMacro(owner, rack, index, value), { transient: true });
  }
}
