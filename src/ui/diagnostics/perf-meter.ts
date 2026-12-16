/* Diagnostics, to see why the app stands still for seconds: a line in the status
 * bar with the PC's free memory, the app's, the renders' work and the longest pause of the last
 * second, plus the last stall (the list in its tooltip). Stalls of a second or more are also
 * written in Documents/studiomio/Blocchi, next to the hangs. */
import { el } from '../dom';
import { stallMs, StallLog, type MemoryReading, type Stall } from './stall-log';

/** The PC's and the app's memory, from Electron's main process (MB). */
export interface SystemMemory {
  readonly freeMB: number;
  readonly totalMB: number;
  readonly appMB: number;
}

declare global {
  interface StudiomioDesktop {
    readonly system?: {
      memory(): Promise<SystemMemory>;
      noteStall(text: string): Promise<void>;
    };
  }
}

/** What the meter reads from the app. */
export interface PerfSources {
  /** Renders computing, waiting, and the memory the ready ones take. */
  readonly renders: () => { readonly running: number; readonly waiting: number; readonly cacheBytes: number };
  /** Clips whose audio isn't ready yet. */
  readonly preparing: () => number;
}

const NOTE_MS = 1000;
const MB = 1024 * 1024;

const gb = (mb: number | null): string => (mb === null ? '?' : `${(mb / 1024).toFixed(1)} GB`);
const clock = (perfMs: number): string => new Date(Date.now() - (performance.now() - perfMs)).toLocaleTimeString();
const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

function heapMB(): number | null {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? memory.usedJSHeapSize / MB : null;
}

/** A stall in words: when, how long, what stopped, and the memory just before. */
export function stallText(s: Stall): string {
  const what = s.kind === 'ui' ? 'UI frozen' : 'screen frozen';
  const mem = s.before ? ` · before: PC free ${gb(s.before.freeMB)}, app ${gb(s.before.appMB)}, JS ${gb(s.before.heapMB)}` : '';
  return `${clock(s.end)} ${what} ${seconds(stallMs(s))}${mem}`;
}

export class PerfMeter {
  readonly element = el('span', { className: 'perf-meter' });
  private readonly log = new StallLog();
  private readonly noted = new Set<Stall>();
  private noting: ReturnType<typeof setTimeout> | null = null;
  private live = '';

  constructor(private readonly sources: PerfSources) {
    setInterval(() => this.onStall(this.log.tick(performance.now())), 50);
    const frame = (now: number) => {
      this.onStall(this.log.frame(now));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', () => this.log.restart());
    setInterval(() => void this.read(), 1000);
  }

  private async read(): Promise<void> {
    const system = await window.studiomioDesktop?.system?.memory().catch(() => undefined);
    const reading: MemoryReading = { freeMB: system?.freeMB ?? null, totalMB: system?.totalMB ?? null, appMB: system?.appMB ?? null, heapMB: heapMB() };
    this.log.memory(reading);
    const r = this.sources.renders(), max = this.log.takeMax();
    this.live = [
      `PC free ${gb(reading.freeMB)}/${gb(reading.totalMB)}`, `app ${gb(reading.appMB)}`, `JS ${gb(reading.heapMB)}`,
      `renders ${r.running}+${r.waiting} · ${gb(r.cacheBytes / MB)}`, `preparing ${this.sources.preparing()}`,
      `pause ${Math.round(max.tick)}/${Math.round(max.frame)} ms`,
    ].join(' · ');
    this.show();
  }

  private onStall(stall: Stall | null): void {
    if (!stall) return;
    this.show();
    if (this.noting === null) this.noting = setTimeout(() => this.note(), NOTE_MS);
  }

  private show(): void {
    const stalls = this.log.stalls, last = stalls.at(-1);
    this.element.textContent = last ? `${this.live} · ⚠ ${stallText(last)}` : this.live;
    this.element.title = stalls.length ? stalls.map(stallText).join('\n') : 'No stalls so far';
    this.element.classList.toggle('stalled', !!last);
  }

  /** The stalls of a second or more not written yet go in the hangs folder. */
  private note(): void {
    this.noting = null;
    const fresh = this.log.stalls.filter(s => stallMs(s) >= NOTE_MS && !this.noted.has(s));
    for (const s of fresh) this.noted.add(s);
    if (fresh.length) void window.studiomioDesktop?.system?.noteStall([...fresh.map(stallText), '', this.live].join('\n')).catch(() => undefined);
  }
}
