/* "Spectrum": Live's analyser. It shows the spectrum of the sound passing through it (it doesn't
 * change it), on a logarithmic frequency scale; with the mouse over the graph it says the
 * frequency, the nearest note with the cents off, and the level there. The parameters only
 * change the view: how many dB are visible, the tilt (to see a mix almost flat), how slowly
 * it follows the sound and the peak line. The panel is in ui/device/spectrum. */
import type { DeviceType } from '../../device-type';
import type { ChoiceParam } from '../../params';

/** The dB visible under the top, by option of `range`. */
export const SPECTRUM_RANGES: readonly number[] = [60, 90, 120];
/** dB per octave (pivot at 1 kHz), by option of `tilt`. */
export const SPECTRUM_TILTS: readonly number[] = [0, 3, 4.5];
/** How much of the new reading enters each frame, by option of `average`. */
export const SPECTRUM_AVERAGES: readonly number[] = [1, 0.35, 0.12];

const choice = (id: string, label: string, options: readonly string[], def: number): ChoiceParam =>
  ({ kind: 'choice', id, label, options, default: def });

export const SPECTRUM: DeviceType = {
  type: 'spectrum',
  label: 'Spectrum',
  analysis: true,
  sections: [
    {
      label: 'View',
      params: [
        choice('range', 'Range', SPECTRUM_RANGES.map(r => `${r} dB`), 1),
        choice('tilt', 'Tilt', ['Off', '3 dB/oct', '4.5 dB/oct'], 0),
        choice('average', 'Average', ['Fast', 'Medium', 'Slow'], 1),
        choice('hold', 'Max', ['Off', 'On'], 0),
      ],
    },
  ],
  presets: [
    { name: 'Init', params: {} },
    { name: 'Mix', params: { tilt: 2, average: 2, hold: 1 } },
    { name: 'Fast', params: { average: 0 } },
    { name: 'Deep', params: { range: 2 } },
  ],
};
