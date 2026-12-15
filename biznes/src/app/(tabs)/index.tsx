import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, RefreshControl, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { useTopPad } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { useTabEntrance } from '@/hooks/useTabEntrance';
import { fmtRange } from '@/lib/days';
import { useT } from '@/lib/i18n';
import type { Booking } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useOwner } from '@/store/owner';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { OverviewScreen } from '@/features/eats/OverviewScreen';

/** The first tab: a restaurant's overview (its numbers), or the bookings of the owner's halls. */
export default function FirstTab() {
  const biz = useApp((s) => s.biz);
  return biz === 'restaurant' ? <OverviewScreen /> : <BookingsScreen />;
}

/** Bookings tab (laid out like Milliy's Activity): the bookings of the owner's halls, the ones waiting for an answer first. */
function BookingsScreen() {
  const { c } = useTheme();
  const t = useT();
  const { wide } = useLayout();
  const top = useTopPad();
  const biz = useApp((s) => s.biz) ?? 'hall';
  const bookings = useOwner((s) => s.bookings).filter((b) => (b.section ?? 'hall') === biz);
  const [seg, setSeg] = useState<'new' | 'all'>('new');
  const [refreshing, setRefreshing] = useState(false);
  const shown = useTabEntrance('index');

  // fresh each time the tab is opened, and every 30 s while it is open
  useFocusEffect(
    useCallback(() => {
      void useOwner.getState().loadBookings();
      const iv = setInterval(() => void useOwner.getState().loadBookings(), 30000);
      return () => clearInterval(iv);
    }, []),
  );

  const refresh = async () => {
    setRefreshing(true);
    await useOwner.getState().loadBookings();
    setRefreshing(false);
  };

  const list = seg === 'new' ? bookings.filter((b) => b.status === 'pending') : bookings;
  const waiting = bookings.filter((b) => b.status === 'pending').length;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Animated.View
        style={{
          flex: 1,
          opacity: shown ? 1 : 0,
          transform: [{ translateY: shown ? 0 : 18 }],
          transitionProperty: ['opacity', 'transform'],
          transitionDuration: [380, 560],
          transitionDelay: 120,
          transitionTimingFunction: ['ease', EZ.ez],
        }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
          contentContainerStyle={[
            { paddingTop: top + 10, paddingHorizontal: 20, paddingBottom: 120, gap: 14 },
            wide ? { maxWidth: 660, alignSelf: 'center', width: '100%' } : null,
          ]}>
          <T w="d8" s={34} lh={1} ls={-0.03} accessibilityRole="header">
            {t('tabBookings')}
          </T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
            <Chip label={t('newOnes') + (waiting ? ' · ' + waiting : '')} on={seg === 'new'} onPress={() => setSeg('new')} height={38} px={18} fontSize={14} />
            <Chip label={t('allOnes')} on={seg === 'all'} onPress={() => setSeg('all')} height={38} px={18} fontSize={14} />
          </View>

          <View style={{ gap: 10 }}>
            {list.map((b) => (
              <BookingCard key={b.id} b={b} />
            ))}
            {list.length === 0 ? (
              <View style={{ paddingVertical: 36, paddingHorizontal: 20, borderRadius: 20, backgroundColor: c.surface2, alignItems: 'center', gap: 10 }}>
                <Icon name="event" size={44} weight={300} />
                <T w="d7" s={17} center>
                  {t('noBookings')}
                </T>
                <T w="b5" s={13.5} center className="text-text-3">
                  {t('noBookingsSub')}
                </T>
              </View>
            ) : null}
          </View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

/** A booking card (Milliy's upcoming-ride card): days, hall and guests, the client, and the answer buttons while it waits. */
function BookingCard({ b }: { b: Booking }) {
  const { c } = useTheme();
  const t = useT();
  const lang = useApp((s) => s.lang);
  const [busy, setBusy] = useState(false);
  const pending = b.status === 'pending';
  const left = Math.max(1, Math.ceil((b.created_at + 24 * 3600 - Date.now() / 1000) / 3600));
  const status = { pending: t('answerIn', { h: left }), confirmed: t('stConfirmed'), rejected: t('stRejected'), cancelled: t('stCancelled'), expired: t('stExpired') }[b.status];

  const answer = async (s: 'confirmed' | 'rejected') => {
    if (busy) return;
    setBusy(true);
    try {
      await useOwner.getState().answer(b.id, s);
      toast(s === 'confirmed' ? t('confirmedT') : t('rejectedT'), fmtRange(b.from, b.to, lang), s === 'confirmed' ? 'event_available' : 'event_busy');
    } catch (e) {
      toast(e instanceof Error && e.message !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ padding: 16, borderRadius: 20, borderWidth: 1, borderColor: c.line, gap: 12, opacity: pending || b.status === 'confirmed' ? 1 : 0.6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: pending ? c.accent : c.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={b.status === 'confirmed' ? 'event_available' : pending ? 'event' : 'event_busy'} size={22} color={pending ? c.accentInk : c.text1} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T w="b7" s={15.5}>
            {fmtRange(b.from, b.to, lang)}
          </T>
          <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
            {b.hall + ' · ' + (b.section === 'studio' ? b.item : t('guests', { n: b.guests }))}
          </T>
        </View>
        <T w="b6" s={12.5} className="text-text-3">
          {b.number}
        </T>
      </View>
      <View style={{ gap: 3 }}>
        <T w="b6" s={14.5}>
          {(b.client_name || '+' + b.client_phone) + (b.client_name ? ' · +' + b.client_phone : '')}
        </T>
        {b.note ? (
          <T w="b5" s={13.5} lh={1.4} className="text-text-2">
            {b.note}
          </T>
        ) : null}
        <T w="b6" s={13} color={pending ? c.accentText : b.status === 'confirmed' ? c.text2 : c.text3}>
          {status}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <CardButton label={t('call')} onPress={() => void Linking.openURL('tel:+' + b.client_phone)} />
        {pending ? <CardButton label={t('reject')} onPress={() => void answer('rejected')} /> : null}
        {pending ? <CardButton label={t('confirm')} primary onPress={() => void answer('confirmed')} /> : null}
      </View>
    </View>
  );
}

function CardButton({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Press
        onPress={onPress}
        scale={0.97}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ height: 40, borderRadius: 12, backgroundColor: primary ? c.inv : c.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <T w="b6" s={14} color={primary ? c.invInk : c.text1} numberOfLines={1}>
          {label}
        </T>
      </Press>
    </View>
  );
}
