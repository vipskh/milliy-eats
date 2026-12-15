import { View } from 'react-native';

import { T } from '@/components/ui/text';
import { OSTAT } from '@/data/admin';
import { AButton, AdminTabScreen, StatusPill } from '@/features/admin/ui';
import { money } from '@/lib/format';
import { useAdmin } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy Admin · Eats orders — pipeline counts per status and orders with an advance action. */
export default function AdminOrdersScreen() {
  const { c } = useTheme();
  const orders = useAdmin((s) => s.orders);
  const advance = useAdmin((s) => s.advanceOrder);
  const stepCol = [c.info, c.warn, c.ok, c.text3];

  return (
    <AdminTabScreen tab="orders" title="Orders">
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {OSTAT.map((l, si) => (
          <View
            key={l}
            style={{
              flex: 1,
              minWidth: 0,
              paddingVertical: 10,
              paddingHorizontal: 8,
              borderRadius: 14,
              backgroundColor: c.surface2,
              gap: 2,
              alignItems: 'center',
            }}>
            <T w="d8" s={20}>
              {String(orders.filter((o) => o.step === si).length)}
            </T>
            <T w="b6" s={10.5} className="text-text-3" numberOfLines={1}>
              {l}
            </T>
          </View>
        ))}
      </View>

      <View style={{ gap: 8 }}>
        {orders.map((o) => {
          const canAdv = o.step < 3;
          return (
            <View key={o.no} style={{ gap: 10, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flexShrink: 1, gap: 2 }}>
                  <T w="b7" s={14.5}>
                    {o.rest}
                  </T>
                  <T w="b5" s={12} className="text-text-3">
                    {o.no + ' · ' + o.who}
                  </T>
                </View>
                <StatusPill label={OSTAT[o.step]} color={stepCol[o.step]} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <T w="b5" s={13.5} className="text-text-2" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {o.items}
                </T>
                <T w="b7" s={13.5}>
                  {money(o.total)}
                </T>
              </View>
              {canAdv ? (
                <AButton
                  label={'Mark ' + OSTAT[o.step + 1].toLowerCase()}
                  onPress={() => advance(o.no)}
                  height={40}
                  radius={12}
                  size={13.5}
                  scale={0.97}
                  haptic="light"
                />
              ) : null}
            </View>
          );
        })}
      </View>
    </AdminTabScreen>
  );
}
