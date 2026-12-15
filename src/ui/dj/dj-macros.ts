/* A rack's macros in the DJ view: the 8 controls only (knobs, toggles, buttons), without the
 * rack's header and mappings, which stay in the device panel. A knob turned is one undo step; a
 * held button and a spring undo themselves, so they aren't steps. */
import type { NumberParam } from '../../devices/params';
import { mappingSpec } from '../../devices/rack-params';
import type { ChainOwner, Project } from '../../model/project';
import { MACRO_MAX, macroMode, macroName, macroParam, type Rack } from '../../model/rack';
import type { ProjectStore } from '../../store/project-store';
import { setMacro } from '../../store/rack-edits';
import { el } from '../dom';
import { controlFor, type ParamControl } from '../device/controls';
import { MacroSwitch } from '../device/macro-switch';

export class MacroRow {
  readonly element: HTMLElement;
  private readonly controls: ParamControl[];

  constructor(store: ProjectStore, p: Project, owner: ChainOwner, readonly rack: Rack) {
    this.controls = rack.macros.map((_, i) => macroControl(store, p, owner, rack, i));
    this.element = el('div', { className: 'dj-macros' }, ...this.controls.map(c => c.element));
  }

  /** The values from the current rack (same shape). */
  update(rack: Rack): void {
    rack.macros.forEach((macro, i) => this.controls[i]?.set(macro.value));
  }
}

function macroControl(store: ProjectStore, p: Project, owner: ChainOwner, rack: Rack, index: number): ParamControl {
  const m = rack.macros[index];
  const label = macroName(m, index, x => mappingSpec(p, owner, x)?.label);
  const set = (v: number) => setMacro(owner, rack.id, index, v);
  const mode = macroMode(m);
  let control: ParamControl;
  if (mode === 'toggle' || mode === 'button') {
    control = new MacroSwitch(label, m.value, mode, on => {
      const edit = set(on ? MACRO_MAX : 0);
      store.apply(edit, mode === 'toggle' ? {} : { transient: true });
    });
  } else {
    const spec: NumberParam = { kind: 'number', id: macroParam(index), min: 0, max: MACRO_MAX, default: 0, step: 1, label };
    const key = `dj-macro-${rack.id}-${index}`;
    control = controlFor(spec, m.value, (v, final) => {
      store.apply(set(v), mode === 'spring' ? { transient: true } : { mergeKey: key });
      if (final) store.endMerge();
    });
  }
  control.element.classList.add('macro');
  control.element.classList.toggle('used', m.mappings.length > 0);
  return control;
}
