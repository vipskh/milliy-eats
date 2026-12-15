import { View } from 'react-native';

import { Initials } from '@/components/ui/misc';
import { T } from '@/components/ui/text';
import { AdminStackScreen, AdminTitle } from '@/features/admin/ui';
import { ini } from '@/lib/format';
import { adminLive } from '@/services/adminApi';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy Admin · Riders — most active riders with rating, trip count and tier. */
export default function AdminRidersScreen() {
  const { c } = useTheme();
  const riders = useAdmin((s) => s.riders);
  return (
    <AdminStackScreen>
      <AdminTitle title="Riders" lede={adminLive ? riders.length + ' riders in the latest trips' : '48.2k active this month'} />
      {riders.map(([n, r, t, tier]) => (
        <View
          key={n}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <Initials text={ini(n)} size={44} fontSize={14} />
          <View style={{ flex: 1, gap: 2 }}>
            <T w="b6" s={15}>
              {n}
            </T>
            <T w="b5" s={12.5} className="text-text-3">
              {(r ? '★ ' + r + ' · ' : '') + t}
            </T>
          </View>
          <View style={{ height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: c.surface2, justifyContent: 'center' }}>
            <T w="b6" s={11.5}>
              {tier}
            </T>
          </View>
        </View>
      ))}
    </AdminStackScreen>
  );
}
