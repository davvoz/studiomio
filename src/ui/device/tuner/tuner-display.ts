/* The Tuner's panel: the note heard, big, a needle on a −50…+50 cents scale (green when within
 * a few cents) and the frequency. The pitch is found a few times a second on the latest
 * samples (dsp/analysis/pitch.ts) and steadied with the median of the last readings; when the
 * note stops it stays a moment, faded, then the panel waits for the next one. */
import { DEFAULT_REFERENCE_HZ, detectPitch, noteOf } from '../../../dsp/analysis/pitch';
import { paramSpec, resolveParams } from '../../../devices/device-type';
import type { DeviceSettings, ParamValues } from '../../../model/device';
import { el } from '../../dom';
import { ACCENT, BACKGROUND, fit } from '../../kit/canvas';
import { pitchName } from '../../piano-roll/pitch-axis';
import { controlFor, type ParamControl } from '../controls';
import type { DeviceDisplay, DisplayContext, SpectrumTap } from '../displays';
import { formatCents, formatHz } from '../pitch-text';

/** The pitch is looked for every so many frames. */
const LISTEN_EVERY = 2;
/** How many readings the median takes. */
const READINGS = 5;
/** How many readings without a note before the last one goes away. */
const FORGET_AFTER = 15;
const IN_TUNE_CENTS = 5;
const NEEDLE_EASE = 0.35;
const SCALE_CENTS = 50;
const PAD_X = 18;
const IN_TUNE = '#5fd37a';

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1];
};

export class TunerDisplay implements DeviceDisplay {
  readonly element = el('div', { className: 'tuner-display' });
  private readonly canvas = el<HTMLCanvasElement>('canvas', { className: 'tuner-meter' });
  private readonly reference: ParamControl;
  private readonly tap: SpectrumTap;
  private readonly wave: Float32Array<ArrayBuffer>;
  /** The latest frequencies heard (the median is shown). */
  private readonly heard: number[] = [];
  private missed = 0;
  private needle = 0;
  private frames = 0;
  private values: Record<string, number> = {};
  private params: ParamValues | null = null;
  private enabled = true;
  private dirty = true;
  private shown = false;

  constructor(private readonly ctx: DisplayContext) {
    this.tap = ctx.openSpectrum();
    this.wave = new Float32Array(this.tap.waveLength);
    this.values = resolveParams(ctx.type, ctx.settings.params);
    const spec = paramSpec(ctx.type, 'reference')!;
    this.reference = controlFor(spec, this.values.reference, (v, final) => this.ctx.setParams({ reference: v }, final));
    this.element.append(this.canvas, el('div', { className: 'tuner-controls' }, this.reference.element));
    this.update(ctx.settings, true);
    new ResizeObserver(() => { this.dirty = true; }).observe(this.canvas);
    requestAnimationFrame(this.frame);
  }

  update(settings: DeviceSettings, enabled: boolean): void {
    if (settings.params !== this.params) {
      this.params = settings.params;
      this.values = resolveParams(this.ctx.type, settings.params);
    }
    this.enabled = enabled;
    this.reference.set(this.values.reference);
    this.dirty = true;
  }

  private get referenceHz(): number {
    return this.values.reference ?? DEFAULT_REFERENCE_HZ;
  }

  private readonly frame = (): void => {
    if (!this.element.isConnected) {
      this.tap.dispose();
      return;
    }
    requestAnimationFrame(this.frame);
    if (this.element.offsetParent === null) return; // hidden panel
    if (this.frames++ % LISTEN_EVERY === 0) this.listen();
    const showing = this.heard.length > 0;
    if (!this.dirty && !showing && !this.shown) return;
    this.paint();
    this.shown = showing;
    this.dirty = false;
  };

  /** Looks for the pitch in the latest samples. */
  private listen(): void {
    const reading = this.enabled && this.tap.readWave(this.wave) ? detectPitch(this.wave, this.tap.sampleRate) : null;
    if (reading) {
      this.heard.push(reading.freq);
      if (this.heard.length > READINGS) this.heard.shift();
      this.missed = 0;
    } else if (++this.missed > FORGET_AFTER) this.heard.length = 0;
  }

  private paint(): void {
    const g = fit(this.canvas);
    if (!g) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    g.fillStyle = BACKGROUND;
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (this.heard.length) this.paintNote(g, w, h, median(this.heard));
    else this.paintWaiting(g, w, h);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
  }

  private paintWaiting(g: CanvasRenderingContext2D, w: number, h: number): void {
    this.paintScale(g, w, h);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.font = '600 34px system-ui, sans-serif';
    g.fillText('—', w / 2, h * 0.3);
    g.font = '11px system-ui, sans-serif';
    g.fillText(this.enabled ? 'Play one note at a time' : 'Off', w / 2, h * 0.88);
  }

  private paintNote(g: CanvasRenderingContext2D, w: number, h: number, freq: number): void {
    const { pitch, cents } = noteOf(freq, this.referenceHz);
    this.needle += (cents - this.needle) * NEEDLE_EASE;
    const colour = Math.abs(cents) <= IN_TUNE_CENTS ? IN_TUNE : ACCENT;
    g.globalAlpha = this.missed > 0 ? 0.5 : 1;
    this.paintScale(g, w, h);
    g.fillStyle = colour;
    g.font = '600 34px system-ui, sans-serif';
    g.fillText(pitchName(pitch), w / 2, h * 0.3);
    this.paintNeedle(g, w, h, colour);
    g.font = '11px system-ui, sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.textAlign = 'left';
    g.fillText(formatHz(freq), PAD_X, h * 0.88);
    g.textAlign = 'right';
    g.fillText(formatCents(cents), w - PAD_X, h * 0.88);
    g.textAlign = 'center';
    g.globalAlpha = 1;
  }

  /** x of a cents value on the scale. */
  private centsToX(cents: number, w: number): number {
    const c = Math.max(-SCALE_CENTS, Math.min(SCALE_CENTS, cents));
    return PAD_X + ((c + SCALE_CENTS) / (2 * SCALE_CENTS)) * (w - 2 * PAD_X);
  }

  /** The ticks every 10 cents, the in-tune zone and the labels. */
  private paintScale(g: CanvasRenderingContext2D, w: number, h: number): void {
    const top = h * 0.55, bottom = h * 0.72;
    const zone = this.centsToX(-IN_TUNE_CENTS, w);
    g.fillStyle = 'rgba(95,211,122,0.14)';
    g.fillRect(zone, top, this.centsToX(IN_TUNE_CENTS, w) - zone, bottom - top);
    g.lineWidth = 1;
    for (let c = -SCALE_CENTS; c <= SCALE_CENTS; c += 10) {
      const x = Math.round(this.centsToX(c, w)) + 0.5, long = c % 50 === 0;
      g.strokeStyle = long ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.2)';
      g.beginPath(); g.moveTo(x, long ? top - 4 : top + 4); g.lineTo(x, bottom); g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.font = '10px system-ui, sans-serif';
    for (const c of [-SCALE_CENTS, 0, SCALE_CENTS]) g.fillText(c > 0 ? `+${c}` : String(c), this.centsToX(c, w), top - 11);
  }

  private paintNeedle(g: CanvasRenderingContext2D, w: number, h: number, colour: string): void {
    const x = this.centsToX(this.needle, w), top = h * 0.5, bottom = h * 0.77;
    g.strokeStyle = colour;
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, top); g.lineTo(x, bottom); g.stroke();
    g.fillStyle = colour;
    g.beginPath(); g.moveTo(x - 5, bottom + 6); g.lineTo(x + 5, bottom + 6); g.lineTo(x, bottom); g.closePath(); g.fill();
  }
}
