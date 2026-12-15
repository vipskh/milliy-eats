import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { RouteDots } from '@/components/ui/list';
import { T } from '@/components/ui/text';
import { AButton, AdminEyebrow, AdminSection, AdminStackScreen, StatusPill, useStatusColor } from '@/features/admin/ui';
import { money } from '@/lib/format';
import { adminLive } from '@/services/adminApi';
import { useAdmin } from '@/store/admin';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const MAP_H = 150;

/** Milliy Admin · Trip detail — route, parties and ops actions (contact, refund, end trip). */
export default function AdminTripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const col = useStatusColor();
  const trips = useAdmin((s) => s.trips);
  const t = trips.find((x) => x.id === id) ?? trips[0];
  const tc = col(t.status);
  const isLive = t.status === 'On trip' || t.status === 'Arriving' || t.status === 'Requested';

  const contact = () =>
    adminLive ? void Linking.openURL('tel:+' + t.rider.replace(/\D/g, '')) : toast('Calling ' + t.rider.split(' ')[0], 'Ops line · recorded for quality', 'call');
  const refund = () => {
    useAdmin.getState().refundTrip(t.id);
    if (!adminLive) toast('Refund issued', t.id + ' · ' + money(t.fare) + ' back to rider', 'currency_exchange');
  };
  const end = () => {
    useAdmin.getState().endTrip(t.id);
    if (!adminLive) toast('Trip ended by ops', t.id, 'stop_circle');
  };

  const facts: [string, string][] = [
    ['Rider', t.rider],
    ['Driver', t.driver],
    ['Product', t.veh],
    ['Fare', money(t.fare)],
  ];

  return (
    <AdminStackScreen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 }}>
        <View style={{ gap: 6, flexShrink: 1 }}>
          <AdminEyebrow />
          <T w="d8" s={30} lh={1.02} ls={-0.03}>
            {t.id}
          </T>
        </View>
        <StatusPill label={t.status} color={tc} height={26} />
      </View>

      {adminLive ? null : <TripMap />}

      <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 4, paddingHorizontal: 2, display: adminLive && !t.from && !t.to ? 'none' : 'flex' }}>
        <RouteDots minLine={20} />
        <View style={{ flex: 1, gap: 14 }}>
          <T w="b6" s={15}>
            {t.from}
          </T>
          <T w="b6" s={15}>
            {t.to}
          </T>
        </View>
      </View>

      <View style={{ gap: 8 }}>
        {[facts.slice(0, 2), facts.slice(2, 4)].map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 8 }}>
            {row.map(([l, v]) => (
              <View
                key={l}
                style={{ flex: 1, minWidth: 0, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.surface2, gap: 2 }}>
                <T w="b5" s={12} className="text-text-3">
                  {l}
                </T>
                <T w="b7" s={14.5}>
                  {v}
                </T>
              </View>
            ))}
          </View>
        ))}
      </View>

      <AdminSection>Actions</AdminSection>
      <AButton label="Contact rider" icon="call" fill tone="surface" onPress={contact} haptic="light" />
      {/* live mode: a finished trip's fare goes back to the rider's wallet; a booking that has not started is cancelled (a started one is the driver's to end) */}
      {!adminLive || t.status === 'Completed' ? <AButton label="Issue full refund" icon="currency_exchange" tone="surface" onPress={refund} /> : null}
      {isLive && (!adminLive || t.status !== 'On trip') ? (
        <AButton label={adminLive ? 'Cancel booking' : 'End trip'} icon="stop_circle" tone="danger" onPress={end} />
      ) : null}
    </AdminStackScreen>
  );
}

/**
 * Route thumbnail: `viewBox 0 0 100 100` stretched to the card (`preserveAspectRatio:none`) with
 * non-scaling 7px roads and a 4px route — drawn in real points so the strokes stay crisp.
 */
function TripMap() {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const x = (v: number) => Math.round((v / 100) * w * 10) / 10;
  const y = (v: number) => Math.round((v / 100) * MAP_H * 10) / 10;
  const roads = [25, 55, 82].map((v) => `M0 ${y(v)}H${w}`).concat([22, 48, 76].map((v) => `M${x(v)} 0V${MAP_H}`)).join('');
  const route = [
    [14, 82],
    [22, 82],
    [22, 55],
    [76, 55],
    [76, 25],
    [88, 25],
  ]
    .map(([px, py], i) => `${i ? 'L' : 'M'}${x(px)} ${y(py)}`)
    .join(' ');
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: MAP_H, borderRadius: 18, overflow: 'hidden', backgroundColor: c.mapBg }}>
      {w > 0 ? (
        <Svg width={w} height={MAP_H}>
          <Path d={roads} stroke={c.mapRoad} strokeWidth={7} fill="none" />
          <Path d={route} stroke={c.route} strokeWidth={4} fill="none" strokeLinejoin="round" />
        </Svg>
      ) : null}
    </View>
  );
}
