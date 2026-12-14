import { describe, expect, it } from 'vitest';
import type { Color } from '../../src/model/clip';
import { groupRowClips, sharedColor } from '../../src/model/group-row';
import { GroupTrack } from '../../src/model/track';
import { setClipColor, slotRef } from '../../src/store/clip-ref';
import { groupTracks } from '../../src/store/edits';
import { newSlotMidiClip } from '../../src/store/session-edits';
import { setup } from '../helpers/fixtures';

/** MIDI 0 (outside), MIDI 1 and 2 grouped; clips in row 0 on 1 and 2, in row 1 only on 2, on 0 in every row. */
function grouped() {
  const { store, track } = setup({ midi: 3 });
  const ids = [track(0), track(1), track(2)];
  for (const [t, slot] of [[0, 0], [0, 1], [1, 0], [2, 0], [2, 1]]) store.apply(newSlotMidiClip({ track: ids[t], slot }));
  store.apply(groupTracks([ids[1], ids[2]]));
  const group = store.project.tracks.find(t => t instanceof GroupTrack)!;
  return { store, ids, group: group.id };
}

describe('a group\'s row in the session', () => {
  it('takes the clips of the group\'s tracks in that row, not those of other tracks', () => {
    const { store, ids, group } = grouped();
    expect(groupRowClips(store.project, group, 0).map(c => c.track)).toEqual([ids[1], ids[2]]);
    expect(groupRowClips(store.project, group, 1).map(c => c.track)).toEqual([ids[2]]);
    expect(groupRowClips(store.project, group, 2)).toEqual([]);
  });

  it('has a colour only when all its clips share one', () => {
    const { store, ids, group } = grouped();
    const row = () => groupRowClips(store.project, group, 0);
    expect(sharedColor([])).toBeNull();
    expect(sharedColor(row())).toBeNull(); // each clip still has its track's colour
    store.apply(setClipColor(row().map(c => slotRef(c.track, c.clip.id)), '#AbCdEf' as Color));
    expect(sharedColor(row())).toBe('#AbCdEf');
    const other = store.project.track(ids[1])!.slots[0]!;
    store.apply(setClipColor([slotRef(ids[1], other.id)], '#abcdef' as Color));
    expect(sharedColor(row())).not.toBeNull(); // the same colour written differently
  });
});
