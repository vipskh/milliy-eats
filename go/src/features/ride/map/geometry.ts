import { CAM, REF, SHEET_H, type RidePhase, SHEET_DP } from '@/data/map';
import type { Pt } from '@/lib/geo';

/**
 * Map geometry shared by the map layers, the camera and the ride sheet.
 *
 * The design's city lives in map space (viewBox "-200 -200 800 1300"). We draw the same
 * grid but extend it well beyond that box so tablets / unfolded foldables / landscape never
 * show an empty edge. Roads, parks and water outside the original box follow the design's
 * own pattern (minor roads every 120/150, majors offset by 60/75, the bay to the east).
 */
export const EXT = { x0: -1500, y0: -1200, x1: 2100, y1: 2400 } as const;
export const EXT_W = EXT.x1 - EXT.x0;
export const EXT_H = EXT.y1 - EXT.y0;

const span = (start: number, step: number, lo: number, hi: number) => {
  const out: number[] = [];
  let v = start + Math.ceil((lo - start) / step) * step;
  for (; v <= hi; v += step) out.push(v);
  return out;
};

/** Road centre lines. Water covers x ≥ ~470, so lines stop at the shoreline. */
export const ROADS = {
  minorV: span(-110, 120, EXT.x0, 620),
  minorH: span(-75, 150, EXT.y0, EXT.y1),
  majorV: span(-170, 120, EXT.x0, 620),
  majorH: span(-150, 150, EXT.y0, EXT.y1),
};

/** Diagonal avenue `M-200 1100 L600 300` (y = 900 - x), extended both ways. */
export const DIAGONAL = { from: [-1500, 2400] as Pt, to: [900, 0] as Pt };

export const PARKS: { x: number; y: number; w: number; h: number; r: number }[] = [
  { x: -56, y: 156, w: 100, h: 138, r: 8 },
  { x: 136, y: 306, w: 108, h: 138, r: 8 },
  { x: 256, y: 681, w: 48, h: 138, r: 6 },
];

/** The river/bay outline from the design (only its curvy western edge needs SVG). */
export const WATER_D =
  'M472 -200 C440 0 522 160 482 330 C442 500 532 660 502 820 C482 960 522 1040 502 1100 L600 1100 L600 -200 Z';
/** Bounding box of the curvy part of the shoreline (everything east of x=532 is open water). */
export const WATER_BOX = { x: 440, y: -200, w: 92, h: 1360 };

/** Bounding box of the route layer (ROUTE + DPATH incl. casing width). */
export const ROUTE_BOX = { x: 110, y: 170, w: 220, h: 530 };

/** Worklet-safe `along()` — position + heading (deg, 0 = north, clockwise) at fraction t of a polyline. */
export function alongW(pts: readonly Pt[], t: number): { x: number; y: number; a: number } {
  'worklet';
  let tot = 0;
  for (let i = 1; i < pts.length; i++) tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  let d = Math.max(0, Math.min(1, t)) * tot;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l || i === pts.length - 1) {
      const f = l ? Math.min(1, d / l) : 0;
      return {
        x: a[0] + (b[0] - a[0]) * f,
        y: a[1] + (b[1] - a[1]) * f,
        a: (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI,
      };
    }
    d -= l;
  }
  const last = pts[pts.length - 1];
  return { x: last[0], y: last[1], a: 0 };
}

/**
 * Smoothed heading at fraction t: the direction between two points ~`look` map units behind and
 * ahead, so the car turns through corners instead of snapping (the prototype eases the rotate
 * over its 1s CSS transition instead).
 */
export function headingW(pts: readonly Pt[], len: number, t: number, look = 14): number {
  'worklet';
  const e = look / len;
  const p0 = alongW(pts, Math.max(0, t - e));
  const p1 = alongW(pts, Math.min(1, t + e));
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  if (Math.abs(dx) + Math.abs(dy) < 0.001) return alongW(pts, t).a;
  return (Math.atan2(dx, -dy) * 180) / Math.PI;
}

// ─── Layout: sheet heights + camera ──────────────────────────────────────────────

/** Minimum ride-sheet heights for short screens (from the iPhone Duo folded layout). */
const SHEET_MIN: Record<RidePhase, number> = { home: 330, choose: 410, pickup: 276, finding: 318, arriving: 330, trip: 300 };

export type RideFrame = {
  W: number;
  H: number;
  wide: boolean;
  /** Top of the floating map controls (design: 58 on the 390×844 frame). */
  controlsTop: number;
};

/** Wide layout: the ride sheet floats on the left at this width. */
export const WIDE_SHEET_W = 384;

/** Ride sheet height for a phase. Design values on 844pt+ screens, scaled down (≤62% of the window) on short ones. */
export function sheetHeight(ph: RidePhase, f: RideFrame): number {
  if (f.wide) return Math.max(240, f.H - 16 - (f.controlsTop + 66));
  // the same height on every phone (never more than 70% of a small screen: there the content scrolls)
  return Math.round(Math.min(SHEET_DP[ph], f.H * 0.7));
}

/**
 * Camera for a phase, adapted from the 390×844 reference frame to the real window
 * (the iPhone Duo prototype's maths): the region the design kept visible — between the top
 * controls (y=100) and the sheet — is fitted into the real visible region (right of the
 * floating sheet when wide), centred, never zoomed in beyond the design scale.
 * Map point (x, y) → screen (tx + s·x, ty + s·y).
 */
export function cameraFor(ph: RidePhase, f: RideFrame, sheetPx: number) {
  const [s0, tx0, ty0] = CAM[ph];
  const oy1 = REF.h - SHEET_H[ph];
  const nx0 = f.wide ? 16 + WIDE_SHEET_W + 12 : 0;
  const nx1 = f.wide ? f.W - 16 : f.W;
  const ny0 = f.wide ? f.controlsTop + 6 : f.controlsTop + 42;
  const ny1 = f.wide ? f.H - 16 : f.H - sheetPx;
  const bS = Math.max(0.2, Math.min(1, (ny1 - ny0) / (oy1 - 100), (nx1 - nx0) / REF.w));
  const offY = (ny1 - ny0 - (oy1 - 100) * bS) / 2;
  const cxm = (nx0 + nx1) / 2;
  return { s: s0 * bS, tx: cxm + (tx0 - REF.w / 2) * bS, ty: ny0 + offY + (ty0 - 100) * bS };
}
