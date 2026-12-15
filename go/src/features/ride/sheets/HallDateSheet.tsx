import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { SheetBody, SheetFooter } from '@/components/sheet/Sheet';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { fmtRange, useHallData, useHallPick, ymd } from '@/data/halls';
import { useStudioData } from '@/data/studios';
import { toast } from '@/store/ui';
import { closeSheet, openSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetCTA, SheetTextButton } from './SheetParts';

const WD = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS_AHEAD = 11;

/**
 * The days of the celebration, like a flight's dates: one month at a time with < > to go to the next, any number of days (tap the first
 * day, then the last: everything between is picked), then "Search". The halls free on all of those days are listed.
 */
export default function HallDateSheet() {
  const { c } = useTheme();
  // on a place's page: the days to book it (the filter's days to start with); on the list: the filter's days
  const from0 = useHallPick((s) => (s.place ? (s.bookFrom ?? s.from) : s.from));
  const to0 = useHallPick((s) => (s.place ? (s.bookFrom ? s.bookTo : s.to) : s.to));
  const [start, setStart] = useState<string | null>(from0);
  const [end, setEnd] = useState<string | null>(to0 && to0 !== from0 ? to0 : null);
  const [m, setM] = useState(() => {
    // open on the month of the picked day
    if (!from0) return 0;
    const [y, mo] = from0.split('-').map(Number);
    const now = new Date();
    return Math.min(MONTHS_AHEAD, Math.max(0, (y - now.getFullYear()) * 12 + (mo - 1 - now.getMonth())));
  });
  const today = ymd(new Date());
  const halls = useHallData((s) => s.halls);
  const studios = useStudioData((s) => s.studios);
  const place = useHallPick((s) => s.place);
  // opened on a hall's or a studio's page: its own taken days (the owner's and those held by bookings) cannot be picked; on the list's
  // filter, a day when every hall is taken cannot
  const full = useMemo(() => {
    if (place) {
      const p = (place.section === 'studio' ? studios : halls).find((x) => x.id === place.id);
      return new Set(p?.busy ?? []);
    }
    const count: Record<string, number> = {};
    for (const h of halls) for (const d of h.busy) count[d] = (count[d] ?? 0) + 1;
    return new Set(halls.length ? Object.keys(count).filter((d) => count[d] >= halls.length) : []);
  }, [halls, studios, place]);
  const month = useMemo(() => {
    const now = new Date();
    const first = new Date(now.getFullYear(), now.getMonth() + m, 1);
    return {
      title: first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      y: first.getFullYear(),
      mo: first.getMonth(),
      days: new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(),
      lead: (first.getDay() + 6) % 7,
    };
  }, [m]);

  const tap = (key: string) => {
    if (!start || end) {
      setStart(key);
      setEnd(null);
    } else if (key < start) {
      setStart(key);
    } else if (place && [...full].some((d) => d > start && d < key)) {
      // a place's days must all be free: a range across a taken day is not possible
      toast('Bu oraliqda band kun bor', 'Boshqa kunlarni tanlang', 'event_busy');
    } else if (key === start) {
      setEnd(null);
    } else {
      setEnd(key);
    }
  };
  const last = end ?? start;

  const cell = (d: number) => {
    const key = month.y + '-' + String(month.mo + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    const past = key <= today;
    const taken = full.has(key);
    const isStart = key === start;
    const isEnd = key === end;
    const edge = isStart || isEnd;
    const between = !!start && !!end && key > start && key < end;
    const col = (month.lead + d - 1) % 7;
    const rangeDay = between || (!!end && edge);
    // the days of the range are joined by a band (tinted, with a line above and below); the band is cut at the ends of a week
    const bandL = between ? col === 0 : isStart;
    const bandR = between ? col === 6 : isEnd;
    const band = {
      position: 'absolute' as const,
      top: 2,
      bottom: 2,
      left: isEnd ? 0 : bandL && between ? 2 : isStart ? '50%' : 0,
      right: isStart ? 0 : bandR && between ? 2 : isEnd ? '50%' : 0,
      backgroundColor: c.accentSoft,
      borderTopWidth: 1.5,
      borderBottomWidth: 1.5,
      borderColor: c.text1,
      borderLeftWidth: between && bandL ? 1.5 : 0,
      borderRightWidth: between && bandR ? 1.5 : 0,
      borderTopLeftRadius: between && bandL ? 14 : 0,
      borderBottomLeftRadius: between && bandL ? 14 : 0,
      borderTopRightRadius: between && bandR ? 14 : 0,
      borderBottomRightRadius: between && bandR ? 14 : 0,
    };
    return (
      <View key={key} style={{ width: '14.28%', height: 44, alignItems: 'center', justifyContent: 'center' }}>
        {rangeDay ? <View pointerEvents="none" style={band} /> : null}
        <Press
          disabled={past || taken}
          onPress={() => tap(key)}
          scale={0.9}
          haptic="select"
          accessibilityRole="button"
          accessibilityLabel={key}
          accessibilityState={{ selected: edge || between, disabled: past || taken }}
          style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          {/* the picked day: its own rounded square (radius 14, like Milliy's tiles), so the corners can never show */}
          {edge ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 14, backgroundColor: c.inv }} /> : null}
          <T w={edge ? 'd8' : 'b6'} s={14.5} tnum color={edge ? c.invInk : past ? c.lineStrong : taken ? c.err : c.text1} style={taken ? { textDecorationLine: 'line-through' } : undefined}>
            {String(d)}
          </T>
        </Press>
      </View>
    );
  };

  const search = () => {
    if (!start) return;
    // a place's days to book go apart from the list's filter
    if (place) useHallPick.getState().setBook(start, last);
    else useHallPick.getState().setRange(start, last);
    // opened on a place's page to book it: straight on to its request (the guests, the service); on the list's filter, back to the list
    if (place?.section === 'hall') {
      useHallPick.getState().pick(place.id);
      openSheet('hallRequest');
    } else if (place?.section === 'studio') openSheet('studioRequest');
    else closeSheet();
  };

  return (
    <>
      <RideSheetHeader icon="event" title="Pick the days" sub={start ? fmtRange(start, last) : 'Tap the first day, then the last'} />
      <SheetBody>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 6 }}>
          <Press onPress={() => setM((v) => Math.max(0, v - 1))} disabled={m === 0} scale={0.9} accessibilityRole="button" accessibilityLabel="Previous month" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', opacity: m === 0 ? 0.35 : 1 }}>
            <Icon name="chevron_left" size={24} />
          </Press>
          <T w="d8" s={18}>
            {month.title}
          </T>
          <Press onPress={() => setM((v) => Math.min(MONTHS_AHEAD, v + 1))} disabled={m === MONTHS_AHEAD} scale={0.9} accessibilityRole="button" accessibilityLabel="Next month" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', opacity: m === MONTHS_AHEAD ? 0.35 : 1 }}>
            <Icon name="chevron_right" size={24} />
          </Press>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {WD.map((w) => (
            <View key={w} style={{ width: '14.28%', alignItems: 'center', paddingVertical: 4 }}>
              <T w="b6" s={11.5} className="text-text-3">
                {w}
              </T>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {Array.from({ length: month.lead }, (_, i) => (
            <View key={'l' + i} style={{ width: '14.28%', height: 44 }} />
          ))}
          {Array.from({ length: month.days }, (_, i) => cell(i + 1))}
        </View>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title={place ? 'Continue' : 'Search'} onPress={search} dim={!start} />
        {start ? (
          <SheetTextButton
            title="Clear"
            onPress={() => {
              setStart(null);
              setEnd(null);
            }}
          />
        ) : null}
      </SheetFooter>
    </>
  );
}
