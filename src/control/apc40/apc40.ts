/* The APC40 mkII on the session, as in Live: the 8×5 grid launches the clips of the red box
 * (the arrows move it), the scene buttons launch the rows, below are stop, select,
 * mute (activator), solo, record arm and A|B (the crossfader's side) of each track, the faders, the
 * master and the crossfader; on an armed MIDI
 * track the empty slots record (as ● in the session), Session turns overdub on; the top knobs do pan,
 * the 8 "Device Control" knobs move the parameters of the chosen device (the "blue hand"),
 * in banks of 8. The LEDs are decided by the program, every round: clip colour, green for the one
 * playing, blinking for the queued one (the controller does it); only what changes is sent.
 * While the DJ view is on screen the controller plays the two decks instead, deck A on the left half
 * and deck B on the right one, with the master's effects along the bottom row of the grid and each
 * deck's effects on Clip Stop and Select of its half (see dj-layout); Shift brings back the session's
 * knobs, faders, buttons and block map (the effects stay, and with Shift they latch). The device
 * knobs and the rest stay as they are.
 * The controller doesn't know Web MIDI: it receives messages with `receive` and sends with `out`. */
import { type ParamSpec } from '../../devices/params';
import type { DeviceId, TrackId } from '../../core/id';
import type { TrackSessionState } from '../../engine/session';
import { nextCrossfadeSide, type CrossfadeSide } from '../../model/crossfader';
import { MASTER } from '../../model/project';
import { MidiTrack, type Track } from '../../model/track';
import { slotRef, type ClipRef } from '../../store/clip-ref';
import { setCrossfader, setEffectEnabled, setMasterMixer, setMixer } from '../../store/edits';
import type { DeckControls } from '../../ui/dj/deck-controls';
import { djDecks, loopLengths } from '../../ui/dj/dj-decks';
import { isArmed } from '../../ui/session/slot-face';
import {
  bipolar, ccKey, noteKey, PARAMS_PER_BANK, SessionSurface, SETTLE_MS, type BlockLight, type SceneLight, type SlotLight,
} from '../session-surface';
import {
  CC, COLOR, CROSSFADE_LED, dongleChallenge, faderToDb, IDENTITY_REQUEST, identityDeviceId, introduction, isDongleResponse, knobToPan, ledMessages,
  MODE, NOTE, ON, padAt, padNote, paletteIndex, panToKnob, relative, RING, SCENES, STOP_LED, TRACKS, TRIGGERED,
} from './protocol';
import {
  DECK_FX_BUTTONS, DECK_FX_RACK, deckButtons, deckEffect, djColumn, djPad, DJ_SLOT_ROWS, faderTarget, fxPadColor, jumpPadColor, knobMacro, loopPadColor, slipPadColor, stopPadColor, type DjPad,
} from './dj-layout';
import { MacroPads } from '../macro-pads';

export { INSTRUMENT_KEY, type DetailView, type SurfaceEngine, type SurfaceHost } from '../session-surface';

/** At most this many messages per round: the APC40 mkII processes MIDI slowly, in bursts it
 *  hangs. What's left goes in the next round. */
const MAX_SEND = 32;
/** How long each startup reply (identity, challenge) is awaited before going on anyway. */
const HANDSHAKE_MS = 1000;
/** Live sends the challenge two of its rounds (100 ms) after the introduction. */
const CHALLENGE_DELAY_MS = 200;
/** After how long the Device knob rings are resent to a newly chosen device: the
 *  controller may lose the ones sent right away (they go dark until the value changes). */
const RINGS_AGAIN_MS = 250;

/** The startup, as in Live: ask for the identity, introduce ourselves, do the challenge, then work. */
type Phase = 'identity' | 'challenge' | 'ready';

/** Sets a button's light (on a track's column, `channel`). */
type SetNote = (n: number, v: number | boolean, channel?: number) => void;

/** A deck as its pads light up: the track and its session state. */
interface DeckLeds {
  readonly track: Track;
  readonly state: TrackSessionState;
}

/** What the DJ grid's lights are computed from, once per round. */
interface DjFrame {
  readonly controls: DeckControls;
  readonly decks: Record<CrossfadeSide, DeckLeds | null>;
  readonly lengths: readonly number[];
}

/** A deck pad: neither free nor one of the master's effects. */
type DeckPad = Exclude<DjPad, null | { kind: 'fx' }>;

/** The buttons of the tracks' columns (the channel says which track). */
const TRACK_BUTTONS: ReadonlySet<number> = new Set([NOTE.clipStop, NOTE.trackSelect, NOTE.activator, NOTE.solo, NOTE.recordArm, NOTE.crossfadeAssign]);

const NOT_YET: Readonly<Record<number, string>> = {
  [NOTE.sends]: 'The sends', [NOTE.user]: 'The User mode',
  [NOTE.nudgeMinus]: 'The nudge', [NOTE.nudgePlus]: 'The nudge',
};

export class Apc40 extends SessionSurface {
  protected readonly label = 'APC40';
  protected readonly mergePrefix = 'apc';
  protected readonly width = TRACKS;
  /** In the DJ layout the decks' slots are one row fewer: the last is the master's effects. */
  protected get height(): number {
    return this.djControls ? DJ_SLOT_ROWS : SCENES;
  }
  protected readonly maxSend = MAX_SEND;
  private tempoSteps = 0;
  private bankMode = false;
  /** Off: nothing is sent to the knobs (neither values nor ring type). To find out whether
   *  a controller hangs because of the knob messages. */
  knobFeedback = true;
  private phase: Phase = 'identity';
  private phaseAt = 0;
  private challengeSent = false;
  /** The controller's device ID, from its identity reply (Live does the same). */
  private device = 0;
  /** The Device knobs' device (and bank) last time, and when to resend its rings. */
  private ringsOf = '';
  private ringsAgainAt = Infinity;
  /** The master's effects on the DJ layout's bottom row. */
  private readonly fx = new MacroPads(this.host.store, this.host.springs);

  /** The controller has just been connected: it's asked who it is (see `handshake`). */
  start(): void {
    this.stopped = false;
    this.sent.clear();
    this.touched.clear();
    this.ringsOf = '';
    this.phase = 'identity';
    this.phaseAt = this.now();
    this.out([...IDENTITY_REQUEST]);
  }

  get ready(): boolean {
    return this.phase === 'ready';
  }

  /** Advances the startup: introduction (Ableton mode) with the obtained device ID, challenge, then the LEDs. If
   *  a reply doesn't arrive it goes on anyway. */
  protected handshake(data: ArrayLike<number> | null): void {
    const now = this.now();
    if (this.phase === 'identity') {
      const id = data ? identityDeviceId(data) : null;
      if (id === null && now - this.phaseAt < HANDSHAKE_MS) return;
      this.device = id ?? 0;
      this.out(introduction(MODE.ableton, this.device));
      this.phase = 'challenge';
      this.phaseAt = now;
      this.challengeSent = false;
      return;
    }
    if (this.phase !== 'challenge') return;
    if (!this.challengeSent) {
      if (now - this.phaseAt < CHALLENGE_DELAY_MS) return;
      const random = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo));
      this.out(dongleChallenge(this.device, random(0, 2_000_000), random(2_000_001, 4_000_000)));
      this.challengeSent = true;
      this.phaseAt = now;
      return;
    }
    if (!(data && isDongleResponse(data)) && now - this.phaseAt < HANDSHAKE_MS) return;
    this.phase = 'ready';
    this.settleUntil = now + SETTLE_MS;
    const ring = this.host.ui.sessionRing;
    this.setRing(ring?.track ?? 0, ring?.scene ?? 0);
    this.refresh();
  }

  /** The controller goes away (or the app closes): LEDs off and back to generic mode. */
  stop(): void {
    this.stopped = true;
    this.darken();
    this.out(introduction(MODE.generic, this.device));
  }

  protected input(kind: number, channel: number, number: number, value: number): boolean {
    if (kind === 0x90 && value > 0) this.press(number, channel);
    else if (kind === 0x80 || kind === 0x90) this.release(number, channel);
    else if (kind === 0xb0) this.control(number, channel, value);
    return kind !== 0x80 && kind !== 0x90;
  }

  // ---------------------------------------------------------------- buttons

  private press(note: number, channel: number): void {
    const pad = padAt(note);
    const dj = this.djControls;
    if (pad && dj) return this.pressDjPad(dj, note, pad.col, pad.row);
    if (pad) return this.shift ? this.jumpToBlock(pad.col, pad.row) : this.launchPad(pad.col, pad.row);
    const deckFx = dj && deckEffect(note, channel);
    if (deckFx) return this.pressDeckEffect(buttonKey(note, channel), deckFx.side, deckFx.index);
    if (note >= NOTE.sceneLaunch && note < NOTE.sceneLaunch + SCENES) return this.launchScene(note - NOTE.sceneLaunch);
    if (TRACK_BUTTONS.has(note)) {
      const track = this.buttonTrack(channel);
      if (track) this.pressTrackButton(note, track);
      return;
    }
    if (this.pressButton(note)) return;
    const missing = NOT_YET[note];
    if (missing) this.host.say(`APC40: ${missing} isn't in studiomio yet.`);
  }

  // ---------------------------------------------------------------- DJ layout

  /** The decks' controls while the DJ view is on screen, otherwise null. */
  private get djControls(): DeckControls | null {
    const dj = this.host.dj;
    return dj?.visible ? dj.controls : null;
  }

  /** The DJ layout on screen without Shift: the halves play the decks, the knobs above and the faders their macros. */
  private get djMode(): boolean {
    return this.djControls !== null && !this.shift;
  }

  /** A deck's slot launches as in the session; a loop size loops (again: lets go), ◀ ▶ move it, Slip
   *  and ■ as on screen; an effect pad plays the master's macro (with Shift it latches); with Shift
   *  the other pads are the block map. */
  private pressDjPad(controls: DeckControls, note: number, col: number, row: number): void {
    const pad = djPad(col, row);
    if (pad?.kind === 'fx') return this.pressEffect(note, pad.index);
    if (this.shift) return this.jumpToBlock(col, row);
    const track = pad && djDecks(this.project)[pad.side];
    if (!pad || !track) return;
    switch (pad.kind) {
      case 'slot': return this.launchTrackSlot(track, this.ring.scene + row);
      case 'jump': return controls.jump(track.id, pad.direction);
      case 'slip': return controls.toggleSlip(track.id);
      case 'stop': return this.host.engine.stopTrack(track.id);
      case 'loop': {
        const length = loopLengths(this.project.signature.beatsPerBar)[pad.index];
        if (length !== undefined) controls.toggleLoop(track.id, length);
      }
    }
  }

  /** Macro `index` of the master's first rack, from the pad `note`. */
  private pressEffect(note: number, index: number): void {
    const rack = this.project.chainRacksOf(MASTER)[0];
    if (rack) this.fx.press(note, MASTER, rack, index, this.shift);
  }

  /** Macro `index` of the second rack of deck `side`, from the button `key` (with Shift it latches). */
  private pressDeckEffect(key: number, side: CrossfadeSide, index: number): void {
    const deck = djDecks(this.project)[side];
    const rack = deck && this.project.chainRacksOf(deck.id)[DECK_FX_RACK];
    if (deck && rack) this.fx.press(key, deck.id, rack, index, this.shift);
  }

  /** The deck of column `col`'s half. */
  private deckAt(col: number): Track | undefined {
    return djDecks(this.project)[djColumn(col).side] ?? undefined;
  }

  /** The track of a column's buttons (stop, select…): in the DJ layout the deck of the halves' first columns. */
  private buttonTrack(col: number): Track | undefined {
    if (!this.djMode) return this.trackAt(col);
    const side = deckButtons(col);
    return side ? djDecks(this.project)[side] ?? undefined : undefined;
  }

  /** A button of a track's column: stop, select, activator (mute), solo, record arm, A|B (the
   *  crossfader's side, as in Live: none → A → B → none). */
  private pressTrackButton(note: number, track: Track): void {
    switch (note) {
      case NOTE.clipStop: return this.host.engine.stopTrack(track.id);
      case NOTE.trackSelect: return this.selectOwner(track.id);
      case NOTE.activator: return this.apply(setMixer(track.id, { mute: !track.mixer.mute }));
      case NOTE.recordArm: return this.arm(track);
      case NOTE.crossfadeAssign: return this.apply(setMixer(track.id, { crossfade: nextCrossfadeSide(track.mixer.crossfade) }));
      default: return this.apply(setMixer(track.id, { solo: !track.mixer.solo }));
    }
  }

  /** Record arm: like ⌨ on the track, the computer keyboard and MIDI keyboards play it and its empty
   *  slots record. Only MIDI tracks record. */
  private arm(track: Track): void {
    if (track instanceof MidiTrack) this.host.ui.toggleKeyboardTrack(track.id);
    else this.host.say(`APC40: only MIDI tracks record (${track.name} isn't one).`);
  }

  /** The other buttons; false if it isn't one studiomio uses. */
  private pressButton(note: number): boolean {
    const { engine } = this.host;
    switch (note) {
      case NOTE.master: this.selectOwner(MASTER); return true;
      case NOTE.stopAllClips: engine.stopAllClips(); return true;
      case NOTE.shift: this.shift = true; return true;
      case NOTE.bank: this.bankMode = !this.bankMode; return true;
      case NOTE.up: this.moveRing(0, -this.step(this.height)); return true;
      case NOTE.down: this.moveRing(0, this.step(this.height)); return true;
      case NOTE.left: this.moveRing(-this.step(TRACKS), 0); return true;
      case NOTE.right: this.moveRing(this.step(TRACKS), 0); return true;
      case NOTE.play:
        if (this.shift) this.host.stopAndRewind();
        else this.host.togglePlay();
        return true;
      case NOTE.metronome: this.host.toggleMetronome(); return true;
      case NOTE.session: this.host.recorder.toggleOverdub(); return true;
      case NOTE.record: this.host.arrangementRecorder?.toggle(); return true;
      case NOTE.tapTempo: this.tap(); return true;
      case NOTE.pan: return true;
      case NOTE.deviceLeft: this.moveDevice(-1); return true;
      case NOTE.deviceRight: this.moveDevice(1); return true;
      case NOTE.bankLeft: this.moveBank(-1); return true;
      case NOTE.bankRight: this.moveBank(1); return true;
      case NOTE.deviceOnOff: this.toggleDevice(); return true;
      case NOTE.deviceLock: this.toggleLock(); return true;
      case NOTE.clipDeviceView: this.toggleClipDevice(); return true;
      case NOTE.detailView: this.toggleDetail(); return true;
      default: return false;
    }
  }

  private release(note: number, channel: number): void {
    if (note === NOTE.shift) this.shift = false;
    if (padAt(note)) this.fx.release(note);
    else if (TRACK_BUTTONS.has(note)) this.fx.release(buttonKey(note, channel));
    // once a track (or the master) is chosen, the rings are resent also after release
    if (note === NOTE.trackSelect || note === NOTE.master) this.ringsAgainAt = this.now() + RINGS_AGAIN_MS;
  }

  /** With Shift (or with Bank on) the arrows move the box by a whole page. */
  private step(page: number): number {
    return this.shift || this.bankMode ? page : 1;
  }

  // ---------------------------------------------------------------- devices

  private moveBank(delta: number): void {
    const c = this.controlled();
    if (c) this.setBank(c.bank + delta);
  }

  private toggleDevice(): void {
    const c = this.controlled();
    if (c?.device.enabled === null || !c) return;
    this.apply(setEffectEnabled(c.owner, c.device.key as DeviceId, !c.device.enabled));
  }

  private toggleLock(): void {
    const c = this.controlled();
    this.locked = this.locked || !c ? null : { owner: c.owner, device: c.device.key };
    if (c) this.host.say(this.locked ? `APC40: knobs locked on ${c.device.type.label}.` : 'APC40: the knobs follow the chosen track.');
  }

  /** Clip/Device View: from the devices to the chosen track's clip, and vice versa. */
  private toggleClipDevice(): void {
    const owner = this.selectedOwner;
    if (!owner) return;
    if (this.host.detail !== 'devices' || owner === MASTER) return this.host.openDevices(owner);
    const ref = this.clipToShow(owner);
    if (ref) this.host.openClip(ref);
    else this.host.say('APC40: the track has no clips in the session.');
  }

  /** Detail View: shows or hides the bottom area. */
  private toggleDetail(): void {
    if (this.host.detail) return this.host.closeDetail();
    const owner = this.selectedOwner ?? this.project.tracks[0]?.id;
    if (owner) this.host.openDevices(owner);
  }

  /** The clip to open: the playing one, or the first in the box, or the track's first. */
  private clipToShow(id: TrackId): ClipRef | null {
    const track = this.project.track(id);
    if (!track) return null;
    const playing = this.host.engine.sessionState(track).playing;
    const r = this.ring;
    const inRing = track.slots.findIndex((c, s) => c && s >= r.scene && s < r.scene + this.height);
    const slot = playing?.slot ?? (inRing >= 0 ? inRing : track.slots.findIndex(Boolean));
    const clip = slot >= 0 ? track.slots[slot] : null;
    return clip ? slotRef(id, clip.id) : null;
  }

  // ---------------------------------------------------------------- continuous controls

  private control(cc: number, channel: number, value: number): void {
    if (cc === CC.tempo) return this.turnTempo(value);
    if (this.now() < this.settleUntil) return;
    if (this.djMode && this.djControl(cc, channel, value)) return;
    if (cc === CC.trackFader) {
      const track = this.trackAt(channel);
      if (track) this.later(`vol-${track.id}`, () => this.move(setMixer(track.id, { volumeDb: faderToDb(value) }), `apc-vol-${track.id}`));
    } else if (cc === CC.masterFader) {
      this.later('master', () => this.move(setMasterMixer({ volumeDb: faderToDb(value) }), 'apc-master'));
    } else if (cc === CC.crossfader) {
      this.later('crossfader', () => this.move(setCrossfader(knobToPan(value)), 'apc-crossfader'));
    } else if (cc >= CC.trackKnob && cc < CC.trackKnob + TRACKS) {
      const track = this.trackAt(cc - CC.trackKnob);
      this.touch(ccKey(cc), value);
      if (track) this.later(`pan-${track.id}`, () => this.move(setMixer(track.id, { pan: knobToPan(value) }), `apc-pan-${track.id}`));
    } else if (cc >= CC.deviceKnob && cc < CC.deviceKnob + PARAMS_PER_BANK) {
      this.touch(ccKey(cc), value);
      this.turnParam(cc - CC.deviceKnob, value / 127);
    }
    // cue level: studiomio doesn't have it yet
  }

  /** The tempo encoder: a BPM per step, a tenth with Shift. */
  private turnTempo(value: number): void {
    this.tempoSteps += relative(value) * (this.shift ? 0.1 : 1);
    this.later('tempo', () => {
      const steps = this.tempoSteps;
      this.tempoSteps = 0;
      if (steps) this.setBpm(this.project.tempo.bpm + steps, 'apc-tempo');
    });
  }

  /** In the DJ layout each half's knobs above are its deck's macros 1-4, its first fader the deck's
   *  volume and the others macros 5-7. False if it isn't one of those. */
  private djControl(cc: number, col: number, value: number): boolean {
    if (cc === CC.trackFader) {
      const deck = this.deckAt(col), target = faderTarget(col);
      if (!deck) return true;
      if (target === 'volume') this.later(`vol-${deck.id}`, () => this.move(setMixer(deck.id, { volumeDb: faderToDb(value) }), `apc-vol-${deck.id}`));
      else this.turnMacro(deck.id, target.macro, value);
      return true;
    }
    if (cc < CC.trackKnob || cc >= CC.trackKnob + TRACKS) return false;
    const knob = cc - CC.trackKnob, deck = this.deckAt(knob);
    this.touch(ccKey(cc), value);
    if (deck) this.turnMacro(deck.id, knobMacro(knob), value);
    return true;
  }

  // ---------------------------------------------------------------- LED

  protected override muted(key: string): boolean {
    return !this.knobFeedback && key.startsWith('c:');
  }

  protected ledMessages(status: number, number: number, value: number): number[][] {
    return ledMessages(status, number, value);
  }

  protected leds(): Map<string, number> {
    const { engine } = this.host;
    const p = this.project;
    const leds = new Map<string, number>();
    // on = 127 as in Live; the blinking is done by the controller (no timed traffic from here)
    const note = (n: number, v: number | boolean, channel = 0) => leds.set(noteKey(n, channel), ledValue(v));
    const tracks = this.ringTracks();

    const dj = this.djControls;
    if (dj) this.djLeds(note, dj);
    else this.gridLeds(note, tracks);
    // scenes (RGB buttons): steady green if one of their clips plays (like the clips), blinking if
    // something in the row is queued; otherwise the scene's colour (white if it has none), off
    // if the row is empty
    for (let i = 0; i < SCENES; i++) note(NOTE.sceneLaunch + i, sceneColor(this.sceneLight(i)));
    tracks.forEach((_, c) => this.trackLeds(note, this.buttonTrack(c), c));
    if (dj) this.deckEffectLeds(note);
    note(NOTE.master, this.masterSelected);
    note(NOTE.stopAllClips, p.tracks.some(t => engine.sessionState(t).playing));
    // transport and navigation
    note(NOTE.play, engine.playing);
    note(NOTE.metronome, engine.metronomeOn);
    note(NOTE.record, !!this.host.arrangementRecorder?.recording);
    note(NOTE.session, this.host.recorder.overdub);
    note(NOTE.up, this.canMove('up'));
    note(NOTE.down, this.canMove('down'));
    note(NOTE.left, this.canMove('left'));
    note(NOTE.right, this.canMove('right'));
    note(NOTE.bank, this.bankMode);
    note(NOTE.pan, true);
    note(NOTE.sends, false);
    note(NOTE.user, false);
    // knobs above the tracks: the pan (in the DJ layout the decks' macros)
    tracks.forEach((t, c) => {
      const [style, value] = this.knobLight(t, c);
      leds.set(ccKey(CC.trackRing + c), style);
      leds.set(ccKey(CC.trackKnob + c), value);
    });
    this.deviceLeds(leds, note);
    note(NOTE.deviceLock, this.locked !== null);
    note(NOTE.clipDeviceView, this.host.detail === 'devices');
    note(NOTE.detailView, this.host.detail !== null);
    return leds;
  }

  /** The grid (Shift: the overview of the blocks). */
  private gridLeds(note: SetNote, tracks: readonly (Track | undefined)[]): void {
    const ring = this.ring;
    for (let row = 0; row < SCENES; row++) {
      for (let col = 0; col < TRACKS; col++) {
        note(padNote(col, row), this.shift ? overviewColor(this.blockLight(col, row)) : padColor(this.slotLight(tracks[col], ring.scene + row)));
      }
    }
  }

  /** A knob above the tracks: its ring's style and value. */
  private knobLight(t: Track | undefined, col: number): readonly [style: number, value: number] {
    if (!this.djMode) return t ? [RING.pan, panToKnob(t.mixer.pan)] : [RING.off, 0];
    const deck = this.deckAt(col);
    const macro = deck && this.project.chainRacksOf(deck.id)[0]?.macros[knobMacro(col)];
    return macro ? [RING.volume, Math.round(macro.value)] : [RING.off, 0];
  }

  /** The DJ grid: the decks' slots as in the session, their loop controls, the master's effects
   *  (with Shift the block map, but for the effects). */
  private djLeds(note: SetNote, controls: DeckControls): void {
    const { engine } = this.host;
    const decks = djDecks(this.project);
    const view = (t: Track | null): DeckLeds | null => (t ? { track: t, state: engine.sessionState(t) } : null);
    const frame: DjFrame = { controls, decks: { A: view(decks.A), B: view(decks.B) }, lengths: loopLengths(this.project.signature.beatsPerBar) };
    for (let row = 0; row < SCENES; row++) {
      for (let col = 0; col < TRACKS; col++) note(padNote(col, row), this.djPadColor(frame, col, row));
    }
  }

  private djPadColor(frame: DjFrame, col: number, row: number): number {
    const pad = djPad(col, row);
    if (pad?.kind === 'fx') return this.effectColor(padNote(col, row), pad.index);
    if (this.shift) return overviewColor(this.blockLight(col, row));
    const deck = pad && frame.decks[pad.side];
    return pad && deck ? this.deckPadColor(frame, deck, pad, row) : COLOR.off;
  }

  private deckPadColor({ controls, lengths }: DjFrame, deck: DeckLeds, pad: DeckPad, row: number): number {
    switch (pad.kind) {
      case 'slot': return padColor(this.slotLight(deck.track, this.ring.scene + row));
      case 'jump': return jumpPadColor(!!deck.state.playing);
      case 'slip': return slipPadColor(controls.slips(deck.track.id));
      case 'stop': return deck.state.queued === 'stop' ? TRIGGERED(COLOR.red) : stopPadColor(!!deck.state.playing);
      case 'loop': {
        const length = lengths[pad.index];
        return length === undefined ? COLOR.off : loopPadColor(controls.loopLight(deck.track.id, deck.state, length));
      }
    }
  }

  /** The decks' effect buttons: lit while their macro is on (Clip Stop blinks while it's latched). */
  private deckEffectLeds(note: SetNote): void {
    const decks = djDecks(this.project);
    for (const [n, c] of DECK_FX_BUTTONS) {
      const fx = deckEffect(n, c);
      const deck = fx && decks[fx.side];
      const macro = fx && deck && this.project.chainRacksOf(deck.id)[DECK_FX_RACK]?.macros[fx.index];
      const light = macro ? this.fx.light(buttonKey(n, c), macro) : 'off';
      if (n === NOTE.clipStop) note(n, light === 'latched' ? STOP_LED.blink : STOP_LED[light], c);
      else note(n, light !== 'off', c);
    }
  }

  /** An effect pad: macro `index` of the master's first rack, off if it has none or moves nothing. */
  private effectColor(note: number, index: number): number {
    const macro = this.project.chainRacksOf(MASTER)[0]?.macros[index];
    if (!macro?.mappings.length) return fxPadColor('none');
    const light = this.fx.light(note, macro);
    return fxPadColor(light === 'off' ? 'ready' : light);
  }

  /** The buttons of the column of track `t` (`c`: its channel). */
  private trackLeds(note: SetNote, t: Track | undefined, c: number): void {
    note(NOTE.clipStop, STOP_LED_OF[this.stopLight(t)], c);
    note(NOTE.trackSelect, !!t && !this.masterSelected && t.id === this.host.ui.track, c);
    note(NOTE.activator, !!t && !t.mixer.mute, c);
    note(NOTE.solo, !!t?.mixer.solo, c);
    note(NOTE.recordArm, !!t && isArmed(t, this.host.ui.keyboardTracks), c);
    note(NOTE.crossfadeAssign, CROSSFADE_LED[t?.mixer.crossfade ?? 'none'], c);
  }

  /** The knobs' device: its rings and values, and the buttons that move between devices and banks. */
  private deviceLeds(leds: Map<string, number>, note: SetNote): void {
    const dev = this.controlled();
    this.host.ui.setControlledDevice(dev ? { owner: dev.owner, device: dev.device.key } : null);
    this.ringsAgain(dev ? `${dev.owner}/${dev.device.key}/${dev.bank}` : '');
    for (let i = 0; i < PARAMS_PER_BANK; i++) {
      const spec = dev?.params[i];
      leds.set(ccKey(CC.deviceRing + i), ringStyle(spec));
      leds.set(ccKey(CC.deviceKnob + i), dev && spec ? Math.round(this.heardUnit(dev, spec) * 127) : 0);
    }
    note(NOTE.deviceLeft, !!dev && dev.index > 0);
    note(NOTE.deviceRight, !!dev && dev.index < dev.chain.length - 1);
    note(NOTE.bankLeft, !!dev && dev.bank > 0);
    note(NOTE.bankRight, !!dev && dev.bank < dev.banks - 1);
    note(NOTE.deviceOnOff, !!dev && dev.device.enabled !== false);
  }

  /** When the knobs' device changes (`shown`), shortly after all its rings (type and value) are
   *  resent, even those that didn't change: the APC40 may have lost the first ones, and a
   *  lost ring would stay dark until its value changes. */
  private ringsAgain(shown: string): void {
    if (shown !== this.ringsOf) {
      this.ringsOf = shown;
      this.ringsAgainAt = this.now() + RINGS_AGAIN_MS;
    } else if (this.now() >= this.ringsAgainAt) {
      this.ringsAgainAt = Infinity;
      for (let i = 0; i < PARAMS_PER_BANK; i++) {
        this.sent.delete(ccKey(CC.deviceRing + i));
        this.sent.delete(ccKey(CC.deviceKnob + i));
      }
    }
  }
}

/** A slot's pad, as in Live: the playing one is steady green, the queued one blinks
 *  green, the one recording blinks red, the other clips have their colour, the empty slots of
 *  an armed track are dark red, the other empty slots off. */
function padColor(light: SlotLight): number {
  switch (light) {
    case 'queued': return TRIGGERED(COLOR.green);
    case 'playing': return COLOR.green;
    case 'recording': return TRIGGERED(COLOR.red);
    case 'armed': return COLOR.redHalf;
    case 'off': return COLOR.off;
    default: return paletteIndex(light.clip);
  }
}

/** Shift held: the block map. White where the box is, green if something plays,
 *  amber if there are clips, dimly lit if it's empty. */
function overviewColor(light: BlockLight): number {
  switch (light) {
    case 'off': return COLOR.off;
    case 'ring': return COLOR.white;
    case 'playing': return COLOR.green;
    case 'clips': return COLOR.amber;
    case 'empty': return COLOR.dim;
  }
}

/** A LED's value: a boolean is on or off, a number is already the colour or the state. */
/** A button's key among the effects held (MacroPads): the buttons below the grid have the same note
 *  in every column, and the pads' keys are their notes (below 128). */
const buttonKey = (note: number, channel: number): number => 128 * (channel + 1) + note;

function ledValue(v: number | boolean): number {
  if (typeof v === 'number') return v;
  return v ? ON : 0;
}

/** A scene button: blinking if queued, green if playing, otherwise the scene's colour (white if
 *  it has none), off if the row is empty. */
function sceneColor(s: SceneLight): number {
  switch (s) {
    case 'queued': return TRIGGERED(COLOR.green);
    case 'playing': return COLOR.green;
    case 'off': return COLOR.off;
    default: return s.color ? paletteIndex(s.color) : COLOR.white;
  }
}

/** A clip stop button: blinking with the stop queued, lit while the track plays. */
const STOP_LED_OF: Readonly<Record<'off' | 'playing' | 'queued', number>> = {
  queued: STOP_LED.blink,
  playing: STOP_LED.on,
  off: STOP_LED.off,
};

/** The LED ring around a device knob: centred for bipolar parameters, off with nothing mapped. */
function ringStyle(spec: ParamSpec | undefined): number {
  if (!spec) return RING.off;
  return bipolar(spec) ? RING.pan : RING.volume;
}
