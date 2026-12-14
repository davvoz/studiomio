/* A group's slot in the session: the clips of its tracks in that row, which its ▶ launches. */
import type { TrackId } from '../core/id';
import type { Clip, Color } from './clip';
import type { Project } from './project';

export interface RowClip {
  readonly track: TrackId;
  readonly clip: Clip;
}

/** The clips of the group's tracks in row `slot` (groups inside it included, they have none). */
export const groupRowClips = (project: Project, group: TrackId, slot: number): RowClip[] =>
  project.soundingTracks(group).flatMap(t => {
    const clip = t.slots[slot];
    return clip ? [{ track: t.id, clip }] : [];
  });

/** The colour all the clips share, or null if they have different colours (or there are none). */
export function sharedColor(clips: readonly RowClip[]): Color | null {
  const first = clips[0]?.clip.color.toLowerCase();
  return first && clips.every(c => c.clip.color.toLowerCase() === first) ? clips[0].clip.color : null;
}
