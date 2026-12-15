import type { Pt } from '@/lib/geo';

/**
 * The stylised city map from the design. Coordinates live in the map's own space
 * (viewBox "-200 -200 800 1300"); the camera maps them to screen points as
 * `screen = (tx + s * x, ty + s * y)` for a 390×844 reference viewport.
 */

/** Pickup → destination route. */
export const ROUTE: Pt[] = [
  [130, 525],
  [130, 450],
  [250, 450],
  [250, 300],
  [310, 300],
  [310, 190],
];
export const RLEN = 515;

/** Driver approach path → pickup. */
export const DPATH: Pt[] = [
  [250, 675],
  [250, 600],
  [130, 600],
  [130, 525],
];
export const DLEN = 270;

/** Ambient cars that ping-pong along a road: [from, to, phase offset]. */
export const NEAR: [Pt, Pt, number][] = [
  [[10, 450], [130, 450], 0],
  [[190, 555], [190, 690], 0.7],
  [[40, 600], [175, 600], 1.3],
  [[70, 380], [70, 520], 0.4],
  [[250, 470], [250, 585], 1.1],
  [[-50, 520], [-50, 650], 0.2],
  [[190, 330], [190, 440], 1.6],
];

export type RidePhase = 'home' | 'choose' | 'pickup' | 'finding' | 'arriving' | 'trip';

/** Camera per phase: [scale, tx, ty] for the 390×844 reference frame. */
export const CAM: Record<RidePhase, [number, number, number]> = {
  home: [1, 65, -310],
  pickup: [1.3, 26, -382],
  choose: [0.6, 63, -2],
  finding: [1.15, 45, -344],
  arriving: [1.15, -23, -440],
  trip: [1, -25, -80],
};

/**
 * Ride sheet height per phase, in dp, the same on every phone: what is in a sheet does not grow with the screen, so a sheet scaled
 * to the screen's height left a gap under its content on tall phones and cut it on short ones. The values are those that fitted on
 * the owner's 806dp phone. Home is not used: its sheet takes the height of its content (useRideLayout).
 */
export const SHEET_DP: Record<RidePhase, number> = {
  home: 464,
  choose: 420,
  pickup: 276,
  finding: 348,
  arriving: 451,
  trip: 378,
};

/** Ride sheet height per phase (px) on the 844pt reference frame (the design's; see SHEET_DP). */
export const SHEET_H: Record<RidePhase, number> = {
  // 486 on the 844pt frame: 464 on the owner's phone (806dp), a little lower than the design's 490 (468 there)
  home: 486,
  choose: 440,
  // a little taller than the design (262): the title was cut off by the sheet on phones of about 800dp
  pickup: 284,
  // a little taller than the design (330): the whole phase, Cancel included, fits without scrolling
  finding: 364,
  // a little taller than the design (456, 376): the whole of each phase, Cancel included, fits without scrolling
  arriving: 472,
  trip: 396,
};

/** Reference frame the camera values were authored for. */
export const REF = { w: 390, h: 844 };

/** Street labels: [text, x, y, rotate?, fontSize?]. */
export const MAP_LABELS: [string, number, number, number?, number?][] = [
  ['Valencia St', 190, 560, -90],
  ['Mission St', 310, 660, -90],
  ['Guerrero St', 70, 250, -90],
  ['16th St', 390, 450],
  ['18th St', 40, 300],
  ['14th St', 200, 150],
  ['20th St', 80, 600],
  ['Mission Dolores Park', 190, 372, 0, 9],
];
