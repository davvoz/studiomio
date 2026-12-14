import { asId } from '../core/id';
import { SAMPLER, upgradeZoneTune } from '../devices/instruments/sampler/sampler';
import { Tempo, TimeSignature } from '../core/music-time';
import type { Placement } from '../model/arrangement';
import type { Clip } from '../model/clip';
import { clampCrossfader, CROSSFADE_SIDES, type CrossfadeSide } from '../model/crossfader';
import type { KeyMap, KeyTarget } from '../model/key-map';
import { parseTargetKey, targetKey } from '../model/envelope';
import { DEFAULT_LAUNCH_QUANTUM } from '../model/launch';
import { checkMidiMap, MIXER_CONTROLS, type MidiMap, type MidiMapping, type MidiTarget, type MixerControl } from '../model/midi-map';
import { Project, type ChainOwner } from '../model/project';
import { MACRO_MODES, springFor, type DeviceKey, type Macro, type MacroMode, type MacroSpring, type Rack, type RackList } from '../model/rack';
import { NO_RECORD_QUANTIZE, sameRecordQuantize, type RecordQuantize } from '../model/record-settings';
import type { SampleRef } from '../model/sample';
import { DEFAULT_INSTRUMENT, type EffectSettings } from '../model/device';
import { AudioTrack, BusTrack, GroupTrack, MidiTrack, type MixerSettings, type Sends, type Track, type TrackProps } from '../model/track';
import { decodeEnvelopes, defaultClipCodecs, encodeEnvelopes, type ClipCodec } from './clip-codecs';
import { decodeInstrument, encodeInstrument } from './device-codec';
import { JsonReader, type Json, type JsonObject } from './json-reader';

export const PROJECT_FORMAT = 'studiomio-project';
export const PROJECT_VERSION = 15;

/** How to write and rebuild a track kind. */
export interface TrackType {
  readonly kind: string;
  /** Builds the track from the common properties; `r` gives access to the kind's own fields. */
  create(props: TrackProps<Clip>, r: JsonReader): Track;
  /** The kind's own fields, to add to the common ones. */
  encodeExtra(track: Track): JsonObject;
  /** Empty prototype, used to know which clips the kind accepts. */
  readonly accepts: (clip: Clip) => boolean;
}

const probe = (t: Track) => (clip: Clip) => t.accepts(clip);

export const defaultTrackTypes: readonly TrackType[] = [
  {
    kind: 'audio',
    create: props => AudioTrack.create(props as TrackProps<never>),
    encodeExtra: () => ({}),
    accepts: probe(AudioTrack.empty(asId('probe'), '', '', 0)),
  },
  {
    kind: 'midi',
    create: (props, r) => MidiTrack.create({ ...(props as TrackProps<never>), instrument: decodeInstrument(r.get('instrument')) }),
    encodeExtra: t => ({ instrument: encodeInstrument((t as MidiTrack).instrument) }),
    accepts: probe(MidiTrack.empty(asId('probe'), '', '', 0)),
  },
  {
    kind: 'group',
    create: (props, r) => GroupTrack.create({ ...(props as TrackProps<never>), folded: r.has('folded') && r.bool('folded') }),
    encodeExtra: (t): JsonObject => ((t as GroupTrack).folded ? { folded: true } : {}),
    accepts: probe(GroupTrack.empty(asId('probe'), '', '', 0)),
  },
  {
    kind: 'bus',
    create: (props, r) => BusTrack.create({ ...(props as TrackProps<never>), folded: r.has('folded') && r.bool('folded') }),
    encodeExtra: (t): JsonObject => ((t as BusTrack).folded ? { folded: true } : {}),
    accepts: probe(BusTrack.empty(asId('probe'), '', '')),
  },
];

/** Format upgrades: entry N brings a file from version N to N+1. */
type Migration = (json: JsonObject) => JsonObject;
const migrations: Record<number, Migration> = {
  // 1 → 2: MIDI tracks have an instrument
  1: json => ({
    ...json,
    tracks: (json.tracks as JsonObject[]).map(t => (t.kind === 'midi' ? { ...t, instrument: encodeInstrument(DEFAULT_INSTRUMENT) } : t)),
  }),
  // 2 → 3: every track has an effect chain
  2: json => ({ ...json, tracks: (json.tracks as JsonObject[]).map(t => ({ ...t, effects: [] })) }),
  // 3 → 4: the master too has an effect chain
  3: json => ({ ...json, masterEffects: [] }),
  // 4 → 5: the session has a launch quantization
  4: json => ({ ...json, launchQuantization: DEFAULT_LAUNCH_QUANTUM }),
  // 5 → 6: clips can have modulations (optional field: nothing changes)
  5: json => json,
  // 6 → 7: devices can play project samples (optional field)
  6: json => json,
  // 7 → 8: chains can have racks with macros (optional field)
  7: json => json,
  // 8 → 9: tracks can be in a group (optional field, and the "group" kind)
  8: json => json,
  // 9 → 10: an effect can listen to another track, the sidechain (optional field)
  9: json => json,
  // 10 → 11: the buses (optional field) and the tracks' sends to the buses (optional field)
  10: json => json,
  // 11 → 12: the Sampler's zones no longer have Tune and Fine: they go into the zone's Transpose and Detune
  11: json => ({
    ...json,
    tracks: (json.tracks as JsonObject[]).map(t => {
      const inst = t.instrument as JsonObject | undefined;
      if (inst?.type !== SAMPLER.type) return t;
      const params = upgradeZoneTune(inst.params as Record<string, number>, inst.samples as JsonObject | undefined);
      return { ...t, instrument: { ...inst, params } };
    }),
  }),
  // 12 → 13: the modulators (LFO, Envelope) have their targets (optional field)
  12: json => json,
  // 13 → 14: a MIDI clip can have the sound the instrument takes when it starts (optional field)
  13: json => json,
  // 14 → 15: the quantization of what's recorded (optional field)
  14: json => json,
};

/** The record quantization: written only when there is one. */
const encodeRecordQuantize = (q: RecordQuantize): JsonObject =>
  (sameRecordQuantize(q, NO_RECORD_QUANTIZE) ? {} : { recordQuantize: { grid: q.grid, triplet: q.triplet, strength: q.strength, ends: q.ends } });

const decodeRecordQuantize = (r: JsonReader): RecordQuantize =>
  ({ grid: r.str('grid'), triplet: r.bool('triplet'), strength: r.num('strength'), ends: r.bool('ends') });

/** Project ⇄ JSON. Clip and track kinds are extensible registries: a new kind
 *  brings its own codec without changing this class. */
export class ProjectCodec {
  private readonly clips: Map<string, ClipCodec>;
  private readonly tracks: Map<string, TrackType>;

  constructor(clips: readonly ClipCodec[] = defaultClipCodecs, tracks: readonly TrackType[] = defaultTrackTypes) {
    this.clips = new Map(clips.map(c => [c.kind, c]));
    this.tracks = new Map(tracks.map(t => [t.kind, t]));
  }

  stringify(project: Project): string {
    return JSON.stringify(this.encode(project), null, 1);
  }

  parse(text: string): Project {
    return this.decode(JsonReader.parse(text).raw);
  }

  encode(p: Project): JsonObject {
    return {
      format: PROJECT_FORMAT,
      version: PROJECT_VERSION,
      id: p.id,
      name: p.name,
      tempo: p.tempo.bpm,
      signature: [p.signature.numerator, p.signature.denominator],
      loop: { enabled: p.loop.enabled, start: p.loop.start, end: p.loop.end },
      master: encodeMixer(p.master),
      ...(p.crossfader ? { crossfader: p.crossfader } : {}),
      masterEffects: p.masterEffects.map(encodeEffect),
      ...encodeRacks('masterRacks', p.masterRacks),
      ...(p.masterAutomation.length ? { masterAutomation: encodeEnvelopes(p.masterAutomation) } : {}),
      ...(p.masterAutomationOn ? {} : { masterAutomationOff: true }),
      launchQuantization: p.launchQuantization,
      ...encodeRecordQuantize(p.recordQuantize),
      scenes: p.scenes.map(s => ({ id: s.id, name: s.name, ...(s.color ? { color: s.color } : {}) })),
      samples: p.samples.map(encodeSample),
      tracks: p.tracks.map(t => this.encodeTrack(t)),
      // without buses the file stays as the previous versions wrote it
      ...(p.buses.length ? { buses: p.buses.map(b => this.encodeTrack(b)) } : {}),
      ...encodeKeyMap(p.keyMap),
      ...encodeMidiMap(p.midiMap),
    };
  }

  private encodeTrack(t: Track): JsonObject {
    return {
      kind: t.kind, id: t.id, name: t.name, color: t.color,
      ...(t.group ? { group: t.group } : {}),
      mixer: encodeMixer(t.mixer),
      ...(Object.keys(t.sends).length ? { sends: { ...t.sends } as JsonObject } : {}),
      arrangement: t.arrangement.map(pl => ({
        id: pl.id, start: pl.start, length: pl.length, offset: pl.offset,
        ...(pl.fadeIn ? { fadeIn: pl.fadeIn } : {}), ...(pl.fadeOut ? { fadeOut: pl.fadeOut } : {}),
        clip: this.encodeClip(pl.clip),
      })),
      slots: t.slots.map(c => (c ? this.encodeClip(c) : null)),
      effects: t.effects.map(encodeEffect),
      ...encodeRacks('racks', t.racks),
      ...this.trackType(t.kind).encodeExtra(t),
    };
  }

  decode(json: unknown): Project {
    const r = new JsonReader(ProjectCodec.migrate(new JsonReader(json)));
    const sig = r.numbers('signature');
    if (sig.length !== 2) r.get('signature').fail('expected [numerator, denominator]');
    const loop = r.get('loop');
    try {
      return Project.create({
        id: asId(r.str('id')),
        name: r.str('name'),
        tempo: new Tempo(r.num('tempo')),
        signature: new TimeSignature(sig[0], sig[1]),
        loop: { enabled: loop.bool('enabled'), start: loop.num('start'), end: loop.num('end') },
        master: decodeMixer(r.get('master')),
        crossfader: r.has('crossfader') ? clampCrossfader(r.num('crossfader')) || undefined : undefined,
        masterEffects: r.array('masterEffects').map(decodeEffect),
        masterRacks: decodeRacks(r, 'masterRacks'),
        masterAutomation: r.has('masterAutomation') ? decodeEnvelopes(r.get('masterAutomation')) : undefined,
        masterAutomationOff: r.has('masterAutomationOff') && r.bool('masterAutomationOff') ? true : undefined,
        launchQuantization: r.str('launchQuantization'),
        recordQuantize: r.has('recordQuantize') ? decodeRecordQuantize(r.get('recordQuantize')) : undefined,
        scenes: r.array('scenes').map(s => ({ id: asId(s.str('id')), name: s.str('name'), ...(s.has('color') ? { color: s.str('color') } : {}) })),
        samples: r.array('samples').map(decodeSample),
        tracks: r.array('tracks').map(t => this.decodeTrack(t)),
        buses: r.has('buses') ? r.array('buses').map(b => this.decodeTrack(b) as BusTrack) : undefined,
        keyMap: r.has('keyMap') ? r.array('keyMap').map(decodeKeyMapping) : undefined,
        midiMap: r.has('midiMap') ? decodeMidiMap(r) : undefined,
      });
    } catch (e) {
      // model rules violated (e.g. slots and scenes don't match): format error
      if (e instanceof Error && (e instanceof RangeError || e.name === 'Error')) r.fail(e.message);
      throw e;
    }
  }

  private encodeClip(c: Clip): JsonObject {
    const codec = this.clips.get(c.kind);
    if (!codec?.handles(c)) throw new Error(`no codec for "${c.kind}" clips`);
    return codec.encode(c);
  }

  private decodeClip(r: JsonReader): Clip {
    const kind = r.str('kind');
    const codec = this.clips.get(kind) ?? r.get('kind').fail(`unknown clip kind: ${kind}`);
    return codec.decode(r);
  }

  private decodeTrack(r: JsonReader): Track {
    const kind = r.str('kind');
    const type = this.tracks.get(kind) ?? r.get('kind').fail(`unknown track kind: ${kind}`);
    const clipFor = (cr: JsonReader): Clip => {
      const clip = this.decodeClip(cr);
      if (!type.accepts(clip)) cr.fail(`a ${kind} track can't contain a ${clip.kind} clip`);
      return clip;
    };
    const arrangement: Placement[] = r.array('arrangement').map(p => ({
      id: asId(p.str('id')), start: p.num('start'), length: p.num('length'), offset: p.num('offset'),
      ...(p.has('fadeIn') ? { fadeIn: p.num('fadeIn') } : {}), ...(p.has('fadeOut') ? { fadeOut: p.num('fadeOut') } : {}),
      clip: clipFor(p.get('clip')),
    }));
    return type.create({
      id: asId(r.str('id')), name: r.str('name'), color: r.str('color'),
      group: r.has('group') ? asId<'track'>(r.str('group')) : undefined,
      mixer: decodeMixer(r.get('mixer')),
      sends: r.has('sends') ? decodeSends(r.get('sends')) : undefined,
      arrangement: arrangement.toSorted((a, b) => a.start - b.start),
      slots: r.array('slots').map(s => (s.raw === null ? null : clipFor(s))),
      effects: r.array('effects').map(decodeEffect),
      racks: decodeRacks(r, 'racks'),
    }, r);
  }

  private trackType(kind: string): TrackType {
    const type = this.tracks.get(kind);
    if (!type) throw new Error(`no codec for "${kind}" tracks`);
    return type;
  }

  private static migrate(r: JsonReader): JsonObject {
    if (r.str('format') !== PROJECT_FORMAT) r.get('format').fail('not a studiomio project');
    let version = r.int('version');
    if (version > PROJECT_VERSION) r.get('version').fail(`created by a newer version of studiomio (format ${version})`);
    let json = r.raw as JsonObject;
    for (; version < PROJECT_VERSION; version++) {
      const step = migrations[version] ?? r.get('version').fail(`format ${version} no longer supported`);
      json = { ...step(json), version: version + 1 };
    }
    return json;
  }
}

const encodeMixer = (m: MixerSettings): JsonObject => ({
  volumeDb: m.volumeDb, pan: m.pan, mute: m.mute, solo: m.solo, ...(m.crossfade ? { crossfade: m.crossfade } : {}),
});

const decodeMixer = (r: JsonReader): MixerSettings => ({
  volumeDb: r.num('volumeDb'), pan: r.num('pan'), mute: r.bool('mute'), solo: r.bool('solo'),
  ...(r.has('crossfade') ? { crossfade: decodeCrossfade(r) } : {}),
});

function decodeCrossfade(r: JsonReader): CrossfadeSide {
  const side = r.str('crossfade') as CrossfadeSide;
  return CROSSFADE_SIDES.includes(side) ? side : r.get('crossfade').fail(`unknown crossfader side: ${side}`);
}

const decodeSends = (r: JsonReader): Sends => Object.fromEntries(r.keys().map(k => [k, r.num(k)]));

const encodeSample = (s: SampleRef): JsonObject => ({
  id: s.id, name: s.name, file: s.file, sampleRate: s.sampleRate, channels: s.channels, frames: s.frames,
  analysis: s.analysis && {
    tempo: s.analysis.tempo, sensitivity: s.analysis.sensitivity, transients: [...s.analysis.transients] as Json[],
  },
});

const decodeSample = (r: JsonReader): SampleRef => ({
  id: asId(r.str('id')), name: r.str('name'), file: r.str('file'),
  sampleRate: r.num('sampleRate'), channels: r.int('channels'), frames: r.int('frames'),
  analysis: r.nullable('analysis', a => ({ tempo: a.num('tempo'), sensitivity: a.num('sensitivity'), transients: a.numbers('transients') })),
});

const encodeEffect = (e: EffectSettings): JsonObject => ({
  id: e.id, enabled: e.enabled, ...encodeInstrument(e), ...(e.sidechain ? { sidechain: e.sidechain } : {}),
  ...(e.targets?.length ? { targets: e.targets.map(t => (t ? targetKey(t) : null)) } : {}),
});

const decodeEffect = (r: JsonReader): EffectSettings => ({
  id: asId(r.str('id')), enabled: r.bool('enabled'), ...decodeInstrument(r),
  ...(r.has('sidechain') ? { sidechain: asId<'track'>(r.str('sidechain')) } : {}),
  ...(r.has('targets') ? { targets: r.array('targets').map(t => (t.raw === null ? null : parseTargetKey(t.asString()))) } : {}),
});

/** The racks are written only if there are any. */
const encodeRacks = (field: string, racks: RackList): JsonObject => (racks.length ? {
  [field]: racks.map(rk => ({
    id: rk.id, name: rk.name, devices: [...rk.devices],
    macros: rk.macros.map(m => ({
      name: m.name, value: m.value, mappings: m.mappings.map(x => ({ ...x })), ...(m.mode && m.mode !== 'knob' ? { mode: m.mode } : {}),
      ...(m.mode === 'spring' && m.spring ? { spring: { ...m.spring } } : {}),
    })),
  })),
} : {});

const decodeRacks = (r: JsonReader, field: string): RackList | undefined =>
  (r.has(field) ? r.array(field).map(decodeRack) : undefined);

const decodeRack = (r: JsonReader): Rack => ({
  id: asId(r.str('id')),
  name: r.nullable('name', n => n.asString()),
  devices: r.array('devices').map(d => d.asString() as DeviceKey),
  macros: r.array('macros').map((m): Macro => ({
    name: m.nullable('name', n => n.asString()),
    value: m.num('value'),
    mappings: m.array('mappings').map(x => ({ device: x.str('device') as DeviceKey, param: x.str('param'), min: x.num('min'), max: x.num('max') })),
    // toggles, buttons and springs (the knobs don't write the kind); an unknown kind is a knob
    ...(m.has('mode') && MACRO_MODES.some(([mode]) => mode === m.str('mode')) ? { mode: m.str('mode') as MacroMode } : {}),
    ...(m.has('mode') && m.str('mode') === 'spring' && m.has('spring')
      ? { spring: decodeSpring(m.get('spring')) } : {}),
  })),
});

const decodeSpring = (s: JsonReader): MacroSpring => springFor(s.num('rest'), s.num('time'), s.bool('sync'));

/** The keyboard is written only if it's mapped (and only what applies: racks and devices that exist). */
const encodeKeyMap = (map: KeyMap): JsonObject => (map.length ? {
  keyMap: map.map(({ key, target }): JsonObject => ({ key, ...encodeTarget(target) })),
} : {});

const decodeKeyMapping = (r: JsonReader): { key: string; target: KeyTarget } => {
  const target = decodeTarget(r);
  if (target.kind !== 'macro' && target.kind !== 'param') return r.get('kind').fail(`unknown keyboard mapping: ${target.kind}`);
  return { key: r.str('key'), target };
};

/** MIDI like the keyboard: the control (type, channel, number) next to the target. */
const encodeMidiMap = (map: MidiMap): JsonObject => (map.length ? {
  midiMap: map.map(({ control: c, target }): JsonObject => ({ type: c.type, channel: c.channel, number: c.number, ...encodeTarget(target) })),
} : {});

const decodeMidiMap = (r: JsonReader): MidiMap => {
  const map = r.array('midiMap').map((m): MidiMapping => {
    const type = m.str('type');
    if (type !== 'cc' && type !== 'note') return m.get('type').fail(`unknown MIDI control: ${type}`);
    return { control: { type, channel: m.int('channel'), number: m.int('number') }, target: decodeTarget(m) };
  });
  checkMidiMap(map);
  return map;
};

const encodeTarget = (t: MidiTarget): JsonObject => {
  switch (t.kind) {
    case 'macro': return { kind: t.kind, owner: t.owner, rack: t.rack, index: t.index };
    case 'param': return { kind: t.kind, owner: t.owner, device: t.device, param: t.param };
    case 'mixer': return { kind: t.kind, owner: t.owner, mixer: t.control };
    case 'send': return { kind: t.kind, owner: t.owner, bus: t.bus };
  }
};

const decodeTarget = (r: JsonReader): MidiTarget => {
  const owner = r.str('owner') as ChainOwner;
  const kind = r.str('kind');
  if (kind === 'macro') return { kind, owner, rack: asId(r.str('rack')), index: r.int('index') };
  if (kind === 'param') return { kind, owner, device: r.str('device') as DeviceKey, param: r.str('param') };
  if (kind === 'mixer') {
    const control = r.str('mixer') as MixerControl;
    if (!MIXER_CONTROLS.includes(control)) return r.get('mixer').fail(`unknown mixer control: ${control}`);
    return { kind, owner, control };
  }
  if (kind === 'send') return { kind, owner: asId(owner), bus: asId(r.str('bus')) };
  return r.get('kind').fail(`unknown mapping: ${kind}`);
};
