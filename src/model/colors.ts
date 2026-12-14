import type { Color } from './clip';

/** Strong colours, by hue: red, orange, yellow, lime, green, emerald, cyan, blue, violet,
 *  magenta, pink, brown, white. Saturated, and all light enough for the dark name on the clip
 *  (contrast at least 4.5 with #121417). */
const STRONG: readonly Color[] = [
  '#ff2e3f', '#ff6a00', '#ffd500', '#a6f000', '#1ee34f', '#00e6a0', '#00c6ff',
  '#4583ff', '#a25cff', '#f531e6', '#ff2f8c', '#e07a1f', '#eef0f2',
];

/** The hues in between, as bright: vermilion, amber, citrus, grass, aqua, turquoise, sky,
 *  indigo, purple, fuchsia, rose, sand, grey. (Until 0.3.84 this row was pale: those colours
 *  stay in old projects, they're just no longer offered.) */
const BETWEEN: readonly Color[] = [
  '#ff5a36', '#ffa000', '#e8f000', '#6bff3a', '#00f0c0', '#00e0e6', '#33a6ff',
  '#7b6bff', '#c94dff', '#ff4dc4', '#ff6f8e', '#e8a65a', '#a9b8c8',
];

/** Colours of tracks, clips and scenes: a fixed palette like Live's, so each has its
 *  colour on the controllers' pads (control/palette). Two rows of 13: the main hues on top,
 *  those in between below. */
export const PALETTE: readonly Color[] = [...STRONG, ...BETWEEN];

/** New tracks take the colours in rotation, strong first, without white and grey. */
const ROTATION: readonly Color[] = [...STRONG.slice(0, -1), ...BETWEEN.slice(0, -1)];

export const paletteColor = (index: number): Color => ROTATION[((index % ROTATION.length) + ROTATION.length) % ROTATION.length];
