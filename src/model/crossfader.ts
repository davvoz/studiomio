/* The crossfader, as in Live: each mixer channel can be assigned to side A or B, or to neither (the
 * crossfader doesn't touch it). The position goes from −1 (all A) to 1 (all B); in the middle both
 * sides play at full volume, and moving towards one side fades out only the other. Pure maths. */

export type CrossfadeSide = 'A' | 'B';

export const CROSSFADE_SIDES: readonly CrossfadeSide[] = ['A', 'B'];

/** The gain (0..1) of a channel assigned to `side` with the crossfader at `position`: full on its own
 *  half, on the other half it fades out (equal power) down to silence at the far end. */
export function crossfadeGain(side: CrossfadeSide | undefined, position: number): number {
  if (!side) return 1;
  // how far the crossfader went towards the other side
  const away = side === 'A' ? position : -position;
  if (away <= 0) return 1;
  return away >= 1 ? 0 : Math.cos((away * Math.PI) / 2);
}

/** The next assignment, as the A|B button of a controller cycles it: none → A → B → none. */
export function nextCrossfadeSide(side: CrossfadeSide | undefined): CrossfadeSide | undefined {
  if (!side) return 'A';
  return side === 'A' ? 'B' : undefined;
}

/** A position within −1..1; a number that isn't one (NaN) is the middle. */
export const clampCrossfader = (position: number): number => (Number.isNaN(position) ? 0 : Math.max(-1, Math.min(1, position)));
