import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Responsive layout flags.
 *
 * `wide` is the iPhone Duo inner display (book-style foldable, wider than tall) — and also
 * covers Android foldables/tablets and landscape. In wide mode the design:
 *  - floats the ride sheet on the left (384pt) beside the map,
 *  - centres stack screens as a 620pt card and scroll content at ≤660pt,
 *  - floats bottom sheets as 520pt cards, the toast at 440pt and the tab bar at 540pt,
 *  - shows Eats restaurants in a 3-column grid.
 * `short` is a short viewport (the Duo's folded 5.4” outer display, landscape phones).
 */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width >= 700 && width >= height * 1.05;
  const short = height < 700;
  return {
    width,
    height,
    insets,
    wide,
    short,
    /** Width for centred content columns. */
    contentWidth: wide ? Math.min(660, width - 48) : width,
    /** Width of floating sheets. */
    sheetWidth: wide ? Math.min(520, width - 32) : width,
    /** Width of pushed stack screens. */
    stackWidth: wide ? Math.min(620, width - 48) : width,
  };
}
