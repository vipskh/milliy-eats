import { View } from 'react-native';

import { SheetBody, SheetFooter } from '@/components/sheet/Sheet';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useHallData, useHallPick } from '@/data/halls';
import { closeSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetCTA } from './SheetParts';

/** How many guests: halls with less room are left out. */
export function HallGuestsSheet() {
  const { c } = useTheme();
  const guests = useHallPick((s) => s.guests);
  const set = useHallPick((s) => s.setGuests);
  return (
    <>
      <RideSheetHeader icon="groups" title="Guests" sub="Halls with room for them" />
      <SheetBody>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 8, borderRadius: 18, backgroundColor: c.surface2 }}>
          <Press onPress={() => set(Math.max(0, guests - 50))} scale={0.92} accessibilityRole="button" accessibilityLabel="Fewer" style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="remove" size={22} />
          </Press>
          <T w="d8" s={26} tnum>
            {guests ? String(guests) : 'Any'}
          </T>
          <Press onPress={() => set(Math.min(2000, guests + 50))} scale={0.92} accessibilityRole="button" accessibilityLabel="More" style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="add" size={22} />
          </Press>
        </View>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Done" onPress={closeSheet} />
      </SheetFooter>
    </>
  );
}

/** The district: only the halls there. */
export function HallDistrictSheet() {
  const { c } = useTheme();
  const district = useHallPick((s) => s.district);
  const set = useHallPick((s) => s.setDistrict);
  const halls = useHallData((s) => s.halls);
  const districts = Array.from(new Set(halls.map((h) => h.district).filter(Boolean)));
  const row = (label: string, value: string) => (
    <Press
      key={label}
      onPress={() => {
        set(value);
        closeSheet();
      }}
      scale={1}
      activeBg={c.surface2}
      haptic="select"
      accessibilityRole="radio"
      accessibilityState={{ selected: district === value }}
      style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, borderBottomWidth: 1, borderBottomColor: c.line }}>
      <T w="b6" s={16} style={{ flex: 1 }}>
        {label}
      </T>
      {district === value ? <Icon name="check" size={22} weight={700} /> : null}
    </Press>
  );
  return (
    <>
      <RideSheetHeader icon="location_on" title="District" sub="" />
      <SheetBody>
        {row('Any', '')}
        {districts.map((d) => row(d, d))}
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Close" onPress={closeSheet} />
      </SheetFooter>
    </>
  );
}
