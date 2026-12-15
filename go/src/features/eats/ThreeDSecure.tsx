import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { useEntrance } from '@/hooks/useTabEntrance';
import { money } from '@/lib/format';
import { useEats } from '@/store/eats';
import { selectedPay, useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';

const BANK = '#0B3D91';

/**
 * 3-D Secure 2 challenge (design: 3D SECURE). A bank-branded, always-light sheet over the scrim,
 * shown while `useEats.payStage === '3ds'`. Mounted once in the root layout.
 */
export function ThreeDSecure() {
  const { c } = useTheme();
  const { wide, width, height, sheetWidth, insets } = useLayout();
  const on = useEats((s) => s.payStage === '3ds');
  const payTotal = useEats((s) => s.payTotal);
  const card = useWallet((s) => selectedPay(s)?.t ?? 'Visa •••• 3155');

  const [mounted, setMounted] = useState(on);
  if (on && !mounted) setMounted(true);
  const shown = useEntrance(on);
  const [panelH, setPanelH] = useState(height);
  useEffect(() => {
    if (on) return;
    const t = setTimeout(() => setMounted(false), 540);
    return () => clearTimeout(t);
  }, [on]);

  if (!mounted) return null;

  const { confirm3ds, fail3ds } = useEats.getState();

  return (
    <View pointerEvents={on ? 'box-none' : 'none'} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 78 }}>
      <Animated.View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: c.scrim,
          opacity: shown ? 1 : 0,
          transitionProperty: 'opacity',
          transitionDuration: 300,
        }}>
        <Pressable accessible={false} style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onLayout={(e) => setPanelH(e.nativeEvent.layout.height)}
        style={[
          {
            position: 'absolute',
            backgroundColor: '#FFFFFF',
            paddingTop: 22,
            paddingHorizontal: 22,
            gap: 16,
            transform: [{ translateY: shown ? 0 : panelH + 40 }],
            transitionProperty: 'transform',
            transitionDuration: 520,
            transitionTimingFunction: EZ.sheet,
          },
          wide
            ? { bottom: 14, left: (width - sheetWidth) / 2, width: sheetWidth, borderRadius: 30, paddingBottom: 22 }
            : { bottom: 0, left: 0, right: 0, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingBottom: Math.max(34, insets.bottom) },
        ]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: BANK, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="account_balance" size={18} fill color="#FFFFFF" />
            </View>
            <T w="d8" s={15} color="#111111">
              Mission Federal Bank
            </T>
          </View>
          <View style={{ height: 22, paddingHorizontal: 8, borderRadius: 6, backgroundColor: '#F1F1F1', justifyContent: 'center' }}>
            <T w="b7" s={10.5} color="#555555">
              3D SECURE 2
            </T>
          </View>
        </View>

        <T w="d8" s={24} lh={1.1} ls={-0.02} color="#111111">
          Confirm this payment
        </T>

        <View style={{ gap: 8, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, backgroundColor: '#F4F4F4' }}>
          {[
            ['Merchant', 'Milliy Technologies'],
            ['Amount', money(payTotal)],
            ['Card', card],
          ].map(([l, v]) => (
            <View key={l} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <T w="b5" s={14} color="#666666">
                {l}
              </T>
              <T w="b7" s={14} color="#111111" numberOfLines={1} style={{ flexShrink: 1 }}>
                {v}
              </T>
            </View>
          ))}
        </View>

        <T w="b5" s={13.5} lh={1.5} color="#555555">
          We sent a notification to your banking app. Approve it there, or use the buttons below in this test environment.
        </T>

        <Press
          onPress={confirm3ds}
          accessibilityRole="button"
          haptic="success"
          scale={0.98}
          style={{ height: 56, borderRadius: 16, backgroundColor: BANK, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Icon name="verified_user" size={20} fill color="#FFFFFF" />
          <T w="b7" s={16} color="#FFFFFF">
            Complete authentication
          </T>
        </Press>
        <Press
          onPress={fail3ds}
          accessibilityRole="button"
          scale={0.98}
          style={{ height: 48, borderRadius: 16, borderWidth: 1, borderColor: '#DDDDDD', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          <T w="b7" s={15} color="#B3261E">
            Fail authentication
          </T>
        </Press>
      </Animated.View>
    </View>
  );
}
