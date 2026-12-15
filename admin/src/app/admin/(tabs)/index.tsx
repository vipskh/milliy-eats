import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ, kBlink } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { T } from '@/components/ui/text';
import { AdminSection, AdminTabScreen, useAdminTabOn } from '@/features/admin/ui';
import { adminLive } from '@/services/adminApi';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy Admin · Overview — KPIs, trips-per-hour chart and the "Needs attention" queue. */
export default function AdminOverviewScreen() {
  const { c } = useTheme();
  const on = useAdminTabOn('index');
  const live = useAdmin((s) => s.trips.filter((x) => x.status === 'On trip' || x.status === 'Arriving').length);

  const kpis = useAdmin((s) => s.kpis);
  const alerts = useAdmin((s) => s.alerts);
  const hours = useAdmin((s) => s.hours);
  const kpiRows = [kpis.slice(0, 2), kpis.slice(2, 4)];
  const tone = { warn: c.warn, err: c.err, info: c.info } as const;

  return (
    <AdminTabScreen tab="index" title="Overview">
      <T w="b5" s={13.5} className="text-text-3" style={{ marginTop: -6 }}>
        {adminLive ? 'Milliy · the last 24 hours' : 'San Francisco · Today, 7:42 PM'}
      </T>

      <View style={{ gap: 10 }}>
        {kpiRows.map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 10 }}>
            {row.map(([l, v, d, icon], j) => {
              const dl = 80 + (r * 2 + j) * 60;
              return (
                <Animated.View
                  key={l}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: 14,
                    borderRadius: 18,
                    backgroundColor: c.surface2,
                    gap: 8,
                    opacity: on ? 1 : 0,
                    transform: [{ translateY: on ? 0 : 18 }],
                    transitionProperty: ['opacity', 'transform'],
                    transitionDuration: [420, 640],
                    transitionDelay: [dl, dl],
                    transitionTimingFunction: ['ease', EZ.ez],
                  }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Icon name={icon} size={20} />
                    <T w="b7" s={11.5} color={c.ok}>
                      {d}
                    </T>
                  </View>
                  <T w="d8" s={24} lh={1} ls={-0.02} numberOfLines={1}>
                    {v}
                  </T>
                  <T w="b5" s={12} className="text-text-3" numberOfLines={1}>
                    {l}
                  </T>
                </Animated.View>
              );
            })}
          </View>
        ))}
      </View>

      <View style={{ padding: 16, borderRadius: 20, borderWidth: 1, borderColor: c.line, gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <T w="d7" s={16}>
            Trips per hour
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Animated.View
              style={{
                width: 7,
                height: 7,
                borderRadius: 3.5,
                backgroundColor: c.ok,
                animationName: kBlink,
                animationDuration: 1200,
                animationIterationCount: 'infinite',
                animationTimingFunction: 'ease',
              }}
            />
            <T w="b6" s={12.5} color={c.ok}>
              {live + ' live trips'}
            </T>
          </View>
        </View>
        <View
          accessible
          accessibilityLabel={'Trips per hour: ' + hours.map(([l, v]) => `${l} ${v}%`).join(', ')}
          style={{ height: 130, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          {hours.map(([l, v], i) => (
            <View key={l} style={{ flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}>
              <Animated.View
                style={{
                  width: '100%',
                  height: `${v}%`,
                  // CSS flex items shrink by default: tall bars give way to the label, exactly as in the design.
                  flexShrink: 1,
                  borderTopLeftRadius: 8,
                  borderTopRightRadius: 8,
                  borderBottomLeftRadius: 4,
                  borderBottomRightRadius: 4,
                  backgroundColor: i === 4 ? c.accent : c.text1,
                  transformOrigin: 'bottom',
                  transform: [{ scaleY: on ? 1 : 0 }],
                  transitionProperty: 'transform',
                  transitionDuration: 700,
                  transitionDelay: 200 + i * 50,
                  transitionTimingFunction: EZ.pill,
                }}
              />
              <T w="b6" s={10.5} className="text-text-3">
                {l}
              </T>
            </View>
          ))}
        </View>
      </View>

      <AdminSection>Needs attention</AdminSection>
      {alerts.map(([icon, l, s, t]) => (
        <View
          key={l}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icon} size={21} fill color={tone[t]} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T w="b7" s={14.5}>
              {l}
            </T>
            <T w="b5" s={12.5} className="text-text-3">
              {s}
            </T>
          </View>
        </View>
      ))}
    </AdminTabScreen>
  );
}
