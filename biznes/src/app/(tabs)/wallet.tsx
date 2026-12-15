import * as WebBrowser from 'expo-web-browser';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { useTopPad } from '@/components/ui/layout';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { useTabEntrance } from '@/hooks/useTabEntrance';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, type Hall } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useOwner } from '@/store/owner';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Subscription tab (as the driver's subscription screen): Milliy Biznes's one month for all the owner's places, with the time it has
 * left and "Pay with Click" (a payment adds 30 days on top), then his places and where each stands. The time left is the server's,
 * counted down on performance.now() (changing the phone's clock changes nothing).
 */
export default function SubscriptionScreen() {
  const biz = useApp((s) => s.biz) ?? 'hall';
  const { c } = useTheme();
  const t = useT();
  const { wide } = useLayout();
  const top = useTopPad();
  const me = useOwner((s) => s.me);
  const shown = useTabEntrance('wallet');
  const [at, setAt] = useState(() => performance.now());
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void useOwner.getState().load();
    }, []),
  );
  // the server's seconds were read now
  useEffect(() => setAt(performance.now()), [me]);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const places = (me?.halls ?? []).filter((h) => (h.section ?? 'hall') === biz);
  const sub = me?.sub;
  const price = sub?.price ?? me?.sub_price ?? 0;
  const left = Math.max(0, Math.floor((sub?.seconds_left ?? 0) - (performance.now() - at) / 1000));
  const active = left > 0;
  const leftText = (s: number) => {
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + ' ' + t('daysShort') + ' ' + h + ' ' + t('hoursShort');
    if (h > 0) return h + ' ' + t('hoursShort') + ' ' + m + ' ' + t('minsShort');
    return Math.max(1, m) + ' ' + t('minsShort');
  };

  const pay = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const p = await taxi.bizPay();
      await WebBrowser.openBrowserAsync(p.url);
      // Click tells the server a moment after its page is closed
      for (let i = 0; i < 6; i++) {
        const st = (await taxi.topupStatus(p.id)).status;
        if (st === 'paid') {
          await useOwner.getState().load();
          toast(t('subPaid'), t('bizSubTitle'), 'check_circle');
          return;
        }
        if (st === 'cancelled') break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      toast(t('notPaidYet'), undefined, 'error');
    } catch (e) {
      toast(e instanceof Error ? e.message : t('networkErr'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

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
          contentContainerStyle={[
            { paddingTop: top + 10, paddingHorizontal: 20, paddingBottom: 120, gap: 14 },
            wide ? { maxWidth: 660, alignSelf: 'center', width: '100%' } : null,
          ]}>
          <T w="d8" s={34} lh={1} ls={-0.03} accessibilityRole="header">
            {t('tabSub')}
          </T>

          {/* the one subscription: all his places are listed while it runs */}
          <View style={{ padding: 20, borderRadius: 24, backgroundColor: active ? c.surface2 : c.errSoft, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="workspace_premium" size={18} />
              <T w="b7" s={14} style={{ flex: 1 }} numberOfLines={1}>
                {t('bizSubTitle')}
              </T>
            </View>
            <T w="b7" s={12} className="text-text-3" upper ls={0.08}>
              {active ? t('subActiveLeft') : t('subEnded')}
            </T>
            <T w="d8" s={34} lh={1.05} ls={-0.03} tnum color={active ? undefined : c.err}>
              {active ? leftText(left) : '0'}
            </T>
            <T w="b5" s={13} lh={1.4} className="text-text-2">
              {t('bizSubNote')}
            </T>
            <Button title={t('payClick') + ' · ' + money(price)} variant="accent" disabled={busy} onPress={() => void pay()} />
          </View>

          {places.length ? (
            <T w="b7" s={12} className="text-text-3" upper ls={0.08} style={{ paddingHorizontal: 4, paddingTop: 6 }}>
              {t('bizPlaces')}
            </T>
          ) : null}
          {places.map((h: Hall) => (
            <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 18, backgroundColor: c.surface2 }}>
              <Icon name={h.section === 'studio' ? 'photo_camera' : 'groups'} size={18} />
              <T w="b6" s={14} style={{ flex: 1 }} numberOfLines={1}>
                {h.name}
              </T>
              <T w="b6" s={12.5} color={h.status === 'active' ? c.ok : h.status === 'hidden' ? c.text3 : c.err}>
                {h.status === 'pending' ? t('rPending') : h.status === 'rejected' ? t('rRejected') : h.status === 'hidden' ? t('hHidden') : h.status === 'active' ? t('subActiveLeft').split(' · ')[0] : t('subEnded')}
              </T>
            </View>
          ))}

          {places.length ? (
            <T w="b5" s={12.5} lh={1.4} className="text-text-3" style={{ paddingHorizontal: 4 }}>
              {t('subNote30')}
            </T>
          ) : (
            <T w="b5" s={14} className="text-text-3" center style={{ paddingTop: 20 }}>
              {biz === 'studio' ? t('noStudios') : t('noHalls')}
            </T>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}
