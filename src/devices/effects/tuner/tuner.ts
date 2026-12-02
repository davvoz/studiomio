/* "Tuner": Live's tuner. It listens to the sound passing through it (it doesn't change it) and says which
 * note is playing, how many cents it is off and its frequency. It hears one note at a time:
 * a chord or a drum have no clear note and it shows nothing. The reference is the frequency
 * of A3. The pitch is found in dsp/analysis/pitch.ts, the panel is in ui/device/tuner. */
import { DEFAULT_REFERENCE_HZ } from '../../../dsp/analysis/pitch';
import type { DeviceType } from '../../device-type';

export const TUNER: DeviceType = {
  type: 'tuner',
  label: 'Tuner',
  analysis: true,
  sections: [
    {
      label: 'Tuning',
      params: [{ kind: 'number', id: 'reference', label: 'Reference', min: 410, max: 480, default: DEFAULT_REFERENCE_HZ, unit: 'Hz', step: 0.1 }],
    },
  ],
  presets: [
    { name: 'Init', params: {} },
    { name: 'A = 432 Hz', params: { reference: 432 } },
    { name: 'A = 442 Hz', params: { reference: 442 } },
    { name: 'Baroque (415 Hz)', params: { reference: 415 } },
  ],
};
