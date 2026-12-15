import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Tag } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { PageTitle, Screen, ScreenHeader } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { fmtRange, useHallBookings } from '@/data/halls';
import { money } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

const STATUS = { pending: 'Waiting for the hall', confirmed: 'Confirmed', rejected: 'Rejected', cancelled: 'Cancelled', expired: 'Expired' } as const;

/** The passenger's hall bookings: the number, the hall, the day, the guests and the state of the booking. */
export default function HallBookingsScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const list = useHallBookings((s) => s.list);
  useEffect(() => {
    void useHallBookings.getState().load();
  }, []);

  return (
    <Screen header={<ScreenHeader title="My hall bookings" />} animate={false} contentStyle={{ gap: 12 }}>
      <PageTitle title="My hall bookings" />
      {list.length === 0 ? (
        <View style={{ alignItems: 'center', gap: 12, paddingTop: 40 }}>
          <Icon name="event" size={40} color={c.text3} />
          <T w="b5" s={14} className="text-text-3" center>
            No bookings yet
          </T>
          <Press onPress={() => router.push('/halls' as never)} scale={0.97} accessibilityRole="button" style={{ height: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: c.inv, justifyContent: 'center' }}>
            <T w="b7" s={14} color={c.invInk}>
              Find a hall
            </T>
          </Press>
        </View>
      ) : null}
      {list.map((b) => {
        return (
          <View key={b.id}>
            <View style={{ padding: 16, borderRadius: 22, backgroundColor: c.surface2, gap: 10, opacity: b.status === 'cancelled' || b.status === 'rejected' || b.status === 'expired' ? 0.55 : 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <T w="d8" s={18} numberOfLines={1} style={{ flex: 1 }}>
                  {b.hall}
                </T>
                <Tag label={STATUS[b.status]} tone={b.status === 'confirmed' ? 'solid' : 'soft'} />
              </View>
              <View style={{ flexDirection: 'row', gap: 16 }}>
                <View style={{ gap: 2 }}>
                  <T w="b5" s={11.5} className="text-text-3">
                    Day
                  </T>
                  <T w="b7" s={15} tnum>
                    {fmtRange(b.from, b.to)}
                  </T>
                </View>
                {/* a studio's booking shows the service asked for; a hall's the guests */}
                <View style={{ gap: 2, flexShrink: 1 }}>
                  <T w="b5" s={11.5} className="text-text-3">
                    {b.section === 'studio' ? 'Service' : 'Guests'}
                  </T>
                  <T w="b7" s={15} tnum numberOfLines={1}>
                    {b.section === 'studio' ? b.item || '—' : String(b.guests)}
                  </T>
                </View>
                {b.price ? (
                  <View style={{ gap: 2 }}>
                    <T w="b5" s={11.5} className="text-text-3">
                      Price
                    </T>
                    <T w="b7" s={15} tnum>
                      {money(b.price)}
                    </T>
                  </View>
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <T w="b6" s={12.5} className="text-text-3" tnum>
                  {'№ ' + b.number}
                </T>
                {b.status === 'pending' || b.status === 'confirmed' ? (
                  <Press onPress={() => useHallBookings.getState().cancel(b.id)} scale={0.95} accessibilityRole="button" accessibilityLabel="Cancel booking" style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: c.bg, justifyContent: 'center' }}>
                    <T w="b6" s={13}>
                      Cancel
                    </T>
                  </Press>
                ) : null}
              </View>
            </View>
          </View>
        );
      })}
    </Screen>
  );
}
