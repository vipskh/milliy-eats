import { useRouter } from 'expo-router';

import { Icon } from '@/components/ui/icon';
import { PageTitle, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow } from '@/components/ui/list';
import { MORE_PLACES, SAVED, type Place } from '@/data/places';
import { useSaved } from '@/lib/saved';
import { taxiOn } from '@/services/taxi';
import { useAccount } from '@/store/account';
import { useRide } from '@/store/ride';
import { openSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const DEMO_LIST: Place[] = [...SAVED, ...MORE_PLACES];

export default function PlacesScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const saved = useSaved();
  const PLACES_LIST = taxiOn ? saved : DEMO_LIST;

  const go = (p: Place) => {
    useRide.getState().pickDest(p);
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/(tabs)');
  };

  return (
    <Screen header={<ScreenHeader title="Saved places" />}>
      <PageTitle title="Saved places" lede="One tap to book rides and set delivery addresses." />
      <ListGroup>
        {PLACES_LIST.map((p) => (
          <ListRow key={p.id} icon={p.icon} title={p.name} sub={p.addr} trailing={taxiOn ? <Icon name="close" size={19} color={c.text3} /> : <Icon name="edit" size={19} color={c.text3} />} onPress={() => go(p)} />
        ))}
        <ListRow
          icon="add_location_alt"
          tileBg={c.inv}
          tileFg={c.invInk}
          title="Add a saved place"
          sub="Search an address or drop a pin"
          trailing="none"
          onPress={() => {
            if (!taxiOn) return toast('Add a place', 'Search for an address to save it', 'add_location_alt');
            // the next place picked in the search is saved
            useAccount.getState().setSaving(true);
            openSheet('search');
          }}
        />
      </ListGroup>
    </Screen>
  );
}
