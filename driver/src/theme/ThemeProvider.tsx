import { vars } from 'nativewind';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme, View } from 'react-native';

import { useApp } from '@/store/app';
import { getPalette, paletteToCssVars, type AccentName, type Palette, type ThemeName } from './tokens';

type ThemeCtx = { c: Palette; name: ThemeName; dark: boolean; accent: AccentName };

const Ctx = createContext<ThemeCtx | null>(null);

/**
 * Resolves light/dark + accent, exposes the palette to JS via `useTheme()` and to
 * NativeWind classes via CSS variables on a root view.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const pref = useApp((s) => s.theme);
  const accent = useApp((s) => s.accent);
  const name: ThemeName = pref ?? (system === 'dark' ? 'dark' : 'light');

  const value = useMemo<ThemeCtx>(() => {
    const c = getPalette(name, accent);
    return { c, name, dark: name === 'dark', accent };
  }, [name, accent]);

  const cssVars = useMemo(() => vars(paletteToCssVars(value.c)), [value.c]);

  return (
    <Ctx.Provider value={value}>
      <View style={[{ flex: 1, backgroundColor: value.c.bg }, cssVars]}>{children}</View>
    </Ctx.Provider>
  );
}

/** Current palette and theme flags. `c` holds raw colour strings for SVGs, shadows, icons. */
export function useTheme() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTheme must be used inside <ThemeProvider>');
  return v;
}
