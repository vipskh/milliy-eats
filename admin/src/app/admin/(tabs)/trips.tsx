import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Chip } from '@/components/ui/controls';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import type { ATripStatus } from '@/data/admin';
import { AdminTabScreen, StatusPill, useStatusColor } from '@/features/admin/ui';
import { money } from '@/lib/format';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

const FILTERS: ('All' | ATripStatus)[] = ['All', 'Requested', 'Arriving', 'On trip', 'Completed', 'Canceled'];

/** Milliy Admin · Live trips — status filter chips and the trip feed. */
export default function AdminTripsScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const col = useStatusColor();
  const all = useAdmin((s) => s.trips);
  const filter = useAdmin((s) => s.filter);
  const setFilter = useAdmin((s) => s.setFilter);
  const trips = all.filter((x) => filter === 'All' || x.status === filter);

  return (
    <AdminTabScreen tab="trips" title="Trips">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -20, flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {FILTERS.map((l) => (
          <Chip key={l} label={l} on={filter === l} onPress={() => setFilter(l)} height={36} px={14} fontSize={13} />
        ))}
      </ScrollView>

      <View style={{ gap: 8 }}>
        {trips.map((t) => {
          const tc = col(t.status);
          return (
            // Keyed by filter so the cards rise in again (k-up 420ms) whenever the filter changes.
            <FadeUp key={filter + t.id} duration={420}>
              <Press
                onPress={() => router.push({ pathname: '/admin/trip/[id]', params: { id: t.id } })}
                scale={0.98}
                haptic="select"
                accessibilityRole="button"
                accessibilityLabel={`Trip ${t.id}, ${t.status}`}
                style={{ gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <T w="b7" s={14} tnum>
                    {t.id}
                  </T>
                  <StatusPill label={t.status} color={tc} />
                </View>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T w="b6" s={14.5} numberOfLines={1}>
                      {t.from || t.to ? t.from + ' -> ' + t.to : t.veh}
                    </T>
                    <T w="b5" s={12.5} className="text-text-3">
                      {t.rider + ' · ' + t.driver + ' · ' + t.veh}
                    </T>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 2 }}>
                    <T w="b7" s={14.5}>
                      {money(t.fare)}
                    </T>
                    <T w="b5" s={12} className="text-text-3">
                      {t.eta}
                    </T>
                  </View>
                </View>
              </Press>
            </FadeUp>
          );
        })}
        {trips.length === 0 ? (
          <T w="b5" s={14} center className="text-text-3" style={{ padding: 30 }}>
            No trips with this status right now
          </T>
        ) : null}
      </View>
    </AdminTabScreen>
  );
}
