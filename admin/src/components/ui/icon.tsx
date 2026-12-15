import { Text, type StyleProp, type TextStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { GLYPHS, type IconName } from './icon-glyphs';

export type { IconName } from './icon-glyphs';

export const ICON_FONTS = {
  MilliySymbols: require('../../../assets/fonts/MilliySymbols.ttf'),
  MilliySymbolsFill: require('../../../assets/fonts/MilliySymbolsFill.ttf'),
  MilliySymbolsLight: require('../../../assets/fonts/MilliySymbolsLight.ttf'),
  MilliySymbolsBold: require('../../../assets/fonts/MilliySymbolsBold.ttf'),
};

type Props = {
  name: IconName;
  size?: number;
  /** Raw colour. Takes precedence over className colour. */
  color?: string;
  /** `font-variation-settings: 'FILL' 1` in the design. */
  fill?: boolean;
  /** Stroke weight: 300 (light, big decorative icons), 400 (default) or 700 (bold check marks). */
  weight?: 300 | 400 | 700;
  /** NativeWind classes — use for colour tokens, e.g. `text-accent-text`. */
  className?: string;
  style?: StyleProp<TextStyle>;
};

/** Material Symbols Rounded glyph, rendered from the bundled static font instances. */
export function Icon({ name, size = 24, color, fill, weight = 400, className, style }: Props) {
  const { c } = useTheme();
  const fontFamily = fill
    ? 'MilliySymbolsFill'
    : weight === 300
      ? 'MilliySymbolsLight'
      : weight === 700
        ? 'MilliySymbolsBold'
        : 'MilliySymbols';
  const hasClassColor = !!className && /\btext-/.test(className);
  return (
    <Text
      accessible={false}
      allowFontScaling={false}
      className={className}
      style={[
        {
          fontFamily,
          fontSize: size,
          lineHeight: size,
          width: size,
          height: size,
          textAlign: 'center',
          includeFontPadding: false,
          textAlignVertical: 'center',
        },
        !hasClassColor && !color ? { color: c.text1 } : null,
        color ? { color } : null,
        style,
      ]}>
      {String.fromCodePoint(GLYPHS[name])}
    </Text>
  );
}
