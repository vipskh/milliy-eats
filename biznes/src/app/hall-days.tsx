import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { fmtMonth, WEEKDAYS, ymd } from '@/lib/days';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError, type Days } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useOwner } from '@/store/owner';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const MONTHS_AHEAD = 11;

/** Every day from `from` to `to` (yyyy-mm-dd), both included. */
function daysBetween(from: string, to: string) {
  const out: string[] = [];
  const d = new Date(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  for (let k = ymd(d); k <= to && out.length < 400; d.setDate(d.getDate() + 1), k = ymd(d)) out.push(k);
  return out;
}

/**
 * The hall's taken days, one month at a time with < > (the passenger's date picker): tapping a free day takes it, tapping it again frees
 * it. Days of bookings made in the app are shown apart and are answered under Bookings.
 */
export default function HallDaysScreen() {
  const { c } = useTheme();
  const t = useT();
  const lang = useApp((s) => s.lang);
  const { id } = useLocalSearchParams<{ id: string }>();
  const hall = useOwner((s) => s.me?.halls.find((h) => String(h.id) === id));
  const [days, setDays] = useState<Days>({ own: [], booked: [] });
  const [m, setM] = useState(0);
  const today = ymd(new Date());

  useFocusEffect(
    useCallback(() => {
      taxi.days(Number(id)).then(setDays).catch(() => {});
    }, [id]),
  );

  const own = useMemo(() => new Set(days.own), [days.own]);
  const booked = useMemo(() => {
    const s = new Set<string>();
    for (const b of days.booked) for (const d of daysBetween(b.from, b.to)) s.add(d);
    return s;
  }, [days.booked]);

  const month = useMemo(() => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() + m, 1);
    return { y: first.getFullYear(), mo: first.getMonth(), days: new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), lead: (first.getDay() + 6) % 7 };
  }, [m]);

  const tap = async (key: string) => {
    if (booked.has(key)) return toast(t('bookedDay'), undefined, 'event');
    const on = !own.has(key);
    // at once on the screen, then on the server (which answers with the calendar as it is)
    setDays((d) => ({ ...d, own: on ? [...d.own, key] : d.own.filter((x) => x !== key) }));
    try {
      setDays(await taxi.busy(Number(id), [key], on));
    } catch (e) {
      setDays((d) => ({ ...d, own: on ? d.own.filter((x) => x !== key) : [...d.own, key] }));
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    }
  };

  const cell = (d: number) => {
    const key = month.y + '-' + String(month.mo + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    const past = key < today;
    const mine = own.has(key);
    const isBooked = booked.has(key);
    return (
      <View key={key} style={{ width: '14.28%', height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Press
          disabled={past}
          onPress={() => void tap(key)}
          scale={0.9}
          haptic="select"
          accessibilityRole="button"
          accessibilityLabel={key}
          accessibilityState={{ selected: mine || isBooked, disabled: past }}
          style={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}>
          {mine ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 14, backgroundColor: c.inv }} /> : null}
          {isBooked ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 14, backgroundColor: c.accent }} /> : null}
          <T w={mine || isBooked ? 'd8' : 'b6'} s={14.5} tnum color={mine ? c.invInk : isBooked ? c.accentInk : past ? c.lineStrong : c.text1}>
            {String(d)}
          </T>
        </Press>
      </View>
    );
  };

  const legend: [string, string, string][] = [
    [t('legendBusy'), c.inv, c.invInk],
    [t('legendBooked'), c.accent, c.accentInk],
    [t('legendFree'), c.surface2, c.text1],
  ];

  return (
    <Screen header={<ScreenHeader title={hall?.name ?? t('calendar')} />}>
      <T w="b5" s={13.5} lh={1.45} className="text-text-2" style={{ paddingHorizontal: 4 }}>
        {t('calSub')}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingHorizontal: 4 }}>
        {legend.map(([l, bg]) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 14, height: 14, borderRadius: 5, backgroundColor: bg, borderWidth: bg === c.surface2 ? 1 : 0, borderColor: c.line }} />
            <T w="b6" s={12.5} className="text-text-2">
              {l}
            </T>
          </View>
        ))}
      </View>

      <View style={{ padding: 12, borderRadius: 22, backgroundColor: c.surface2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 6 }}>
          <Press onPress={() => setM((v) => Math.max(0, v - 1))} disabled={m === 0} scale={0.9} accessibilityRole="button" accessibilityLabel="<" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', opacity: m === 0 ? 0.35 : 1 }}>
            <Icon name="chevron_left" size={24} />
          </Press>
          <T w="d8" s={18}>
            {fmtMonth(month.y, month.mo, lang)}
          </T>
          <Press onPress={() => setM((v) => Math.min(MONTHS_AHEAD, v + 1))} disabled={m === MONTHS_AHEAD} scale={0.9} accessibilityRole="button" accessibilityLabel=">" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', opacity: m === MONTHS_AHEAD ? 0.35 : 1 }}>
            <Icon name="chevron_right" size={24} />
          </Press>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS[lang].map((w) => (
            <View key={w} style={{ width: '14.28%', alignItems: 'center', paddingVertical: 4 }}>
              <T w="b6" s={11.5} className="text-text-3">
                {w}
              </T>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {Array.from({ length: month.lead }, (_, i) => (
            <View key={'l' + i} style={{ width: '14.28%', height: 48 }} />
          ))}
          {Array.from({ length: month.days }, (_, i) => cell(i + 1))}
        </View>
      </View>
    </Screen>
  );
}
