import { describe, expect, it } from 'vitest';
import { sequentialIds } from '../../../src/core/id';
import { AudioClip } from '../../../src/model/audio-clip';
import { setMixer } from '../../../src/store/edits';
import { importSampleToSlot } from '../../../src/store/session-edits';
import { gridLine, waveColumns, PLAYHEAD_AT, WAVE_BARS } from '../../../src/ui/dj/deck-wave';
import { contentSpan, deckPlace, deckStatus, djDecks, loopLabel, loopLengths, loopText, placeText, readDeck } from '../../../src/ui/dj/dj-decks';
import { sampleRef, setup } from '../../helpers/fixtures';

/** A looping clip of 8 beats (the fixture's sample: 2 bars at 120 BPM). */
const loopClip = (): AudioClip => {
  const ids = sequentialIds();
  return AudioClip.fromSample(ids.next('clip'), sampleRef(ids), '#fff').withLoop({ enabled: true, start: 0, end: 8 });
};

describe('the DJ decks', () => {
  it('are the first track on side A and the first on side B of the crossfader', () => {
    const s = setup({ audio: 3 });
    expect(djDecks(s.store.project)).toEqual({ A: null, B: null });
    s.store.apply(setMixer(s.track(1), { crossfade: 'A' }));
    s.store.apply(setMixer(s.track(2), { crossfade: 'A' }));
    s.store.apply(setMixer(s.track(0), { crossfade: 'B' }));
    const decks = djDecks(s.store.project);
    expect(decks.A?.id).toBe(s.track(1));
    expect(decks.B?.id).toBe(s.track(0));
  });

  it('read the playing clip, its elapsed beats and where it is in its content (loops included)', () => {
    const s = setup({ audio: 1, sample: true });
    const sample = s.store.project.sample(s.sampleId)!;
    s.store.apply(importSampleToSlot(sample, s.track(0), 1));
    const track = s.store.project.track(s.track(0))!;
    const playing = readDeck(track, { playing: { slot: 1, elapsed: 10 }, queued: null, followsArrangement: false });
    expect(playing).toMatchObject({ slot: 1, playing: true, queued: null, elapsed: 10, position: 2 });
    expect(playing.clip?.id).toBe(track.slots[1]!.id);
    expect(playing.loop).toBeNull();
    const looped = readDeck(track, { playing: { slot: 1, elapsed: 10, loop: { start: 8, length: 4 } }, queued: null, followsArrangement: false });
    expect(looped.loop).toEqual({ start: 8, length: 4 });
  });

  it('without a playing clip show the queued one from its start, otherwise nothing', () => {
    const s = setup({ audio: 1, sample: true });
    s.store.apply(importSampleToSlot(s.store.project.sample(s.sampleId)!, s.track(0), 0));
    const track = s.store.project.track(s.track(0))!;
    expect(readDeck(track, { playing: null, queued: { slot: 0 }, followsArrangement: false }))
      .toMatchObject({ slot: 0, playing: false, queued: 0, elapsed: 0, position: 0 });
    expect(readDeck(track, { playing: null, queued: 'stop', followsArrangement: false }))
      .toMatchObject({ clip: null, slot: null, queued: null, position: null });
  });

  it('stopped, show the loaded clip where it had got to; a queued clip comes first', () => {
    const s = setup({ audio: 1, sample: true });
    const sample = s.store.project.sample(s.sampleId)!;
    s.store.apply(importSampleToSlot(sample, s.track(0), 0));
    s.store.apply(importSampleToSlot(sample, s.track(0), 2));
    const track = s.store.project.track(s.track(0))!;
    const stopped = { playing: null, queued: null, followsArrangement: false };
    const loaded = readDeck(track, stopped, { slot: 2, elapsed: 10 });
    expect(loaded).toMatchObject({ slot: 2, playing: false, queued: null, elapsed: 10, position: 2 });
    expect(loaded.clip?.id).toBe(track.slots[2]!.id);
    expect(deckStatus(loaded, 4)).toBe('stopped · bar 1 · 1/8 · 2 bars to the loop');
    expect(readDeck(track, { ...stopped, queued: { slot: 0 } }, { slot: 2, elapsed: 10 })).toMatchObject({ slot: 0, queued: 0, elapsed: 0 });
    expect(readDeck(track, stopped, { slot: 1, elapsed: 0 })).toMatchObject({ clip: null, slot: null });
  });

  it('place the deck in bars, 8-bar phrases and bars left to the loop or the end', () => {
    const clip = loopClip().withLoop({ enabled: true, start: 0, end: 256 });
    expect(deckPlace(clip, 147, 4)).toEqual({ bar: 37, phraseBar: 5, barsLeft: 28, until: 'loop' });
    expect(placeText(deckPlace(clip, 147, 4))).toBe('bar 37 · 5/8 · 28 bars to the loop');
    expect(placeText(deckPlace(clip, 252, 4))).toBe('bar 64 · 8/8 · 1 bar to the loop');
    const once = clip.withLoop({ enabled: false, start: 0, end: 256 }).withRegion({ start: 0, end: 64 });
    expect(deckPlace(once, 0, 4)).toEqual({ bar: 1, phraseBar: 1, barsLeft: 16, until: 'end' });
  });

  it('say "next" for a queued clip and "stopped" without one', () => {
    const clip = loopClip();
    const reading = { clip, slot: 0, playing: false, queued: 0, elapsed: 0, position: 0, loop: null };
    expect(deckStatus(reading, 4)).toBe('next · bar 1 · 1/8 · 2 bars to the loop');
    expect(deckStatus({ ...reading, playing: true }, 4)).toBe('bar 1 · 1/8 · 2 bars to the loop');
    expect(deckStatus({ ...reading, clip: null, position: null }, 4)).toBe('stopped');
    expect(deckStatus({ ...reading, playing: true, loop: { start: 0, length: 16 } }, 4)).toBe('bar 1 · 1/8 · loop 4 bars');
  });

  it('live loop sizes: a beat, half a bar, 1 to 16 bars, labelled in bars', () => {
    expect(loopLengths(4)).toEqual([1, 2, 4, 8, 16, 32, 64]);
    expect(loopLengths(4).map(b => loopLabel(b, 4))).toEqual(['1/4', '1/2', '1', '2', '4', '8', '16']);
    expect(loopLengths(3)).toEqual([1, 1.5, 3, 6, 12, 24, 48]);
    expect([loopText(2, 4), loopText(4, 4), loopText(8, 4)]).toEqual(['1/2 bar', '1 bar', '2 bars']);
  });

  it('the overview covers from the earliest of start and loop to the wrap, or the region without loop', () => {
    const clip = loopClip().withLoop({ enabled: true, start: 0, end: 8 }).withRegion({ start: 4, end: 8 });
    expect(contentSpan(clip)).toEqual({ start: 0, end: 8 });
    expect(contentSpan(clip.withLoop({ enabled: false, start: 0, end: 8 }))).toEqual({ start: 4, end: 8 });
  });
});

describe('the scrolling wave', () => {
  it('maps each pixel to the clip beat heard then: nothing before the start, the loop wraps', () => {
    const clip = loopClip(), width = 640;
    const perPx = (WAVE_BARS * 4) / width, head = width * PLAYHEAD_AT;
    const cols = waveColumns(clip, 6, width, 4);
    expect(cols).toHaveLength(width);
    // the playhead's column is the clip beat now
    expect(cols[Math.round(head)]!.from).toBeCloseTo(6 + (Math.round(head) - head) * perPx);
    // far behind the start nothing played yet
    expect(cols[0]).toBeNull();
    // ahead, past the loop's end (8), the clip is back at its start
    const wrapped = cols.find((c, x) => x > head && c !== null && c.from < 6)!;
    expect(wrapped.from).toBeLessThan(perPx);
  });

  it('draws beat, bar and phrase lines where the clip crosses them, and marks the wrap', () => {
    const col = (from: number) => ({ from, to: from + 0.1 });
    expect(gridLine(col(0.5), col(0.6), 4)).toBeNull();
    expect(gridLine(col(0.95), col(1.05), 4)).toBe('beat');
    expect(gridLine(col(3.95), col(4.05), 4)).toBe('bar');
    expect(gridLine(col(31.95), col(32.05), 4)).toBe('phrase');
    expect(gridLine(col(7.95), col(0.05), 4)).toBe('wrap');
    expect(gridLine(null, col(1), 4)).toBeNull();
  });
});
