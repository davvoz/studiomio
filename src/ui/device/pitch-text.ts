/* How the analysers (Spectrum, Tuner) write frequencies and notes. */
import { DEFAULT_REFERENCE_HZ, noteOf } from '../../dsp/analysis/pitch';
import { pitchName } from '../piano-roll/pitch-axis';

/** "86.2 Hz", "440 Hz", "2.35 kHz", "12.5 kHz". */
export function formatHz(freq: number): string {
  if (freq >= 1000) return `${(freq / 1000).toFixed(freq >= 10000 ? 1 : 2)} kHz`;
  return `${freq.toFixed(freq < 100 ? 1 : 0)} Hz`;
}

/** Cents with their sign: "+12 ct", "−3 ct", "0 ct". */
export function formatCents(cents: number): string {
  const c = Math.round(cents);
  if (c === 0) return '0 ct';
  return `${c > 0 ? '+' : '−'}${Math.abs(c)} ct`;
}

/** The nearest note and the cents off: "A3 +12 ct" (A3 tuned to `reference`). */
export function noteLabel(freq: number, reference = DEFAULT_REFERENCE_HZ): string {
  const { pitch, cents } = noteOf(freq, reference);
  return `${pitchName(pitch)} ${formatCents(cents)}`;
}
