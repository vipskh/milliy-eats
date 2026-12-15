import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useLeftText, useSubLeft } from '@/lib/sub';
import { taxi, type SubPlan } from '@/services/taxi';
import { useDrive } from '@/store/drive';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** The driver's subscription instead of a commission: what is left, the plans, paying on Click's page (only: Lime and promo are the passengers'). */
export default function SubscriptionScreen() {
  const { c } = useTheme();
  const t = useT();
  const sub = useDrive((s) => s.sub);
  const left = useSubLeft();
  const leftText = useLeftText();
  const [plan, setPlan] = useState<SubPlan['id']>('week');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void useDrive.getState().loadSub();
  }, []);

  const active = !!sub && left != null && left > 0;
  const chosen = sub?.plans.find((p) => p.id === plan);
  const name = (id: SubPlan['id']) => (id === 'day' ? t('planDay') : id === 'week' ? t('planWeek') : t('planMonth'));

  const payClick = async () => {
    if (busy || !chosen) return;
    setBusy(true);
    try {
      const p = await taxi.subBuy(chosen.id);
      await WebBrowser.openBrowserAsync(p.url);
      // Click tells the server a moment after its page is closed
      for (let i = 0; i < 6; i++) {
        const st = (await taxi.payment(p.id)).status;
        if (st === 'paid') {
          await useDrive.getState().loadSub();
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
      header={<ScreenHeader title={t('subscription')} />}
      contentStyle={{ gap: 14 }}
      footer={
        <BottomBar style={{ gap: 8 }}>
          <Button title={t('payClick') + (chosen ? ' · ' + money(chosen.price) : '')} variant="accent" disabled={busy || !chosen} onPress={() => void payClick()} />
        </BottomBar>
      }>
      <View style={{ padding: 20, borderRadius: 24, backgroundColor: active ? c.surface2 : c.errSoft, gap: 8 }}>
        <T w="b7" s={12} className="text-text-3" upper ls={0.08}>
          {active ? t('subActive') : t('subEnded')}
        </T>
        <T w="d8" s={34} lh={1.05} ls={-0.03} tnum color={active ? undefined : c.err}>
          {active ? leftText(left as number) : '0'}
        </T>
        <T w="b5" s={13} lh={1.45} className="text-text-2">
          {active ? t('subLeftNote') : t('subEndedSub')}
        </T>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name="verified" size={20} color={c.ok} />
        <T w="b6" s={14} style={{ flex: 1 }}>
          {t('noCommission')}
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
