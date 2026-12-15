import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Initials } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AdminTabScreen, useStatusColor } from '@/features/admin/ui';
import { ini, money } from '@/lib/format';
import { adminLive } from '@/services/adminApi';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy Admin · Drivers — fleet list with live status dots. */
export default function AdminDriversScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const col = useStatusColor();
  const drivers = useAdmin((s) => s.drivers);
  const online = drivers.filter((x) => x.status !== 'Offline' && x.status !== 'Pending').length;

  return (
    <AdminTabScreen tab="drivers" title="Drivers">
      <T w="b5" s={13.5} className="text-text-3" style={{ marginTop: -6 }}>
        {`${online} of ${drivers.length} on shift in this view`}
      </T>
      <View>
        {drivers.map((d, i) => {
          const dc = col(d.status);
          return (
            <Press
              key={d.uid ?? d.name}
              // live: by the driver's user id (the list may change under it); the demo: by its place
              onPress={() => router.push({ pathname: '/admin/driver/[id]', params: { id: String(adminLive && d.uid ? d.uid : i) } })}
              scale={0.98}
              haptic="select"
              accessibilityRole="button"
              accessibilityLabel={`${d.name}, ${d.status}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 70,
                borderBottomWidth: 1,
                borderBottomColor: c.line,
              }}>
              <View style={{ width: 46, height: 46 }}>
                <Initials text={ini(d.name)} size={46} fontSize={14} />
                <View
                  style={{
                    position: 'absolute',
                    right: 0,
                    bottom: 0,
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: dc,
                    borderWidth: 2,
                    borderColor: c.bg,
                  }}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b6" s={15}>
                  {d.name}
                </T>
                <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                  {d.car}
                </T>
                {adminLive && d.phone ? (
                  <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                    {'+' + d.phone + ' · ' + money(d.balance ?? 0)}
                  </T>
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 3 }}>
                <T w="b7" s={13}>
                  {'★ ' + (d.rating ? d.rating.toFixed(2) : 'New')}
                </T>
                <T w="b6" s={11.5} color={d.blocked || d.subExpired ? c.err : dc}>
                  {d.blocked ? 'Blocked' : d.subExpired ? 'Obuna tugagan' : d.status}
                </T>
              </View>
            </Press>
          );
        })}
      </View>
    </AdminTabScreen>
  );
}
