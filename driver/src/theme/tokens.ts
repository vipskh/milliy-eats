/**
 * Milliy design tokens, ported 1:1 from the design handoff (`[data-k]` CSS custom properties).
 *
 * These values feed two consumers:
 *  - NativeWind classes (`bg-surface-2`, `text-text-3`, …) via CSS variables set by ThemeProvider.
 *  - JS-only consumers (react-native-svg fills, gradients, boxShadow strings, icon colours) via `useTheme()`.
 */

export type ThemeName = 'light' | 'dark';
export type AccentName = 'lime' | 'mint' | 'blue' | 'coral';

export type Palette = {
  desk: string;
  bg: string;
  surface2: string;
  surface3: string;
  line: string;
  lineStrong: string;
  text1: string;
  text2: string;
  text3: string;
  inv: string;
  invInk: string;
  scrim: string;
  glass: string;
  glassLine: string;
  shadow: string;
  ok: string;
  err: string;
  errSoft: string;
  warn: string;
  info: string;
  mapBg: string;
  mapRoad: string;
  mapMajor: string;
  mapCasing: string;
  mapPark: string;
  mapWater: string;
  mapLabel: string;
  route: string;
  routeCasing: string;
  carBody: string;
  carGlass: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  accentText: string;
  navGlass: string;
  navHi: string;
  navLo: string;
  navPill: string;
  navShadow: string;
};

const light: Palette = {
  desk: '#E7E7E4',
  bg: '#FFFFFF',
  surface2: '#F1F1F1',
  surface3: '#E2E2E2',
  line: 'rgba(0,0,0,0.08)',
  lineStrong: 'rgba(0,0,0,0.16)',
  text1: '#000000',
  text2: '#4A4A4A',
  text3: '#6B6B6B',
  inv: '#000000',
  invInk: '#FFFFFF',
  scrim: 'rgba(0,0,0,0.42)',
  glass: 'rgba(255,255,255,0.72)',
  glassLine: 'rgba(0,0,0,0.08)',
  shadow: '0px 6px 24px rgba(0,0,0,0.16)',
  ok: '#0B8043',
  err: '#D3302F',
  errSoft: 'rgba(211,48,47,0.1)',
  warn: '#A85F00',
  info: '#2459D6',
  mapBg: '#ECEEF0',
  mapRoad: '#FFFFFF',
  mapMajor: '#FFFFFF',
  mapCasing: '#D5D9DE',
  mapPark: '#D3EACF',
  mapWater: '#BFD9F2',
  mapLabel: '#8B9199',
  route: '#000000',
  routeCasing: '#FFFFFF',
  carBody: '#1C1C1C',
  carGlass: '#7C8590',
  accent: '#C6F432',
  accentInk: '#000000',
  accentSoft: 'rgba(160,210,20,0.2)',
  accentText: '#3F5C00',
  navGlass: 'rgba(255,255,255,0.58)',
  navHi: 'rgba(255,255,255,0.95)',
  navLo: 'rgba(0,0,0,0.06)',
  navPill: 'rgba(0,0,0,0.075)',
  navShadow: '0px 14px 40px rgba(0,0,0,0.16)',
};

const dark: Palette = {
  desk: '#060606',
  bg: '#000000',
  surface2: '#1A1A1A',
  surface3: '#2C2C2C',
  line: 'rgba(255,255,255,0.1)',
  lineStrong: 'rgba(255,255,255,0.2)',
  text1: '#FFFFFF',
  text2: '#BDBDBD',
  text3: '#8E8E8E',
  inv: '#FFFFFF',
  invInk: '#000000',
  scrim: 'rgba(0,0,0,0.62)',
  glass: 'rgba(22,22,22,0.72)',
  glassLine: 'rgba(255,255,255,0.1)',
  shadow: '0px 6px 24px rgba(0,0,0,0.7)',
  ok: '#3DD68C',
  err: '#FF6259',
  errSoft: 'rgba(255,98,89,0.14)',
  warn: '#FFB547',
  info: '#7AA7FF',
  mapBg: '#16181B',
  mapRoad: '#25282C',
  mapMajor: '#33373D',
  mapCasing: '#0E1012',
  mapPark: '#17261B',
  mapWater: '#0D1A27',
  mapLabel: '#6A717B',
  route: '#FFFFFF',
  routeCasing: '#000000',
  carBody: '#F4F4F4',
  carGlass: '#59626C',
  accent: '#C6F432',
  accentInk: '#000000',
  accentSoft: 'rgba(198,244,50,0.14)',
  accentText: '#C6F432',
  navGlass: 'rgba(34,34,34,0.5)',
  navHi: 'rgba(255,255,255,0.16)',
  navLo: 'rgba(0,0,0,0.45)',
  navPill: 'rgba(255,255,255,0.13)',
  navShadow: '0px 14px 40px rgba(0,0,0,0.6)',
};

type AccentOverride = Partial<Pick<Palette, 'accent' | 'accentInk' | 'accentSoft' | 'accentText'>>;

const accents: Record<AccentName, { light: AccentOverride; dark: AccentOverride }> = {
  lime: { light: {}, dark: {} },
  mint: {
    light: { accent: '#3DDC97', accentSoft: 'rgba(61,220,151,0.18)', accentText: '#0B7A4B' },
    dark: { accent: '#3DDC97', accentSoft: 'rgba(61,220,151,0.18)', accentText: '#3DDC97' },
  },
  blue: {
    light: { accent: '#4C7DFF', accentInk: '#FFFFFF', accentSoft: 'rgba(76,125,255,0.15)', accentText: '#2F5FE0' },
    dark: { accent: '#4C7DFF', accentInk: '#FFFFFF', accentSoft: 'rgba(76,125,255,0.15)', accentText: '#86A6FF' },
  },
  coral: {
    light: { accent: '#FF7A50', accentSoft: 'rgba(255,122,80,0.17)', accentText: '#B8431A' },
    dark: { accent: '#FF7A50', accentSoft: 'rgba(255,122,80,0.17)', accentText: '#FF9B78' },
  },
};

export function getPalette(theme: ThemeName, accent: AccentName = 'lime'): Palette {
  const base = theme === 'dark' ? dark : light;
  return { ...base, ...accents[accent][theme] };
}

/** Map the JS palette onto the CSS variable names used in tailwind.config.js. */
export function paletteToCssVars(p: Palette): Record<`--${string}`, string> {
  return {
    '--desk': p.desk,
    '--bg': p.bg,
    '--surface-2': p.surface2,
    '--surface-3': p.surface3,
    '--line': p.line,
    '--line-strong': p.lineStrong,
    '--text-1': p.text1,
    '--text-2': p.text2,
    '--text-3': p.text3,
    '--inv': p.inv,
    '--inv-ink': p.invInk,
    '--scrim': p.scrim,
    '--glass': p.glass,
    '--glass-line': p.glassLine,
    '--ok': p.ok,
    '--err': p.err,
    '--err-soft': p.errSoft,
    '--warn': p.warn,
    '--info': p.info,
    '--accent': p.accent,
    '--accent-ink': p.accentInk,
    '--accent-soft': p.accentSoft,
    '--accent-text': p.accentText,
    '--map-bg': p.mapBg,
  };
}

/** Easing curves from the design (`--ez` and friends) as cubic-bezier control points. */
export const EASE = {
  /** --ez: the house curve used for nearly every enter / slide. */
  ez: [0.2, 0.9, 0.1, 1] as const,
  /** Sheets sliding up. */
  sheet: [0.2, 0.95, 0.15, 1] as const,
  /** Map camera moves. */
  camera: [0.6, 0, 0.2, 1] as const,
  /** Springy overshoot used by toggles, radios, badges. */
  spring: [0.34, 1.56, 0.64, 1] as const,
  /** Bigger overshoot (stars, pops). */
  pop: [0.34, 1.8, 0.64, 1] as const,
  /** Tab pill. */
  pill: [0.34, 1.3, 0.64, 1] as const,
  /** Tab icon bounce. */
  bounce: [0.34, 1.7, 0.64, 1] as const,
} as const;
