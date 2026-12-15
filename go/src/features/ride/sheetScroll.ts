import { createContext, useContext, useRef } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

/** How far the ride sheet's content is scrolled (px), shared with the sheet's drag, which only closes it from the very top. */
export const SheetScrollContext = createContext<SharedValue<number> | null>(null);

/**
 * Props for the vertical ScrollView inside a ride phase: it reports its scroll position to the sheet. A list that fits (or shrank to
 * fit) is at its top: Android moves such a list back without telling, and the sheet then stayed stuck, thinking it was scrolled.
 */
export function useSheetScroll() {
  const offset = useContext(SheetScrollContext);
  const size = useRef({ content: 0, view: 0 });
  const fits = () => size.current.content <= size.current.view + 1;
  return {
    scrollEventThrottle: 16,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const n = e.nativeEvent;
      size.current = { content: n.contentSize.height, view: n.layoutMeasurement.height };
      if (offset) offset.value = fits() ? 0 : Math.max(0, n.contentOffset.y);
    },
    onContentSizeChange: (_w: number, h: number) => {
      size.current.content = h;
      if (offset && fits()) offset.value = 0;
    },
    onLayout: (e: LayoutChangeEvent) => {
      size.current.view = e.nativeEvent.layout.height;
      if (offset && fits()) offset.value = 0;
    },
  };
}
