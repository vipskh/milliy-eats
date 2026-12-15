import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, type TripRow } from '@/services/taxi';
import { useTheme } from '@/theme/ThemeProvider';

const when = (s: number) => {
  const d = new Date(s * 1000);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' · ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

/** The driver's finished and cancelled trips, newest first; a tap opens the trip in full (app/trip/[id].tsx). */
export default function Trips() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const [rows, setRows] = useState<TripRow[] | null>(null);
  useEffect(() => {
    taxi
      .trips(50)
      .then((r) => setRows(r.trips))
      .catch(() => setRows([]));
  }, []);
  return (
    <Screen header={<ScreenHeader title={t('trips')} />}>
      {rows && rows.length === 0 ? (
        <T w="b5" s={15} className="text-text-3" center style={{ marginTop: 40 }}>
          {t('noTrips')}
        </T>
      ) : null}
      {(rows ?? []).map((r) => (
        <Press
          key={r.id}
          onPress={() => router.push({ pathname: '/trip/[id]', params: { id: String(r.id) } } as never)}
          scale={0.98}
          haptic="select"
          accessibilityRole="button"
          accessibilityLabel={(r.to || r.from || r.number) + ', ' + r.number}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={r.status === 'COMPLETED' ? 'local_taxi' : 'close'} size={20} color={r.status === 'COMPLETED' ? undefined : c.err} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T w="b7" s={15} numberOfLines={1}>
              {r.to || r.from || r.number}
            </T>
            <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
              {when(r.finished_at ?? r.created_at) + ' · ' + (r.distance_m / 1000).toFixed(1) + ' km'}
            </T>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <T w="d8" s={16} tnum color={r.status === 'COMPLETED' || r.net ? undefined : c.err}>
              {r.status === 'COMPLETED' ? money(r.net ?? 0) : r.net ? '+ ' + money(r.net) : t('cancelled')}
            </T>
            {r.status === 'COMPLETED' ? (
              <T w="b5" s={11.5} className="text-text-3" tnum>
                {t('cash') + ' ' + money(r.fare ?? 0)}
              </T>
            ) : null}
          </View>
        </Press>
      ))}
    </Screen>
  );
}
