import { View } from 'react-native';

import { Segmented } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { PageTitle, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { T } from '@/components/ui/text';
import { useAccount, type RidePrefs } from '@/store/account';
import { useTheme } from '@/theme/ThemeProvider';

const TEMPS: RidePrefs['temp'][] = ['No preference', 'Cooler', 'Warmer'];
const MUSIC: RidePrefs['music'][] = ['Driver’s choice', 'Low volume', 'No music'];

export default function RidePreferencesScreen() {
  const { c } = useTheme();
  const rp = useAccount((s) => s.rp);
  const set = (o: Partial<RidePrefs>) => useAccount.getState().setRidePrefs(o);

  return (
    <Screen header={<ScreenHeader title="Preferences" />}>
      <PageTitle title="Ride preferences" lede="Drivers see these when they accept your Comfort and Black trips." />

      <SectionLabel>In the car</SectionLabel>
      <ListGroup>
        <ListRow icon="volume_off" title="Quiet ride" sub="Prefer little conversation" trailing={{ toggle: rp.quiet }} onPress={() => set({ quiet: !rp.quiet })} />
        <ListRow icon="luggage" title="Help with luggage" sub="Ask for a hand at pickup" trailing={{ toggle: rp.bags }} onPress={() => set({ bags: !rp.bags })} />
        <ListRow icon="door_front" title="Door-to-door pickup" sub="Come to my exact pin when possible" trailing={{ toggle: rp.door }} onPress={() => set({ door: !rp.door })} />
      </ListGroup>

      <SectionLabel>Temperature</SectionLabel>
      <Segmented options={TEMPS.map((l) => ({ k: l, l }))} value={rp.temp} onChange={(temp) => set({ temp })} />

      <SectionLabel>Music</SectionLabel>
      <Segmented options={MUSIC.map((l) => ({ k: l, l }))} value={rp.music} onChange={(music) => set({ music })} />

      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, backgroundColor: c.surface2 }}>
        <Icon name="info" size={20} color={c.text3} />
        <T w="b5" s={12.5} lh={1.45} className="text-text-2" style={{ flex: 1 }}>
          Preferences are requests — drivers will do their best to honour them.
        </T>
      </View>
    </Screen>
  );
}
