/* The Spectrum's panel: the spectrum of the sound passing through, filled, with the peak line if
 * Max is on (a double click clears it). With the mouse over the graph a cross and a label say
 * the frequency there, the nearest note with the cents off and the level heard. Under it the
 * controls of the view, generated from the parameters. */
import { paramSpec, resolveParams } from '../../../devices/device-type';
import { SPECTRUM_AVERAGES, SPECTRUM_RANGES, SPECTRUM_TILTS } from '../../../devices/effects/spectrum/spectrum';
import type { DeviceSettings, ParamValues } from '../../../model/device';
import { el } from '../../dom';
import { ACCENT, BACKGROUND, fit } from '../../kit/canvas';
import { localPoint } from '../../kit/pointer';
import { controlFor, type ParamControl } from '../controls';
import type { DeviceDisplay, DisplayContext, SpectrumTap } from '../displays';
import { FREQ_GRID, spectrumColumns } from '../eq/eq-scale';
import { formatHz, noteLabel } from '../pitch-text';
import { levelAt, SpectrumScale } from './spectrum-scale';

/** The lowest level kept, in dB (the analyser gives −∞ for silence). */
const MIN_DB = -160;
/** How fast the peak line comes down, in dB per frame. */
const HOLD_FALL_DB = 0.15;
/** How much the tilt can raise a level (4.5 dB per octave from 1 to 20 kHz): under the range by
 *  more than this nothing can be seen. */
const MAX_TILT_DB = 20;
const CONTROLS: readonly string[] = ['range', 'tilt', 'average', 'hold'];
const FONT = '10px system-ui, sans-serif';

export class SpectrumDisplay implements DeviceDisplay {
  readonly element = el('div', { className: 'spectrum-display' });
  private readonly canvas = el<HTMLCanvasElement>('canvas', { className: 'spectrum-graph' });
  private readonly controls = new Map<string, ParamControl>();
  private readonly tap: SpectrumTap;
  private readonly pre: Float32Array<ArrayBuffer>;
  private readonly post: Float32Array<ArrayBuffer>;
  /** The level per band, followed with the chosen average, and its peaks. */
  private readonly level: Float32Array;
  private readonly peak: Float32Array;
  private columns = new Float32Array(0);
  private values: Record<string, number> = {};
  private params: ParamValues | null = null;
  private enabled = true;
  private pointer: { x: number; y: number } | null = null;
  private dirty = true;
  /** Something was drawn in the last frame (one more drawing is needed when it goes quiet). */
  private shown = false;

  constructor(private readonly ctx: DisplayContext) {
    this.tap = ctx.openSpectrum();
    this.pre = new Float32Array(this.tap.binCount);
    this.post = new Float32Array(this.tap.binCount);
    this.level = new Float32Array(this.tap.binCount).fill(MIN_DB);
    this.peak = new Float32Array(this.tap.binCount).fill(MIN_DB);
    this.values = resolveParams(ctx.type, ctx.settings.params);
    const controls = CONTROLS.map(id => {
      const spec = paramSpec(ctx.type, id)!;
      const control = controlFor(spec, this.values[id], (v, final) => this.ctx.setParams({ [id]: v }, final));
      this.controls.set(id, control);
      return control.element;
    });
    this.element.append(this.canvas, el('div', { className: 'spectrum-controls' }, ...controls));
    this.bindGraph();
    this.update(ctx.settings, true);
    // the graph takes the height left in the panel: it's redrawn when it changes
    new ResizeObserver(() => { this.dirty = true; }).observe(this.canvas);
    requestAnimationFrame(this.frame);
  }

  update(settings: DeviceSettings, enabled: boolean): void {
    if (settings.params !== this.params) {
      this.params = settings.params;
      this.values = resolveParams(this.ctx.type, settings.params);
      if (!this.values.hold) this.peak.fill(MIN_DB);
    }
    this.enabled = enabled;
    for (const [id, control] of this.controls) control.set(this.values[id]);
    this.dirty = true;
  }

  private bindGraph(): void {
    const c = this.canvas;
    c.addEventListener('pointermove', e => {
      this.pointer = localPoint(e, c);
      this.dirty = true;
    });
    c.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.dirty = true;
    });
    c.addEventListener('dblclick', () => {
      this.peak.fill(MIN_DB);
      this.dirty = true;
    });
  }

  private readonly frame = (): void => {
    if (!this.element.isConnected) {
      this.tap.dispose();
      return;
    }
    requestAnimationFrame(this.frame);
    if (this.element.offsetParent === null) return; // hidden panel
    const audible = this.follow();
    if (!this.dirty && !audible && !this.shown) return;
    this.paint(audible);
    this.shown = audible;
    this.dirty = false;
  };

  /** Follows the new reading (silence if it isn't playing) with the chosen average; true if
   *  something is above the bottom of the graph. */
  private follow(): boolean {
    const playing = this.enabled && this.tap.read(this.pre, this.post);
    const k = SPECTRUM_AVERAGES[this.values.average] ?? 1, hold = !!this.values.hold;
    const floor = -(SPECTRUM_RANGES[this.values.range] ?? 90) - MAX_TILT_DB;
    let audible = false;
    for (let i = 0; i < this.level.length; i++) {
      const v = playing ? Math.max(MIN_DB, this.post[i]) : MIN_DB;
      const l = this.level[i] + (v - this.level[i]) * k;
      this.level[i] = l;
      if (hold) this.peak[i] = Math.max(l, this.peak[i] - HOLD_FALL_DB);
      if (l > floor || (hold && this.peak[i] > floor)) audible = true;
    }
    return audible;
  }

  private scale(): SpectrumScale {
    const range = SPECTRUM_RANGES[this.values.range] ?? 90, tilt = SPECTRUM_TILTS[this.values.tilt] ?? 0;
    return new SpectrumScale(this.canvas.clientWidth, this.canvas.clientHeight, range, tilt);
  }

  private paint(audible: boolean): void {
    const g = fit(this.canvas);
    if (!g) return;
    const s = this.scale();
    g.fillStyle = BACKGROUND;
    g.fillRect(0, 0, s.width, s.height);
    g.font = FONT;
    this.paintGrid(g, s);
    g.globalAlpha = this.enabled ? 1 : 0.5;
    if (audible) {
      if (this.values.hold) this.paintCurve(g, s, this.peak, false);
      this.paintCurve(g, s, this.level, true);
    } else {
      g.fillStyle = 'rgba(255,255,255,0.3)';
      g.textAlign = 'center';
      g.fillText('Spectrum of the sound passing here, while playing', s.width / 2, s.height / 2);
      g.textAlign = 'left';
    }
    g.globalAlpha = 1;
    if (this.pointer) this.paintPointer(g, s, this.pointer, audible);
  }

  private paintGrid(g: CanvasRenderingContext2D, s: SpectrumScale): void {
    g.lineWidth = 1;
    g.textBaseline = 'bottom';
    for (const [freq, label] of FREQ_GRID) {
      const x = Math.round(s.freqToX(freq)) + 0.5;
      g.strokeStyle = label ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.035)';
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s.height); g.stroke();
      if (label) {
        g.fillStyle = 'rgba(255,255,255,0.32)';
        g.fillText(label, x + 3, s.height - 2);
      }
    }
    g.textBaseline = 'middle';
    const step = s.range > 90 ? 24 : 12;
    for (let db = 0; db > -s.range; db -= step) {
      const y = Math.round(s.dbToY(db)) + 0.5;
      g.strokeStyle = 'rgba(255,255,255,0.07)';
      g.beginPath(); g.moveTo(0, y); g.lineTo(s.width, y); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.3)';
      g.fillText(String(db), 4, y + 6);
    }
    g.textBaseline = 'alphabetic';
  }

  /** The level per band as a line, `filled` below it (the peaks are only a line). */
  private paintCurve(g: CanvasRenderingContext2D, s: SpectrumScale, bins: Float32Array, filled: boolean): void {
    const n = Math.ceil(s.width / 2) + 1;
    if (this.columns.length !== n) this.columns = new Float32Array(n);
    spectrumColumns(bins, this.tap.sampleRate, s, this.columns);
    const step = s.width / n, bottom = s.height;
    const path = new Path2D();
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * step, y = Math.min(bottom, s.levelToY(this.columns[i], s.xToFreq(x)));
      if (i) path.lineTo(x, y);
      else path.moveTo(x, y);
    }
    g.lineWidth = 1;
    if (!filled) {
      g.strokeStyle = 'rgba(255,255,255,0.4)';
      g.stroke(path);
      return;
    }
    g.strokeStyle = 'rgba(255,170,90,0.85)';
    g.stroke(path);
    path.lineTo((n - 0.5) * step, bottom);
    path.lineTo(0.5 * step, bottom);
    path.closePath();
    g.fillStyle = 'rgba(255,157,46,0.2)';
    g.fill(path);
  }

  /** The cross under the mouse and its label: frequency, note and (while it sounds) the level there. */
  private paintPointer(g: CanvasRenderingContext2D, s: SpectrumScale, p: { x: number; y: number }, audible: boolean): void {
    const freq = s.xToFreq(p.x), x = Math.round(p.x) + 0.5;
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.setLineDash([3, 3]);
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, s.height); g.stroke();
    g.setLineDash([]);
    const parts = [formatHz(freq), noteLabel(freq)];
    const db = levelAt(this.level, this.tap.sampleRate, freq);
    if (audible && db > s.floorAt(freq)) {
      parts.push(`${db.toFixed(1)} dB`);
      g.fillStyle = ACCENT;
      g.beginPath(); g.arc(p.x, s.levelToY(db, freq), 3, 0, 2 * Math.PI); g.fill();
    }
    this.paintLabel(g, s, parts.join(' · '), p);
  }

  /** A label beside the mouse, on the side where it fits. */
  private paintLabel(g: CanvasRenderingContext2D, s: SpectrumScale, text: string, p: { x: number; y: number }): void {
    g.font = FONT;
    const w = g.measureText(text).width + 10, h = 16;
    const left = p.x + 10 + w > s.width ? p.x - 10 - w : p.x + 10;
    const top = Math.max(2, Math.min(s.height - h - 2, p.y - h - 6));
    g.fillStyle = 'rgba(16,18,21,0.9)';
    g.fillRect(left, top, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.15)';
    g.strokeRect(left + 0.5, top + 0.5, w - 1, h - 1);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.textBaseline = 'middle';
    g.fillText(text, left + 5, top + h / 2 + 0.5);
    g.textBaseline = 'alphabetic';
  }
}
