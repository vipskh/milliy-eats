import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { RESTS } from '@/data/eats';
import { AButton, AdminTabScreen, useExitAdmin } from '@/features/admin/ui';
import { adminLive } from '@/services/adminApi';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy Admin · Manage — riders, restaurants, promotions, surge pricing and support. */
export default function AdminManageScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const exit = useExitAdmin();
  const livePromos = useAdmin((s) => s.promos.filter((p) => p.on).length);
  const surgeAuto = useAdmin((s) => s.surgeAuto);
  const tickets = useAdmin((s) => s.tickets.length);

  const rests = useAdmin((s) => s.rests);
  const riders = useAdmin((s) => s.riders);
  const openRests = adminLive ? rests.filter((x) => x.open).length : RESTS.length;
  const restCount = adminLive ? rests.length : RESTS.length;
  const rows: [IconName, string, string, Href][] = [
    ['group', 'Riders', adminLive ? `${riders.length} in the latest trips` : '48.2k active this month', '/admin/riders'],
    ['storefront', 'Restaurants', `${openRests} of ${restCount} open now`, '/admin/restaurants'],
    ['sell', 'Promotions', `${livePromos} live campaigns`, '/admin/promotions'],
    ['trending_up', 'Surge pricing', surgeAuto ? 'Automatic · 5 zones' : 'Manual · 5 zones', '/admin/pricing'],
    // Milliy Admin is its own app: the operators answer chats on the Support website (/support), not here
    // checks before anybody works or sells: drivers' documents and classes, halls and studios
    ['badge', 'Haydovchi arizalari', 'Hujjatlar, ish turi va klass', '/admin/applications' as unknown as Href],
    ['storefront', 'Zal va studiyalar', 'Yangi joylarni tasdiqlash, yashirish', '/admin/vendors' as unknown as Href],
    ['group', 'Xodimlar', 'Operatorlar, adminlar va audit', '/admin/staff' as unknown as Href],
    ['chat_bubble', 'AI assistant', 'Gemini key, model, on / off', '/admin/ai' as unknown as Href],
  ];

  return (
    <AdminTabScreen tab="manage" title="Manage">
      <View>
        {rows.map(([icon, l, s, href]) => (
          <Press
            key={l}
            onPress={() => router.push(href)}
            scale={0.98}
            haptic="select"
            accessibilityRole="button"
            accessibilityLabel={`${l}, ${s}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              minHeight: 68,
              paddingHorizontal: 2,
              borderBottomWidth: 1,
              borderBottomColor: c.line,
            }}>
            <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={22} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="b6" s={15.5}>
                {l}
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                {s}
              </T>
            </View>
            <Icon name="chevron_right" size={20} color={c.text3} />
          </Press>
        ))}
      </View>
      <AButton label="Sign out" icon="logout" onPress={exit} style={{ marginTop: 8 }} />
    </AdminTabScreen>
  );
}
