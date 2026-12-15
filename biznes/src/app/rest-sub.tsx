import * as WebBrowser from 'expo-web-browser';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError, type EatsSubPlan, type EatsSubView } from '@/services/taxi';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * The restaurant owner's subscription instead of a commission (Milliy Driver's app/subscription.tsx, the same layout): what is left,
 * the plans (a week, a month), paying on Click's page. One for all his restaurants; while it has run out they are not shown and take
 * no orders. The time left is the server's, counted down on performance.now() (changing the phone's clock changes nothing).
 */
export default function RestSubScreen() {
  const { c } = useTheme();
  const t = useT();
  const [sub, setSub] = useState<EatsSubView | null>(null);
  const [at, setAt] = useState(() => performance.now());
  const [, tick] = useState(0);
  const [plan, setPlan] = useState<EatsSubPlan['id']>('week');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const v = await taxi.eatsSub();
      setSub(v);
      setAt(performance.now());
    } catch (e) {
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    }
  }, [t]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const left = sub ? Math.max(0, Math.floor(sub.seconds_left - (performance.now() - at) / 1000)) : 0;
  const active = left > 0;
  const chosen = sub?.plans.find((p) => p.id === plan);
  const name = (id: EatsSubPlan['id']) => (id === 'week' ? t('rsWeek') : t('rsMonth'));
  const leftText = (s: number) => {
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + ' ' + t('daysShort') + ' ' + h + ' ' + t('hoursShort');
    if (h > 0) return h + ' ' + t('hoursShort') + ' ' + m + ' ' + t('minsShort');
    return Math.max(1, m) + ' ' + t('minsShort');
  };

  const payClick = async () => {
    if (busy || !chosen) return;
    setBusy(true);
    try {
      const p = await taxi.eatsSubPay(chosen.id);
      await WebBrowser.openBrowserAsync(p.url);
      // Click tells the server a moment after its page is closed
      for (let i = 0; i < 6; i++) {
        const st = (await taxi.topupStatus(p.id)).status;
        if (st === 'paid') {
          await load();
          toast(t('subPaid'), name(chosen.id), 'check_circle');
          return;
        }
        if (st === 'cancelled') break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      toast(t('notPaidYet'), undefined, 'error');
    } catch (e) {
      toast(e instanceof Error ? e.message : t('notPaidYet'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      header={<ScreenHeader title={t('rsTitle')} />}
      contentStyle={{ gap: 14 }}
      footer={
        <BottomBar style={{ gap: 8 }}>
          <Button title={t('payClick') + (chosen ? ' · ' + money(chosen.price) : '')} variant="accent" disabled={busy || !chosen} onPress={() => void payClick()} />
        </BottomBar>
      }>
      <View style={{ padding: 20, borderRadius: 24, backgroundColor: active || !sub ? c.surface2 : c.errSoft, gap: 8 }}>
        <T w="b7" s={12} className="text-text-3" upper ls={0.08}>
          {active || !sub ? t('rsActive') : t('rsEnded')}
        </T>
        <T w="d8" s={34} lh={1.05} ls={-0.03} tnum color={active || !sub ? undefined : c.err}>
          {!sub ? '…' : active ? leftText(left) : '0'}
        </T>
        <T w="b5" s={13} lh={1.45} className="text-text-2">
          {active || !sub ? t('rsLeftNote') : t('rsEndedSub')}
        </T>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name="verified" size={20} color={c.ok} />
        <T w="b6" s={14} style={{ flex: 1 }}>
          {t('rsNoCommission')}
        </T>
      </View>

      {sub?.plans.map((p) => {
        const on = p.id === plan;
        return (
          <Press
            key={p.id}
            onPress={() => setPlan(p.id)}
            scale={0.98}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={name(p.id) + ', ' + money(p.price)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, borderWidth: 2, borderColor: on ? c.text1 : c.line }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? c.text1 : c.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
              {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.text1 }} /> : null}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="b7" s={16}>
                {name(p.id)}
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                {p.days + ' ' + t('daysShort')}
              </T>
            </View>
            <T w="d8" s={17} tnum>
              {money(p.price)}
            </T>
          </Press>
        );
      })}
    </Screen>
  );
}
