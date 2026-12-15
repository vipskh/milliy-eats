import { taxiOn } from '@/services/taxi';
import { usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { FadeUp } from '@/components/motion';
import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Icon, type IconName } from '@/components/ui/icon';
import { HeroCard } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { fmtT, nowMinutes, parseT } from '@/lib/format';
import { scheduleDays, SLOTS, useRide } from '@/store/ride';
import { closeSheet, openSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetCTA, SheetLabel, SheetTextButton } from './SheetParts';

type Period = 'Morning' | 'Afternoon' | 'Evening' | 'Night';
const RANGES: Record<Period, [number, number]> = { Morning: [360, 720], Afternoon: [720, 1020], Evening: [1020, 1260], Night: [1260, 1440] };
const PERIODS: [Period, IconName][] = [
  ['Morning', 'wb_twilight'],
  ['Afternoon', 'light_mode'],
  ['Evening', 'wb_sunny'],
  ['Night', 'dark_mode'],
];
const periodOf = (m: number): Period => (m < 720 ? 'Morning' : m < 1020 ? 'Afternoon' : m < 1260 ? 'Evening' : 'Night');
const inPeriod = (t: string, p: Period) => {
  const m = parseT(t);
  return m >= RANGES[p][0] && m < RANGES[p][1];
};

const INFO: [IconName, string][] = [
  ['hourglass_top', 'Driver waits 15 min'],
  ['event_busy', 'Free cancel 60 min before'],
  ['lock', 'Price locked in'],
];

/** Schedule a ride: pickup summary card, day strip, period switch, half-hour slots. */
export default function ScheduleSheet() {
  const router = useRouter();
  const pathname = usePathname();
  const { c } = useTheme();
  const { sheetWidth } = useLayout();
  const sDay = useRide((s) => s.sDay);
  const sTime = useRide((s) => s.sTime);
  const sPeriod = useRide((s) => s.sPeriod) as Period | null;
  // Real "now", captured when the sheet opens (the prototype pins it at 7:42 PM).
  const [now] = useState(nowMinutes);
  const [days] = useState(scheduleDays);

  const avail = sDay === 0 ? SLOTS.filter((x) => parseT(x) > now + 20) : SLOTS;
  const per: Period = sPeriod ?? periodOf(parseT(sTime));
  const slots = avail.filter((t) => inPeriod(t, per));
  const day = days[sDay];
  const dateL = day.short === 'Today' || day.short === 'Tomorrow' ? day.short + ', ' + day.full.split(', ')[1] : day.full;
  const cta = 'Schedule for ' + (sDay === 0 ? 'today' : sDay === 1 ? 'tomorrow' : day.full.split(',')[0]) + ' · ' + sTime;
  const slotW = (sheetWidth - 40 - 3 * 8) / 4;

  const pickDay = (i: number) => {
    const o: { sDay: number; sTime?: string } = { sDay: i };
    if (i === 0 && parseT(sTime) <= now + 20) {
      const first = SLOTS.find((x) => parseT(x) > now + 20);
      if (first) o.sTime = first;
    }
    useRide.getState().setSchedule(o);
  };

  const schedule = () => {
    const r = useRide.getState();
    r.setWhen({ short: day.short + ', ' + sTime, full: day.full + ' · ' + sTime });
    closeSheet();
    // Like the prototype: from the ride home (or another tab) continue to "Plan your ride".
    if (pathname === '/') {
      if (r.ph === 'home') openSheet('search');
      return;
    }
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/(tabs)');
    openSheet('search');
  };

  return (
    <>
      <RideSheetHeader icon="event_upcoming" title="Schedule a ride" sub="Reserve up to 7 days ahead" />
      <SheetBody>
        <SheetIn delay={80}>
          <HeroCard padding={18} radius={24} circle={{ right: -40, bottom: -50, size: 130, opacity: 0.9 }}>
            <View style={{ gap: 6 }}>
              <T w="b6" s={12} ls={0.08} upper color={c.invInk} style={{ opacity: 0.65 }}>
                Pickup
              </T>
              <T w="d8" s={26} lh={1} ls={-0.02} color={c.invInk}>
                {dateL}
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <T w="d8" s={34} lh={1} ls={-0.03} tnum color={c.invInk}>
                  {sTime}
                </T>
                <T w="b6" s={13} color={c.invInk} style={{ opacity: 0.65 }}>
                  {'to ' + fmtT(parseT(sTime) + 10)}
                </T>
              </View>
            </View>
          </HeroCard>
        </SheetIn>

        <SheetLabel>Day</SheetLabel>
        <SheetIn delay={140}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -20 }}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 20, paddingVertical: 2 }}>
            {days.map((d, i) => {
              const on = i === sDay;
              const fg = on ? c.invInk : c.text1;
              return (
                <Press
                  key={d.full}
                  onPress={() => pickDay(i)}
                  scale={0.94}
                  haptic="select"
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={d.full}
                  style={{ width: 64, height: 84, borderRadius: 20, backgroundColor: on ? c.inv : c.surface2, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                  <T w="b6" s={11.5} color={fg} style={{ opacity: 0.8 }}>
                    {d.wd}
                  </T>
                  <T w="d8" s={24} lh={1} color={fg}>
                    {d.dn}
                  </T>
                  <T w="b6" s={10.5} color={fg} style={{ opacity: 0.65 }}>
                    {d.mo}
                  </T>
                  <Animated.View
                    style={{
                      position: 'absolute',
                      bottom: 8,
                      width: 5,
                      height: 5,
                      borderRadius: 3,
                      backgroundColor: c.accent,
                      opacity: on ? 1 : 0,
                      transitionProperty: 'opacity',
                      transitionDuration: 200,
                    }}
                  />
                </Press>
              );
            })}
          </ScrollView>
        </SheetIn>

        <SheetLabel>Time</SheetLabel>
        <SheetIn delay={200}>
          <View style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 18, backgroundColor: c.surface2 }}>
            {PERIODS.map(([l, icon]) => {
              const on = per === l;
              const has = avail.some((x) => inPeriod(x, l));
              const fg = on ? c.text1 : c.text3;
              return (
                <View key={l} style={{ flex: 1, minWidth: 0 }}>
                  <Press
                    onPress={() => useRide.getState().setSchedule({ sPeriod: l })}
                    scale={0.96}
                    haptic="select"
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={l}
                    style={{ height: 52, borderRadius: 14, backgroundColor: on ? c.bg : 'transparent', alignItems: 'center', justifyContent: 'center', gap: 2, opacity: has ? 1 : 0.45 }}>
                    <Icon name={icon} size={18} color={fg} />
                    <T w="b6" s={11.5} color={fg} numberOfLines={1}>
                      {l}
                    </T>
                  </Press>
                </View>
              );
            })}
          </View>
        </SheetIn>

        <SheetIn delay={240}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {slots.map((t, si) => {
              const on = t === sTime;
              return (
                <FadeUp key={per + t} delay={si * 25} duration={360} style={{ width: slotW }}>
                  <Press
                    onPress={() => useRide.getState().setSchedule({ sTime: t })}
                    scale={0.94}
                    haptic="select"
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={t}
                    style={{
                      height: 46,
                      borderRadius: 14,
                      borderWidth: 1.5,
                      borderColor: on ? c.text1 : c.line,
                      backgroundColor: on ? c.inv : 'transparent',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <T w="b7" s={13.5} tnum color={on ? c.invInk : c.text1}>
                      {t.replace(' AM', '').replace(' PM', '')}
                    </T>
                  </Press>
                </FadeUp>
              );
            })}
            {slots.length === 0 ? (
              <View style={{ width: '100%', padding: 18, borderRadius: 16, backgroundColor: c.surface2 }}>
                <T w="b5" s={13.5} className="text-text-3" center>
                  No times left in this period today
                </T>
              </View>
            ) : null}
          </View>
        </SheetIn>

        <SheetIn delay={300} style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
          {INFO.map(([icon, l]) => (
            <View key={l} style={{ flex: 1, minWidth: 0, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 16, backgroundColor: c.surface2, gap: 6 }}>
              <Icon name={icon} size={20} />
              <T w="b6" s={12} lh={1.3}>
                {l}
              </T>
            </View>
          ))}
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title={cta} icon="event_available" onPress={schedule} />
        {/* Milliy's "Pick up now instead" is left out in the taxi (the owner asked); the demo keeps it */}
        {taxiOn ? null : (
          <SheetTextButton
            title="Pick up now instead"
            icon="bolt"
            onPress={() => {
              useRide.getState().setWhen(null);
              closeSheet();
            }}
          />
        )}
      </SheetFooter>
    </>
  );
}
