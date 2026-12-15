/* The DJ view: the project's session played as two decks. The decks are the tracks on side A
 * and on side B of the crossfader; each shows its scrolling wave, the whole clip, where it is in
 * bars and phrases, and below its clips to launch, its fader and the macros of its first rack. In
 * the middle the crossfader, under it the macros of the master's first rack (the performance
 * effects). Each deck has its live loop: 1 beat to 16 bars over the block being played, let go by
 * pressing its size again (with "slip" the clip goes back where it would have been); ◀ ▶ move the
 * loop by its size, or without a loop jump by the size last chosen (a phrase at first). Everything goes through the store and the engine, as in the session: this file builds
 * the DOM and redraws; the reckoning is in dj-decks, the drawing in deck-wave. */
import type { TrackId } from '../../core/id';
import { dbToGain } from '../../engine/audio-graph';
import type { PlaybackEngine } from '../../engine/playback-engine';
import { AudioClip } from '../../model/audio-clip';
import type { Clip } from '../../model/clip';
import type { CrossfadeSide } from '../../model/crossfader';
import { MASTER, type Project } from '../../model/project';
import type { Macro } from '../../model/rack';
import type { Track } from '../../model/track';
import { setMixer } from '../../store/edits';
import type { ProjectStore } from '../../store/project-store';
import { contentToSeconds } from '../clip-editor/clip-geometry';
import { el } from '../dom';
import { fit } from '../kit/canvas';
import { crossfaderSlider, setVolume, volumeSlider } from '../mixer-controls';
import type { PeakStore } from '../waveform';
import { paintDeckOverview, paintDeckWave, type DeckPicture } from './deck-wave';
import { DECK_SIDES, deckStatus, djDecks, loopLabel, loopLengths, loopText, PHRASE_BARS, readDeck } from './dj-decks';
import { MacroRow } from './dj-macros';

export interface DjViewDeps {
  readonly store: ProjectStore;
  readonly engine: PlaybackEngine;
  readonly peaks: PeakStore;
}

/** The parts of a deck that are redrawn or updated in place. */
interface DeckParts {
  readonly track: Track;
  readonly title: HTMLElement;
  readonly place: HTMLElement;
  readonly wave: HTMLCanvasElement;
  readonly overview: HTMLCanvasElement;
  readonly clips: Map<number, HTMLButtonElement>;
  /** The live loop's buttons, by size in beats. */
  readonly loops: Map<number, HTMLButtonElement>;
  readonly slip: HTMLButtonElement;
  /** Back and ahead: the loop, or the clip without one. */
  readonly jumps: readonly [HTMLButtonElement, HTMLButtonElement];
  readonly volume: HTMLInputElement;
  readonly macros: MacroRow | null;
}

/** A rack's macros as the view shows them: name, mode, whether something is mapped. */
const macroShape = (m: Macro): string => [m.name, m.mode ?? '', m.mappings.length].join('/');

const rackShape = (p: Project, owner: TrackId | typeof MASTER): string => {
  const rack = p.racksOf(owner)[0];
  return rack ? [rack.id, ...rack.macros.map(macroShape)].join(',') : '-';
};

const slotShape = (c: Clip | null): string => (c ? [c.id, c.name, c.color].join(':') : '');

const deckShape = (p: Project, t: Track | null): string =>
  (t ? [t.id, t.name, t.color, t.slots.map(slotShape).join(','), rackShape(p, t.id)].join('|') : 'none');

/** What the DOM is built from: when it changes the view is rebuilt, otherwise only updated. */
function shapeOf(p: Project): string {
  const decks = djDecks(p);
  return [deckShape(p, decks.A), deckShape(p, decks.B), rackShape(p, MASTER), p.signature.beatsPerBar].join('#');
}

export class DjView {
  readonly element = el('section', { className: 'dj-view', hidden: true, tabIndex: -1 });
  private readonly decks = new Map<CrossfadeSide, DeckParts>();
  private crossfader: HTMLInputElement | null = null;
  private machine: MacroRow | null = null;
  private shape = '';
  /** The decks whose live loop is let go with slip (a way of playing, kept across rebuilds). */
  private readonly slipping = new Set<TrackId>();
  /** The loop size last chosen on each deck, in beats: without a loop, ◀ ▶ jump by it. */
  private readonly chosen = new Map<TrackId, number>();
  /** Something changed while stopped: the waves are redrawn once. */
  private dirty = true;

  constructor(private readonly deps: DjViewDeps) {
    deps.store.onChange(() => this.refresh());
    deps.engine.onSessionChange(() => { this.dirty = true; });
    this.refresh();
    requestAnimationFrame(this.frame);
  }

  get isVisible(): boolean {
    return !this.element.hidden;
  }

  show(visible: boolean): void {
    this.element.hidden = !visible;
    if (!visible) return;
    this.dirty = true;
    this.element.focus({ preventScroll: true });
  }

  /** Rebuilds the view if decks, clips or racks changed, otherwise updates values. */
  private refresh(): void {
    const p = this.deps.store.project, shape = shapeOf(p);
    if (shape !== this.shape) {
      this.shape = shape;
      this.build(p);
    }
    this.update(p);
    this.dirty = true;
  }

  private build(p: Project): void {
    const decks = djDecks(p);
    this.decks.clear();
    this.element.replaceChildren();
    if (!decks.A && !decks.B) {
      this.crossfader = null;
      this.machine = null;
      this.element.append(el('div', { className: 'dj-empty' },
        'Put a track on side A and one on side B of the crossfader (the A | B buttons in the session\'s mixer): they become the two decks.'));
      return;
    }
    const waves = el('div', { className: 'dj-decks' });
    const consoles: HTMLElement[] = [];
    for (const side of DECK_SIDES) {
      const track = decks[side];
      if (!track) {
        waves.append(el('div', { className: 'dj-deck missing' }, `Deck ${side}: no track on side ${side} of the crossfader.`));
        consoles.push(el('div', { className: 'dj-console-deck missing' }));
        continue;
      }
      const parts = this.deckParts(p, side, track);
      this.decks.set(side, parts);
      waves.append(this.deckBlock(side, parts));
      consoles.push(this.deckConsole(side, parts));
    }
    const crossfader = this.crossfader = crossfaderSlider(this.deps.store);
    const middle = el('div', { className: 'dj-middle' },
      el('div', { className: 'dj-xfade' }, el('span', {}, 'A'), crossfader, el('span', {}, 'B')));
    const masterRack = p.racksOf(MASTER)[0];
    this.machine = masterRack ? new MacroRow(this.deps.store, p, MASTER, masterRack) : null;
    const master = el('div', { className: 'dj-master' },
      el('span', { className: 'dj-label' }, masterRack?.name ?? 'Master'),
      this.machine?.element ?? el('span', { className: 'muted' }, 'Put a rack on the master: its macros appear here.'));
    this.element.append(waves, el('div', { className: 'dj-console' }, consoles[0], middle, consoles[1]), master);
  }

  private deckParts(p: Project, side: CrossfadeSide, track: Track): DeckParts {
    const { store, engine } = this.deps;
    const clips = new Map<number, HTMLButtonElement>();
    track.slots.forEach((clip, slot) => {
      if (!clip) return;
      const b = el<HTMLButtonElement>('button', { className: 'dj-clip', title: `Launch "${clip.name}" on deck ${side}` },
        el('span', { className: 'dj-clip-name' }, clip.name));
      b.style.setProperty('--clip', clip.color);
      b.onclick = () => engine.launchSlot(track.id, slot);
      clips.set(slot, b);
    });
    const rack = p.racksOf(track.id)[0];
    return {
      track,
      loops: this.loopButtons(side, track.id, p.signature.beatsPerBar),
      slip: this.slipButton(track.id),
      jumps: [this.jumpButton(side, track.id, -1), this.jumpButton(side, track.id, 1)],
      title: el('span', { className: 'dj-title' }),
      place: el('span', { className: 'dj-place' }),
      wave: el<HTMLCanvasElement>('canvas', { className: 'dj-wave' }),
      overview: el<HTMLCanvasElement>('canvas', { className: 'dj-overview' }),
      clips,
      volume: volumeSlider(store, track.mixer.volumeDb, `dj-vol-${track.id}`,
        (volumeDb, mergeKey) => store.apply(setMixer(track.id, { volumeDb }), mergeKey ? { mergeKey } : {})),
      macros: rack ? new MacroRow(store, p, track.id, rack) : null,
    };
  }

  private loopButtons(side: CrossfadeSide, track: TrackId, beatsPerBar: number): Map<number, HTMLButtonElement> {
    const loops = new Map<number, HTMLButtonElement>();
    for (const length of loopLengths(beatsPerBar)) {
      const b = el<HTMLButtonElement>('button', {
        className: 'dj-loop', textContent: loopLabel(length, beatsPerBar),
        title: `Loop ${loopText(length, beatsPerBar)} on deck ${side} (again to let go)`,
      });
      b.onclick = () => this.toggleLoop(track, length);
      loops.set(length, b);
    }
    return loops;
  }

  private jumpButton(side: CrossfadeSide, track: TrackId, direction: -1 | 1): HTMLButtonElement {
    const way = direction < 0 ? 'back' : 'ahead';
    const b = el<HTMLButtonElement>('button', {
      className: 'dj-jump', textContent: direction < 0 ? '◀' : '▶',
      title: `Deck ${side}: move the loop ${way} by its size; without a loop, jump ${way} by the outlined size`,
    });
    b.onclick = () => this.jump(track, direction);
    return b;
  }

  private slipButton(track: TrackId): HTMLButtonElement {
    const slip = el<HTMLButtonElement>('button', {
      className: 'dj-slip', textContent: 'Slip',
      title: 'Letting go of the loop, the clip goes back where it would have been without it',
    });
    const show = () => slip.classList.toggle('on', this.slipping.has(track));
    slip.onclick = () => {
      if (!this.slipping.delete(track)) this.slipping.add(track);
      show();
    };
    show();
    return slip;
  }

  private deckBlock(side: CrossfadeSide, parts: DeckParts): HTMLElement {
    const block = el('div', { className: `dj-deck side-${side.toLowerCase()}` },
      el('div', { className: 'dj-deck-head' }, el('span', { className: 'dj-side' }, side), parts.title, parts.place),
      parts.wave, parts.overview);
    block.style.setProperty('--color', parts.track.color);
    return block;
  }

  private deckConsole(side: CrossfadeSide, parts: DeckParts): HTMLElement {
    const stop = el<HTMLButtonElement>('button', { className: 'dj-stop', textContent: '■', title: `Stop deck ${side} (at the next boundary)` });
    stop.onclick = () => this.deps.engine.stopTrack(parts.track.id);
    const list = parts.clips.size
      ? el('div', { className: 'dj-clips' }, ...parts.clips.values())
      : el('div', { className: 'muted' }, 'No clips in this track\'s slots.');
    return el('div', { className: `dj-console-deck side-${side.toLowerCase()}` },
      el('div', { className: 'dj-console-head' }, el('span', { className: 'dj-side' }, side), el('span', { className: 'dj-track-name' }, parts.track.name), stop),
      list,
      el('div', { className: 'dj-loops' },
        el('span', { className: 'dj-label' }, 'Loop'), parts.jumps[0], ...parts.loops.values(), parts.jumps[1], parts.slip),
      el('div', { className: 'dj-fader' }, el('span', { className: 'dj-label' }, 'Volume'), parts.volume),
      parts.macros?.element ?? el('div', { className: 'muted' }, 'Put a rack on this track: its macros appear here.'));
  }

  /** A loop of `length` beats on the deck, or out of it if that's the loop it has. */
  private toggleLoop(track: TrackId, length: number): void {
    const { store, engine } = this.deps, t = store.project.track(track);
    if (!t) return;
    const off = engine.sessionState(t).playing?.loop?.length === length;
    this.chosen.set(track, length);
    engine.liveLoop(track, off ? null : length, this.slipping.has(track));
  }

  /** The size ◀ ▶ jump by without a loop: the one last chosen, at first a phrase. */
  private chosenSize(track: TrackId): number {
    return this.chosen.get(track) ?? PHRASE_BARS * this.deps.store.project.signature.beatsPerBar;
  }

  /** In a loop, by the loop's size; otherwise by the chosen one. */
  private jump(track: TrackId, direction: -1 | 1): void {
    const { store, engine } = this.deps, t = store.project.track(track);
    if (!t) return;
    const size = engine.sessionState(t).playing?.loop?.length ?? this.chosenSize(track);
    engine.liveJump(track, direction * size);
  }

  /** Values that change without changing the shape: faders, crossfader, macros. */
  private update(p: Project): void {
    for (const parts of this.decks.values()) {
      const track = p.track(parts.track.id);
      if (!track) continue;
      setVolume(parts.volume, track.mixer.volumeDb);
      const rack = p.racksOf(track.id)[0];
      if (rack && parts.macros) parts.macros.update(rack);
    }
    if (this.crossfader) this.crossfader.value = String(p.crossfader);
    const masterRack = p.racksOf(MASTER)[0];
    if (masterRack && this.machine) this.machine.update(masterRack);
  }

  private readonly frame = (): void => {
    requestAnimationFrame(this.frame);
    if (!this.isVisible || (!this.deps.engine.playing && !this.dirty)) return;
    this.dirty = false;
    this.draw();
  };

  /** Headers, clip buttons and canvases of both decks, at the engine's current moment. */
  private draw(): void {
    const p = this.deps.store.project;
    for (const parts of this.decks.values()) {
      const track = p.track(parts.track.id);
      if (track) this.drawDeck(p, track, parts);
    }
  }

  private drawDeck(p: Project, track: Track, parts: DeckParts): void {
    const { engine, peaks } = this.deps, beatsPerBar = p.signature.beatsPerBar;
    const reading = readDeck(track, engine.sessionState(track));
    for (const [slot, button] of parts.clips) {
      button.classList.toggle('playing', reading.playing && reading.slot === slot);
      button.classList.toggle('queued', reading.queued === slot);
    }
    const size = reading.loop ? null : this.chosenSize(track.id);
    for (const [length, button] of parts.loops) {
      button.classList.toggle('on', reading.loop?.length === length);
      button.classList.toggle('chosen', size === length);
    }
    const clip = reading.clip;
    parts.title.textContent = clip ? clip.name : track.name;
    parts.place.textContent = deckStatus(reading, beatsPerBar);
    const audio = clip instanceof AudioClip ? clip : null;
    const loaded = audio ? peaks.get(audio.sample, audio.reversed) : null;
    // the sample is still loading: try again at the next frame
    if (audio && !loaded) this.dirty = true;
    const pic: DeckPicture = {
      clip, elapsed: reading.elapsed, position: reading.position, beatsPerBar, loop: reading.loop,
      sound: audio && loaded ? { peaks: loaded, toSeconds: contentToSeconds(audio, p.tempo), gain: dbToGain(audio.gainDb) } : null,
    };
    const wave = fit(parts.wave);
    if (wave) paintDeckWave(wave, parts.wave.clientWidth, parts.wave.clientHeight, pic);
    const overview = fit(parts.overview);
    if (overview) paintDeckOverview(overview, parts.overview.clientWidth, parts.overview.clientHeight, pic);
  }
}
