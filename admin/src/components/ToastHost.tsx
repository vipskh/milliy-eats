import { useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useLayout } from '@/hooks/useLayout';
import { useUI, type Toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { EZ } from './motion';
import { Icon } from './ui/icon';
import { T } from './ui/text';

/** Top toast from the design: --inv pill card that drops in from above for 2.6s. */
export function ToastHost() {
  const toast = useUI((s) => s.toast);
  // Keep the last toast's content while it slides out (derived during render, not in an effect).
  const [last, setLast] = useState<Toast | null>(toast);
  if (toast && toast !== last) setLast(toast);
  const { c } = useTheme();
  const { insets, wide, width } = useLayout();

  const shown = !!toast;
  const w = wide ? Math.min(440, width - 28) : width - 28;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: Math.max(insets.top, 20) + 2,
        left: (width - w) / 2,
        width: w,
        zIndex: 88,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 18,
        backgroundColor: c.inv,
        boxShadow: c.shadow,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        opacity: shown ? 1 : 0,
        transform: [{ translateY: shown ? 0 : -110 }],
        transitionProperty: ['transform', 'opacity'],
        transitionDuration: [420, 300],
        transitionTimingFunction: [EZ.ez, 'ease'],
      }}>
      <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={last?.icon ?? 'check'} size={20} fill color={c.accentInk} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="b7" s={14} color={c.invInk} numberOfLines={1}>
          {last?.title ?? ''}
        </T>
        {last?.sub ? (
          <T w="b5" s={12.5} color={c.invInk} numberOfLines={1} style={{ opacity: 0.75 }}>
            {last.sub}
          </T>
        ) : null}
      </View>
    </Animated.View>
  );
}
