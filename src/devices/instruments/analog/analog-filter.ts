/* The filter of an Analog voice: the clean state-variable (12 dB low-pass, band-pass,
 * high-pass) or the saturated ladder (24 dB, plain or acid). The drive saturates the sound before
 * the filter (the ladder's resonance saturates on its own too). At drive 0 the state-variable is
 * exactly as it always was. */
import { DriveStage, Ladder, LADDER_MODE } from '../../dsp/ladder';
import { Svf } from '../../dsp/svf';
import { FILTER_TYPE } from './analog';

/** Below this drive the state-variable doesn't saturate at all. */
const CLEAN = 0.005;

export class AnalogFilter {
  private readonly svf: Svf;
  private readonly ladder: Ladder;
  private ladderOn = false;
  private saturate = false;
  private readonly drive = new DriveStage();

  constructor(sampleRate: number) {
    this.svf = new Svf(sampleRate);
    this.ladder = new Ladder(sampleRate);
  }

  /** `resonance` and `drive` 0…1, `type` in FILTER_TYPES. */
  set(cutoff: number, resonance: number, type: number, drive: number): void {
    const ladderOn = type === FILTER_TYPE.ladder || type === FILTER_TYPE.acid;
    // passing from one filter to the other, the one that starts does so from silence
    if (ladderOn !== this.ladderOn) {
      this.ladderOn = ladderOn;
      this.reset();
    }
    if (ladderOn) {
      this.ladder.set(cutoff, resonance, type === FILTER_TYPE.acid ? LADDER_MODE.acid : LADDER_MODE.ladder, drive);
      return;
    }
    this.svf.set(cutoff, resonance, type);
    this.saturate = drive > CLEAN;
    this.drive.set(drive);
  }

  process(x: number): number {
    if (this.ladderOn) return this.ladder.process(x);
    return this.svf.process(this.saturate ? this.drive.process(x) : x);
  }

  reset(): void {
    this.svf.reset();
    this.ladder.reset();
  }
}
