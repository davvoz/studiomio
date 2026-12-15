import { describe, expect, it } from 'vitest';
import { sequentialIds, type TrackId } from '../../../src/core/id';
import type { TrackSessionState } from '../../../src/engine/session';
import { Project } from '../../../src/model/project';
import type { Track } from '../../../src/model/track';
import { addTrack } from '../../../src/store/edits';
import { ProjectStore } from '../../../src/store/project-store';
import { DeckControls } from '../../../src/ui/dj/deck-controls';

function rig() {
  const ids = sequentialIds();
  const store = new ProjectStore(Project.empty('t', ids, 4), ids);
  store.apply(addTrack('midi'));
  const track = store.project.tracks[0].id;
  let state: TrackSessionState = { playing: null, queued: null, followsArrangement: false };
  const calls: string[] = [];
  const engine = {
    sessionState: (_: Track) => state,
    liveLoop: (t: TrackId, length: number | null, slip = false) => { calls.push(`loop ${t === track} ${length} ${slip}`); },
    liveJump: (t: TrackId, by: number) => { calls.push(`jump ${t === track} ${by}`); },
  };
  const controls = new DeckControls(() => store.project, engine);
  return { controls, track, calls, setState: (s: TrackSessionState) => { state = s; } };
}

describe('DeckControls', () => {
  it('without a loop the chosen size is outlined (a phrase at first); in a loop only its size is on', () => {
    const r = rig();
    const lights = () => [4, 16, 32].map(l => r.controls.loopLight(r.track, { playing: null, queued: null, followsArrangement: false }, l));
    expect(lights()).toEqual(['off', 'off', 'chosen']);
    r.controls.toggleLoop(r.track, 16);
    expect(lights()).toEqual(['off', 'chosen', 'off']);
    const looping: TrackSessionState = { playing: { slot: 0, elapsed: 3, loop: { start: 0, length: 4 } }, queued: null, followsArrangement: false };
    expect([4, 16].map(l => r.controls.loopLight(r.track, looping, l))).toEqual(['on', 'off']);
  });

  it('a size loops, the same size lets go (with slip if the deck has it); ◀ ▶ go by the loop or the chosen size', () => {
    const r = rig();
    let changes = 0;
    r.controls.onChange(() => { changes++; });
    r.controls.toggleSlip(r.track);
    r.controls.toggleLoop(r.track, 8);
    r.controls.jump(r.track, -1);
    r.setState({ playing: { slot: 0, elapsed: 3, loop: { start: 0, length: 8 } }, queued: null, followsArrangement: false });
    r.controls.jump(r.track, 1);
    r.controls.toggleLoop(r.track, 8);
    expect(r.calls).toEqual(['loop true 8 true', 'jump true -8', 'jump true 8', 'loop true null true']);
    expect(r.controls.slips(r.track)).toBe(true);
    expect(changes).toBe(3);
  });
});
