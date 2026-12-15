import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AdminStackScreen, AdminTitle, AToggle } from '@/features/admin/ui';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy Admin · Surge pricing — automatic mode and per-zone multipliers (1.0–2.5×). */
export default function AdminPricingScreen() {
  const { c } = useTheme();
  const surgeAuto = useAdmin((s) => s.surgeAuto);
  const zones = useAdmin((s) => s.zones);
  const toggleAuto = useAdmin((s) => s.toggleSurgeAuto);
  const nudge = useAdmin((s) => s.nudgeZone);

  return (
    <AdminStackScreen>
      <AdminTitle title="Surge pricing" lede="Multipliers by zone. Automatic mode follows live demand." />
      <Press
        onPress={toggleAuto}
        scale={1}
        haptic="select"
        accessibilityRole="switch"
        accessibilityState={{ checked: surgeAuto }}
        accessibilityLabel="Automatic surge"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          minHeight: 62,
          paddingHorizontal: 2,
          borderBottomWidth: 1,
          borderBottomColor: c.line,
        }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T w="b6" s={15}>
            Automatic surge
          </T>
          <T w="b5" s={12.5} className="text-text-3">
            Recalculated every 2 minutes
          </T>
        </View>
        <AToggle on={surgeAuto} />
      </Press>

      {zones.map(([z, m], i) => {
        const zc = m >= 1.6 ? c.err : m >= 1.3 ? c.warn : c.ok;
        const w = Math.min(100, ((m - 0.8) / 1.7) * 100);
        return (
          <View key={z} style={{ gap: 10, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T w="b7" s={15} style={{ flex: 1 }}>
                {z}
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <IconButton icon="remove" label={`Lower ${z}`} variant="bg" size={34} iconSize={18} onPress={() => nudge(i, -0.1)} />
                <T w="d8" s={17} center color={zc} tnum style={{ minWidth: 48 }}>
                  {m.toFixed(1) + '×'}
                </T>
                <IconButton icon="add" label={`Raise ${z}`} variant="bg" size={34} iconSize={18} onPress={() => nudge(i, 0.1)} />
              </View>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surface3, overflow: 'hidden' }}>
              <Animated.View
                style={{
                  height: '100%',
                  width: `${w}%`,
                  borderRadius: 3,
                  backgroundColor: zc,
                  transitionProperty: ['width', 'backgroundColor'],
                  transitionDuration: [400, 300],
                  transitionTimingFunction: [EZ.ez, 'ease'],
                }}
              />
            </View>
          </View>
        );
      })}
    </AdminStackScreen>
  );
}
