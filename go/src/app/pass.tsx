import { LAYM_ON } from '@/lib/features';
import { taxi, taxiOn } from '@/services/taxi';
import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Radio } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, useTopPad } from '@/components/ui/layout';
import { Button, IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import type { IconName } from '@/components/ui/icon-glyphs';
import { PASS_PERKS, PASS_PLANS } from '@/data/misc';
import { money } from '@/lib/format';
import { useAccount } from '@/store/account';
import { toast } from '@/store/ui';
import { useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';

/** dd.mm.yyyy */
const day = (t: number) => {
  const d = new Date(t * 1000);
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
};

/**
 * Milliy Pass, and in the taxi Milliy Pass: a monthly membership bought on Click's page. Members collect laym on every order (the server
 * decides; nobody else collects it). Paying again adds the days on top.
 */
export default function PassScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const top = useTopPad();
  const plan = useAccount((s) => s.passPlan);
  const passUntil = useWallet((s) => s.passUntil);
  const laymPct = useWallet((s) => s.laymPct);
  const laymMaxPct = useWallet((s) => s.laymMaxPct);
  const [price, setPrice] = useState(29000);
  const [waitMin, setWaitMin] = useState(15);
  const [waitNow, setWaitNow] = useState(5);
  const [freeWait, setFreeWait] = useState(3);
  const [yearPrice, setYearPrice] = useState(279000);
  const [busy, setBusy] = useState(false);
  const active = passUntil * 1000 > Date.now();

  useEffect(() => {
    if (!taxiOn) return;
    taxi
      .pass()
      .then((p) => {
        setPrice(p.price);
        if (p.wait_min) setWaitMin(p.wait_min);
        if (p.wait_now_min) setWaitNow(p.wait_now_min);
        if (p.free_wait_min != null) setFreeWait(p.free_wait_min);
        const y = p.plans?.find((x) => x.id === 'year');
        if (y) setYearPrice(y.price);
        useWallet.setState({ passUntil: p.until });
      })
      .catch(() => {});
  }, []);

  const buy = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const p = await taxi.passBuy(plan === 1 ? 'year' : 'month');
      await WebBrowser.openBrowserAsync(p.url);
      // Click tells the server a moment after its page is closed
      for (let i = 0; i < 6; i++) {
        const st = (await taxi.payment(p.id)).status;
        if (st === 'paid') {
          const v = await taxi.pass();
          useWallet.setState({ passUntil: v.until });
          toast('Welcome to Milliy Pass', 'Active until ' + day(v.until), 'workspace_premium');
          return;
        }
        if (st === 'cancelled') break;
        await new Promise((r) => setTimeout(r, 1500));
      }
      toast('Not paid yet', 'Milliy Pass starts once Click has the payment', 'error');
    } catch (e) {
      toast('Payment failed', e instanceof Error ? e.message : '', 'error');
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    if (taxiOn) {
      void buy();
      return;
    }
    useAccount.getState().startPass();
    router.back();
    toast('Welcome to Milliy Pass', 'Your free 4 weeks start today', 'workspace_premium');
  };

  const perks: [IconName, string, string][] = taxiOn
    ? [
        ...(LAYM_ON
          ? ([
              ['savings', laymPct + '% Lime from every order', 'Cash or card: it adds up after each trip'],
              ['credit_card', 'Pay with Lime', 'Up to ' + laymMaxPct + '% of a trip paid by card'],
            ] as [IconName, string, string][])
          : []),
        ['share_location', 'Trusted contacts by SMS', 'They get a live link when your trip starts'],
        ['timer', waitNow + ' free minutes of waiting', 'On every ride · ' + freeWait + ' without Pass'],
        ['event_available', waitMin + ' free minutes of waiting', 'On rides you book ahead'],
        ['event_busy', 'Cancel for free', 'Even when the driver is already there'],
        ['bolt', 'Priority pickups', 'Get matched before non-members'],
      ]
    : PASS_PERKS;
  // the taxi has one plan: a month, paid on Click's page
  const plans: [string, string, string][] = taxiOn
    ? [
        ['Monthly', money(price), ''],
        ['Annual', money(yearPrice), 'Save ' + Math.max(0, Math.round((1 - yearPrice / (price * 12)) * 100)) + '%'],
      ]
    : PASS_PLANS;

  return (
    <Screen
      statusBar="light"
      contentStyle={{ paddingTop: 0, paddingHorizontal: 0, paddingBottom: 20, gap: 14 }}
      footer={
        <BottomBar style={{ gap: 6 }}>
          {taxiOn && active ? (
            <T w="b6" s={14} center>
              {'Active until ' + day(passUntil)}
            </T>
          ) : null}
          <Button
            title={taxiOn ? (active ? 'Extend' : 'Join') : 'Try free for 4 weeks'}
            variant={taxiOn && active ? 'secondary' : undefined}
            onPress={start}
          />
          {taxiOn ? null : (
            <T w="b5" s={12} center className="text-text-3">
              Cancel anytime. We’ll remind you 3 days before billing.
            </T>
          )}
        </BottomBar>
      }>
      <View style={{ paddingTop: top + 54, paddingHorizontal: 24, paddingBottom: 28, backgroundColor: '#0A0A0A', gap: 12, overflow: 'hidden' }}>
        <View
          style={{
            position: 'absolute',
            right: -96,
            top: top + 4,
            width: 190,
            height: 190,
            borderRadius: 95,
            borderWidth: 26,
            borderColor: c.accent,
          }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} />
          <T w="d8" s={13} ls={0.1} upper color="#FFFFFF">
            {taxiOn ? 'Milliy Pass' : 'Milliy Pass'}
          </T>
        </View>
        <T w="d8" s={36} lh={1.02} ls={-0.035} color="#FFFFFF" style={{ maxWidth: 250 }}>
          {taxiOn ? (LAYM_ON ? 'Ride and collect Lime.' : 'Ride with more care.') : 'Ride more. Pay less.'}
        </T>
        <T w="b5" s={14.5} lh={1.45} color="rgba(255,255,255,0.78)" style={{ maxWidth: 260 }}>
          {taxiOn ? (LAYM_ON ? 'One membership for Lime, safety and free waiting.' : 'One membership for safety, free waiting and priority.') : 'One membership for savings on rides, Courier and Reserve.'}
        </T>
        <View style={{ position: 'absolute', top, left: 16 }}>
          <IconButton icon="arrow_back" label="Back" variant="glass" iconSize={22} onPress={() => router.back()} />
        </View>
      </View>

      <View style={{ paddingHorizontal: 20 }}>
        {perks.map(([icon, l, s]) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={22} color={c.accentText} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="b6" s={15}>
                {l}
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                {s}
              </T>
            </View>
          </View>
        ))}
      </View>

      <View style={{ paddingTop: 6, paddingHorizontal: 20, gap: 8 }}>
        {plans.map(([l, price, s], i) => {
          const on = plan === i;
          return (
            <Press
              key={l}
              onPress={() => useAccount.getState().setPassPlan(i)}
              scale={0.98}
              haptic="select"
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${l}, ${price}`}>
              <Animated.View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 14,
                  padding: 16,
                  borderRadius: 18,
                  borderWidth: 2,
                  borderColor: on ? c.text1 : c.line,
                  transitionProperty: 'borderColor',
                  transitionDuration: 200,
                }}>
                <Radio on={on} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T w="b7" s={16}>
                    {l}
                  </T>
                  {s ? (
                    <T w="b5" s={12.5} className="text-text-3">
                      {s}
                    </T>
                  ) : null}
                </View>
                <T w="d8" s={17}>
                  {price}
                </T>
              </Animated.View>
            </Press>
          );
        })}
      </View>
    </Screen>
  );
}
