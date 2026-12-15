import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';

export { useTabEntrance, useTabSelected } from '@/hooks/useTabEntrance';

/**
 * Tab-content transition from the design: `transition: opacity 420ms <d>, transform 640ms var(--ez) <d>`
 * between the hidden (`translateY(dy) scale(scale)`, opacity 0) and shown states.
 */
export function TabIn({
  on,
  delay = 0,
  dy = 22,
  scale = 0.96,
  style,
  children,
}: {
  on: boolean;
  delay?: number;
  dy?: number;
  scale?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: on ? 1 : 0,
          transform: [{ translateY: on ? 0 : dy }, { scale: on ? 1 : scale }],
          transitionProperty: ['opacity', 'transform'],
          transitionDuration: [420, 640],
          transitionDelay: [delay, delay],
          transitionTimingFunction: ['ease', EZ.ez],
        },
      ]}>
      {children}
    </Animated.View>
  );
}
