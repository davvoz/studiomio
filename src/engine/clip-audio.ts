import { Emitter, type Unsubscribe } from '../core/emitter';
import type { ClipId, SampleId } from '../core/id';
import type { Beats, TempoMap } from '../core/music-time';
import type { AudioData } from '../dsp/types';
import { SupersededError } from '../workers/worker-pool';
import { AudioClip } from '../model/audio-clip';
import { CLIP_TRANSPOSE, steppedValues } from '../model/envelope';
import type { Project } from '../model/project';
import type { SampleRef } from '../model/sample';
import { toAudioBuffer, type AudioBufferLike, type AudioGraph } from './audio-graph';
import { renderKey, type RenderCache, type Urgency } from './render-cache';
import type { SampleLibrary } from './sample-library';
import { clipRender, shiftedPitch, type ClipRender } from './warp-job';

/** Audio ready for a clip: the buffer, the clip's beat its first sample falls on
 *  and the reading speed (≠ 1 only without warp, for the transpose). */
export interface Playable {
  readonly buffer: AudioBufferLike;
  readonly startBeat: Beats;
  readonly rate: number;
  /** Provisional audio (the previous render, while the new one arrives): whoever plays it should
   *  reschedule it when the right one arrives. */
  readonly provisional?: boolean;
}

export interface PlayableProvider {
  /** The clip's audio (transposed by `shift` extra semitones) if it's ready; otherwise it
   *  requests it and returns null. */
  playable(clip: AudioClip, shift?: number): Playable | null;
}

/** The semitone offsets the clip's transpose curve plays, besides 0. */
const shiftsOf = (clip: AudioClip) => steppedValues(clip.envelope(CLIP_TRANSPOSE)?.points ?? []).filter(s => s !== 0);

const warped = (clip: unknown): clip is AudioClip => clip instanceof AudioClip && clip.warp.enabled;

/** The warped clips on the timeline. */
const timelineClips = (project: Project): AudioClip[] =>
  project.tracks.flatMap(t => t.arrangement.map(p => p.clip).filter(warped));

/** The warped clips in the session slots, scene by scene (the first scenes are played first). */
function slotClips(project: Project): AudioClip[] {
  const scenes = Math.max(0, ...project.tracks.map(t => t.slots.length));
  const out: AudioClip[] = [];
  for (let scene = 0; scene < scenes; scene++) {
    for (const t of project.tracks) {
      const clip = t.slots[scene];
      if (warped(clip)) out.push(clip);
    }
  }
  return out;
}

type Job = { readonly tempo: TempoMap; readonly sample: SampleRef; readonly render: ClipRender; readonly key: string };

/** Memory a render takes: 32-bit samples, one row per channel. */
const renderBytes = (j: Job): number => j.render.job.outLength * j.sample.channels * Float32Array.BYTES_PER_ELEMENT;

type ClipAudioEvents = {
  /** A requested render is ready: whoever is playing can reschedule. */
  ready: [];
  error: [clip: AudioClip, error: unknown];
};

/** From the audio clips to the buffers to play, at the current project's tempo. The renders
 *  needed to play come first; those prepared in advance (`prepareAhead`) wait behind them. */
export class ClipAudio implements PlayableProvider {
  private tempo: TempoMap | null = null;
  private samples = new Map<string, SampleRef>();
  private readonly jobs = new WeakMap<AudioClip, Map<number, Job>>();
  private readonly buffers = new WeakMap<readonly Float32Array[], AudioBufferLike>();
  private readonly raw = new Map<string, AudioBufferLike>();
  /** Each clip's last ready render and the tempo it was made at: it plays in place of the
   *  new one until it arrives (changing the tempo doesn't interrupt the audio). */
  private readonly last = new Map<ClipId, { readonly playable: Playable; readonly tempo: TempoMap; readonly sample: SampleId }>();
  /** The renders already awaited: each one announces itself once when it arrives. Every scheduling
   *  asks again for the missing audio, and a listener per request made each arrival fire thousands
   *  of reschedulings, each one asking again (a tempo change with a transpose curve froze the app). */
  private readonly awaited = new Set<string>();
  private readonly events = new Emitter<ClipAudioEvents>();

  /** `aheadBytes`: how much memory the renders prepared in advance may take (three quarters of
   *  the cache's budget: the rest stays for what gets launched beyond them). */
  constructor(
    private readonly graph: AudioGraph,
    private readonly library: SampleLibrary,
    private readonly renders: RenderCache,
    private readonly aheadBytes = renders.budgetBytes * 0.75,
  ) {}

  on<K extends keyof ClipAudioEvents>(event: K, fn: (...a: ClipAudioEvents[K]) => void): Unsubscribe {
    return this.events.on(event, fn);
  }

  /** The project's tempo and samples. */
  setProject(project: Project): void {
    this.tempo = project.tempo;
    this.samples = new Map(project.samples.map(s => [s.id, s]));
    const clips = new Set(project.tracks.flatMap(t => t.clips.map(c => c.id)));
    for (const id of this.last.keys()) if (!clips.has(id)) this.last.delete(id);
  }

  /** Requests in the background the renders of the clips that may play, so they sound at once
   *  when launched: all those on the timeline, then the session slots' scene by scene while
   *  they fit in `aheadBytes` (the others are made when launched). Call it after `setProject`. */
  prepareAhead(project: Project): void {
    let room = this.aheadBytes;
    for (const clip of timelineClips(project)) room -= this.requestAhead(clip, Infinity);
    for (const clip of slotClips(project)) {
      const bytes = this.requestAhead(clip, room);
      if (bytes > room) return;
      room -= bytes;
    }
  }

  /** Requests in the background the clip's renders (one per transpose step), if together they
   *  fit in `room` bytes; returns the bytes they take. */
  private requestAhead(clip: AudioClip, room: number): number {
    if (!this.library.has(clip.sample)) return 0;
    const jobs = [0, ...shiftsOf(clip)].flatMap(shift => {
      const j = this.job(clip, shift);
      return j ? [{ shift, j }] : [];
    });
    const bytes = jobs.reduce((sum, { j }) => sum + renderBytes(j), 0);
    if (bytes > room) return bytes;
    for (const { shift, j } of jobs) if (!this.renders.has(j.key)) this.await(clip, j, shift, 'background');
    return bytes;
  }

  /** True while the clip's audio isn't ready to play: its render at this tempo is still on its way. */
  preparing(clip: AudioClip): boolean {
    if (!warped(clip) || !this.library.has(clip.sample)) return false;
    const j = this.job(clip, 0);
    return j !== null && !this.renders.has(j.key);
  }

  /** Waits until all the clips on the timeline have their audio (for the export). */
  async prepare(project: Project): Promise<void> {
    this.setProject(project);
    const waits: Promise<unknown>[] = [];
    for (const t of project.tracks) {
      for (const p of t.arrangement) {
        if (!(p.clip instanceof AudioClip) || !p.clip.warp.enabled) continue;
        for (const shift of [0, ...shiftsOf(p.clip)]) {
          const j = this.job(p.clip, shift);
          if (j) waits.push(this.renders.ensure(j.key, j.sample.id, j.render.job));
        }
      }
    }
    await Promise.all(waits);
  }

  /** The sample as an AudioBuffer (reversed if the clip is), made once. */
  private rawBuffer(clip: AudioClip, audio: AudioData): AudioBufferLike {
    const key = clip.reversed ? `${clip.sample}|reverse` : clip.sample;
    let buffer = this.raw.get(key);
    if (!buffer) {
      const channels = clip.reversed ? audio.channels.map(c => c.slice().reverse()) : audio.channels;
      buffer = toAudioBuffer(this.graph, channels, audio.sampleRate);
      this.raw.set(key, buffer);
    }
    return buffer;
  }

  /** A warped render as an AudioBuffer, made once per render. */
  private renderedBuffer(channels: readonly Float32Array[], sampleRate: number): AudioBufferLike {
    let buffer = this.buffers.get(channels);
    if (!buffer) {
      buffer = toAudioBuffer(this.graph, channels, sampleRate);
      this.buffers.set(channels, buffer);
    }
    return buffer;
  }

  playable(clip: AudioClip, shift = 0): Playable | null {
    const audio = this.library.get(clip.sample);
    if (!audio) return null;
    // without warp: the sample as it is, at its own speed (the transpose changes the speed)
    if (!clip.warp.enabled) return { buffer: this.rawBuffer(clip, audio), startBeat: 0, rate: Math.pow(2, shiftedPitch(clip, shift) / 12) };
    const j = this.job(clip, shift);
    if (!j) return null;
    const channels = this.renders.get(j.key);
    if (!channels) {
      this.await(clip, j, shift);
      // the curve's semitones have no substitute: they arrive quickly and get rescheduled
      return shift ? null : this.standIn(clip, j.tempo);
    }
    const playable = { buffer: this.renderedBuffer(channels, audio.sampleRate), startBeat: j.render.startBeat, rate: 1 };
    if (!shift) this.last.set(clip.id, { playable, tempo: j.tempo, sample: clip.sample });
    return playable;
  }

  /** Requests the render and, the first time it's asked for, announces its arrival (or its error).
   *  Asked for now while it waits in the background, it moves ahead. */
  private await(clip: AudioClip, j: Job, shift: number, urgency: Urgency = 'now'): void {
    if (this.awaited.has(j.key)) {
      if (urgency === 'now') this.renders.rush(j.key);
      return;
    }
    this.awaited.add(j.key);
    this.renders.ensure(j.key, j.sample.id, j.render.job, shift ? `${clip.id}|${shift}` : clip.id, urgency).then(
      () => {
        this.awaited.delete(j.key);
        this.events.emit('ready');
      },
      err => {
        this.awaited.delete(j.key);
        if (!(err instanceof SupersededError)) this.events.emit('error', clip, err);
      },
    );
  }

  /** While the new render is being computed: the clip's last ready one, read faster or slower
   *  as much as needed to stay in time (for a moment the pitch follows the speed). Null if the
   *  clip doesn't have one of the same sample. */
  private standIn(clip: AudioClip, tempo: TempoMap): Playable | null {
    const last = this.last.get(clip.id);
    if (last?.sample !== clip.sample) return null;
    // at constant tempo beat b is at secondsAt(b): the ratio between the durations of a beat is enough
    const speed = last.tempo.secondsAt(1) / tempo.secondsAt(1);
    return { ...last.playable, rate: last.playable.rate * speed, provisional: true };
  }

  /** The clip's warp work at the current tempo (memoized per clip, semitones and tempo). */
  private job(clip: AudioClip, shift: number) {
    const tempo = this.tempo, sample = this.samples.get(clip.sample);
    if (!tempo || !sample) return null;
    let byShift = this.jobs.get(clip);
    if (!byShift) {
      byShift = new Map();
      this.jobs.set(clip, byShift);
    }
    const cached = byShift.get(shift);
    if (cached?.tempo === tempo && cached.sample === sample) return cached;
    const render = clipRender(clip, sample, tempo, shift);
    const entry = { tempo, sample, render, key: renderKey(sample.id, render.job) };
    byShift.set(shift, entry);
    return entry;
  }
}
