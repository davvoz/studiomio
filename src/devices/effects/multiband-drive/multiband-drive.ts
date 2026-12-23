/* "Multiband Drive": the sound split in three bands (lows, mids, highs) and each one distorted on
 * its own, with its curve (the Drive's seven), its drive and its level. The lows can stay round and
 * hold the note while the mids scream and the highs fizz: the hard techno and acid way of making a
 * sound fat and aggressive without turning the bass into mud. Every band has its makeup, so raising
 * the drive changes the timbre more than the volume. It runs oversampled 4× with the
 * Drive's antialiasing. The sound is in multiband-drive-core.ts. */
import type { DeviceType } from '../../device-type';
import type { ChoiceParam, NumberParam } from '../../params';
import { SHAPE } from '../drive/drive';
import { SHAPES } from '../drive/drive-math';

/** The three bands, in the order of their parameters (`lowShape`, `midShape`, `highShape`…). */
export const BANDS = ['low', 'mid', 'high'] as const;

const SHAPE_LABELS = SHAPES.map(s => s.label);

const num = (id: string, label: string, min: number, max: number, def: number, unit: string, extra: Partial<NumberParam> = {}): NumberParam =>
  ({ kind: 'number', id, label, min, max, default: def, unit, ...extra });
const choice = (id: string, label: string, options: readonly string[], def: number): ChoiceParam =>
  ({ kind: 'choice', id, label, options, default: def });

/** A band's controls: curve, drive and level. */
const band = (id: string, label: string, shape: number, drive: number, level: number) => ({
  label,
  params: [
    choice(`${id}Shape`, 'Shape', SHAPE_LABELS, shape),
    num(`${id}Drive`, 'Drive', 0, 36, drive, 'dB', { step: 0.5 }),
    num(`${id}Level`, 'Level', -24, 12, level, 'dB', { step: 0.5 }),
  ],
});

export const MULTIBAND_DRIVE: DeviceType = {
  type: 'multibandDrive',
  label: 'Multiband Drive',
  sections: [
    {
      label: 'Bands',
      params: [
        num('xLow', 'Low / mid', 40, 800, 160, 'Hz', { scale: 'log' }),
        num('xHigh', 'Mid / high', 800, 10000, 2500, 'Hz', { scale: 'log' }),
      ],
    },
    band('low', 'Lows', SHAPE.tube, 6, 0),
    band('mid', 'Mids', SHAPE.hard, 18, 0),
    band('high', 'Highs', SHAPE.soft, 12, -3),
    {
      label: 'Output',
      params: [
        num('tone', 'Tone', 1000, 20000, 14000, 'Hz', { scale: 'log' }),
        num('output', 'Output', -24, 12, 0, 'dB', { step: 0.5 }),
        num('mix', 'Dry/Wet', 0, 100, 100, '%', { step: 1 }),
      ],
    },
  ],
  presets: [
    { name: 'Init', params: {} },
    {
      // the acid: the note's body warm, the resonance's mids that scream, the highs tamed
      name: 'Acid',
      params: { xLow: 220, xHigh: 3000, lowShape: SHAPE.tube, lowDrive: 6, midShape: SHAPE.fuzz, midDrive: 22, highShape: SHAPE.soft,
        highDrive: 10, highLevel: -5, tone: 9000 },
    },
    {
      // the rumble under the kick: the sub saturated round, the low mids broken, almost no highs
      name: 'Rumble',
      params: { xLow: 90, xHigh: 1500, lowShape: SHAPE.tape, lowDrive: 12, midShape: SHAPE.hard, midDrive: 26, midLevel: -3,
        highShape: SHAPE.fold, highDrive: 8, highLevel: -10, tone: 7000 },
    },
    {
      name: 'Kick crunch',
      params: { xLow: 120, xHigh: 4000, lowShape: SHAPE.soft, lowDrive: 3, midShape: SHAPE.hard, midDrive: 20, highShape: SHAPE.hard,
        highDrive: 14, highLevel: -3, tone: 16000 },
    },
    {
      // the octave above in the mids from the rectifier, the fundamental round underneath
      name: 'Fat bass',
      params: { xLow: 150, xHigh: 2000, lowShape: SHAPE.tube, lowDrive: 10, midShape: SHAPE.rectify, midDrive: 14, midLevel: -6,
        highShape: SHAPE.soft, highDrive: 6, highLevel: -6, mix: 85 },
    },
    {
      name: 'Scream',
      params: { xLow: 300, xHigh: 2500, lowShape: SHAPE.soft, lowDrive: 0, lowLevel: -6, midShape: SHAPE.fold, midDrive: 18,
        highShape: SHAPE.fuzz, highDrive: 20, highLevel: -2, tone: 11000 },
    },
  ],
};
