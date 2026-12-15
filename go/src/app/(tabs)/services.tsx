import { LAYM_ON } from '@/lib/features';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Icon, type IconName } from '@/components/ui/icon';
import { VehicleArt } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { Eyebrow, T } from '@/components/ui/text';
import { PLACES } from '@/data/places';
import { COURIER, vOf } from '@/data/vehicles';
import { TabIn, useTabEntrance } from '@/features/account/entrance';
import { TabScroll } from '@/features/account/ui';
import { useRide } from '@/store/ride';
import { VEH } from '@/data/vehicles';
import { taxiOn } from '@/services/taxi';
import { useWallet } from '@/store/wallet';
import { openSheet, toast } from '@/store/ui';
import { Pill } from '@/components/ui/controls';
import { useTheme } from '@/theme/ThemeProvider';

/** "More ways to move" grid (`svcGrid`): vehicle class + the destination the prototype pre-fills. */
const DEMO_GRID: { label: string; icon: IconName; sub: string; tag: string; vid: string | null; place: number }[] = [
  { label: 'Courier', icon: 'package_2', sub: 'Send a parcel', tag: '', vid: null, place: -1 },
  { label: 'Moto', icon: 'two_wheeler', sub: 'Beat traffic', tag: 'Fast', vid: 'moto', place: 4 },
  { label: 'Comfort', icon: 'local_taxi', sub: 'Extra legroom', tag: '', vid: 'comfort', place: 0 },
  { label: 'XL', icon: 'airport_shuttle', sub: 'Up to 6 seats', tag: '', vid: 'xl', place: 1 },
  { label: 'Green', icon: 'electric_car', sub: 'Electric only', tag: 'Eco', vid: 'green', place: 0 },
  { label: 'Black', icon: 'workspace_premium', sub: 'Premium cars', tag: '', vid: 'black', place: 7 },
  { label: 'Exotic', icon: 'speed', sub: 'Supercar rides', tag: 'New', vid: 'exotic', place: 11 },
  { label: 'E-Bike', icon: 'pedal_bike', sub: 'Ride yourself', tag: '', vid: 'bike', place: 4 },
  { label: 'Black SUV', icon: 'directions_car', sub: 'Premium 6-seat', tag: '', vid: 'blacksuv', place: 1 },
];


export default function ServicesScreen() {
  const laymPct = useWallet((s) => s.laymPct);
  const router = useRouter();
  const { c } = useTheme();
  const on = useTabEntrance('services');

  // the taxi: the car classes are chosen when ordering, so this grid is the other services
  const SERVICES: ((typeof DEMO_GRID)[number] & { go: () => void })[] = [
    { label: 'Courier', icon: 'package_2', sub: 'Send a parcel', tag: '', vid: null, place: -1, go: () => goClass('courier_moto') },
    { label: 'Cargo', icon: 'local_shipping', sub: 'Labo, Gazel, truck', tag: '', vid: null, place: -1, go: () => goClass('cargo_labo') },
    { label: 'Wedding halls', icon: 'groups', sub: 'Find a hall', tag: '', vid: null, place: -1, go: () => router.push('/halls' as never) },
    { label: 'Studio', icon: 'photo_camera', sub: 'Photo, video, weddings', tag: '', vid: null, place: -1, go: () => router.push('/studios' as never) },
    // Pharmacy is not built: hidden (it was a "Coming soon" tile)
    // Xurmo (its listings site) takes the place Milliy Pass had; the Pass screen itself is still there (/pass)
    { label: 'Xurmo', icon: 'storefront', sub: 'Homes, cars, jobs, goods', tag: '', vid: null, place: -1, go: () => router.push('/xurmo' as never) },
  ];
  const goClass = (vid: string) => {
    useRide.getState().setVeh(vid);
    router.navigate('/(tabs)');
    openSheet('search');
  };
  // the taxi's grid is its services (the car classes are chosen when ordering); Milliy's demo keeps its classes
  const GRID: (typeof DEMO_GRID)[number][] = taxiOn ? SERVICES : DEMO_GRID;
  const ROWS = [GRID.slice(0, 3), GRID.slice(3, 6), GRID.slice(6, 9), GRID.slice(9, 12)].filter((r) => r.length > 0);

  const goRide = () => {
    router.navigate('/(tabs)');
    openSheet('search');
  };
  const goReserve = () => openSheet('schedule');
  const goGrid = (g: (typeof GRID)[number]) => {
    if (!g.vid) {
      router.push('/courier');
      return;
    }
    const ride = useRide.getState();
    ride.setVeh(g.vid);
    router.navigate('/(tabs)');
    // the taxi server has no demo destination: the class is chosen, the search asks where to
    if (taxiOn) openSheet('search');
    else ride.pickDest(PLACES[g.place]);
  };

  return (
    <TabScroll top={66} bottom={124} gap={18}>
      <TabIn on={on} delay={0} style={{ gap: 6 }}>
        <T w="d8" s={34} lh={1} ls={-0.03}>
          Services
        </T>
        <T w="b5" s={14.5} className="text-text-3">
          Go anywhere, get anything
        </T>
      </TabIn>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TabIn on={on} delay={60} style={{ flex: 1 }}>
          <Press
            onPress={goRide}
            scale={0.98}
            accessibilityRole="button"
            accessibilityLabel="Ride. Go now, 3 min away"
            style={{ height: 140, padding: 16, borderRadius: 22, backgroundColor: c.inv, justifyContent: 'space-between', alignItems: 'flex-start', overflow: 'hidden' }}>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="directions_car" size={24} color={c.accentInk} />
            </View>
            <View style={{ gap: 2 }}>
              <T w="d7" s={19} color={c.invInk}>
                Ride
              </T>
              <T w="b5" s={12.5} color={c.invInk} style={{ opacity: 0.72 }}>
                Go now · 3 min away
              </T>
            </View>
            <Icon name="directions_car" size={120} weight={300} color={c.invInk} style={{ position: 'absolute', right: -18, bottom: -22, opacity: 0.14 }} />
          </Press>
        </TabIn>
        <TabIn on={on} delay={120} style={{ flex: 1 }}>
          <Press
            onPress={goReserve}
            scale={0.98}
            accessibilityRole="button"
            accessibilityLabel="Reserve. Plan up to 7 days ahead"
            style={{ height: 140, padding: 16, borderRadius: 22, backgroundColor: c.surface2, justifyContent: 'space-between', alignItems: 'flex-start', overflow: 'hidden' }}>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="event" size={24} />
            </View>
            <View style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <T w="d7" s={19}>
                  Reserve
                </T>
                <Pill label="Promo" />
              </View>
              <T w="b5" s={12.5} className="text-text-3">
                Plan up to 7 days ahead
              </T>
            </View>
            <Icon name="event" size={120} weight={300} color={c.lineStrong} style={{ position: 'absolute', right: -18, bottom: -22 }} />
          </Press>
        </TabIn>
      </View>

      <TabIn on={on} delay={160} style={{ marginTop: 4 }}>
        <Eyebrow>{taxiOn ? 'Services' : 'More ways to move'}</Eyebrow>
      </TabIn>

      <View style={{ gap: 10 }}>
        {ROWS.map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: 10 }}>
            {row.map((g, k) => {
              const i = r * 3 + k;
              // a car class has its picture; a service (the taxi's grid) its icon
              const art = g.vid ? vOf(g.vid).art : taxiOn ? null : COURIER.art;
              return (
                <TabIn key={g.label} on={on} delay={200 + i * 45} style={{ flex: 1 }}>
                  <Press
                    onPress={() => ('go' in g ? (g as { go: () => void }).go() : goGrid(g))}
                    scale={0.96}
                    accessibilityRole="button"
                    accessibilityLabel={`${g.label}. ${g.sub}`}
                    style={{ height: 104, borderRadius: 20, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                    {g.tag ? (
                      <View style={{ position: 'absolute', top: 10, right: 10 }}>
                        <Pill label={g.tag} />
                      </View>
                    ) : null}
                    <View style={{ width: 84, height: 44, marginTop: -4, marginBottom: -6, borderRadius: 14, overflow: 'hidden' }}>
                      <Svg width={84} height={44} style={{ position: 'absolute', top: 0, left: 0 }}>
                        <Defs>
                          <RadialGradient id="svcGlow" cx={42} cy={30.8} rx={58.8} ry={26.4} gradientUnits="userSpaceOnUse">
                            <Stop offset={0} stopColor={c.surface3} stopOpacity={1} />
                            <Stop offset={0.75} stopColor={c.surface3} stopOpacity={0} />
                          </RadialGradient>
                        </Defs>
                        <Rect x={0} y={0} width={84} height={44} fill="url(#svcGlow)" />
                      </Svg>
                      {art ? (
                        <VehicleArt xml={art} width={84} height={44} />
                      ) : (
                        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                          <Icon name={g.icon} size={30} />
                        </View>
                      )}
                    </View>
                    <View style={{ alignItems: 'center', gap: 1 }}>
                      <T w="b7" s={13.5} numberOfLines={1}>
                        {g.label}
                      </T>
                      <T w="b5" s={11} className="text-text-3" numberOfLines={1}>
                        {g.sub}
                      </T>
                    </View>
                  </Press>
                </TabIn>
              );
            })}
          </View>
        ))}
      </View>

      <TabIn
        on={on}
        delay={520}
        style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, borderWidth: 1, borderColor: c.line }}>
        <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="event_upcoming" size={26} color={c.accentText} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <T w="b7" s={15.5}>
            Airport tomorrow?
          </T>
          <T w="b5" s={12.5} className="text-text-3">
            Reserve now — driver waits 15 min free
          </T>
        </View>
        <Press
          onPress={goReserve}
          accessibilityRole="button"
          accessibilityLabel="Reserve"
          style={{ height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
          <T w="b7" s={13.5} color={c.invInk}>
            Reserve
          </T>
        </Press>
      </TabIn>

      {/* the halls are a tile of the services grid now */}
      {false ? (
        <TabIn on={on} delay={540}>
          <Press
            onPress={() => {
              router.push('/halls' as never);
            }}
            scale={0.98}
            accessibilityRole="button"
            accessibilityLabel="Wedding halls"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: c.surface2 }}>
            <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="groups" size={26} color={c.accent} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <T w="b7" s={15.5}>
                Wedding halls
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                Find a hall for your celebration
              </T>
            </View>
            <Icon name="chevron_right" size={22} color={c.text3} />
          </Press>
        </TabIn>
      ) : null}

      {/* the taxi has Milliy Pass among the services */}
      {taxiOn ? null : (
      <TabIn on={on} delay={580}>
        <Press
          onPress={() => router.push('/pass')}
          scale={0.98}
          accessibilityRole="button"
          accessibilityLabel={taxiOn ? 'Milliy Pass' : 'Milliy Pass'}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: c.surface2 }}>
          <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="workspace_premium" size={26} color={c.accent} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <T w="b7" s={15.5}>
              {taxiOn ? 'Milliy Pass' : 'Milliy Pass'}
            </T>
            <T w="b5" s={12.5} className="text-text-3">
              {taxiOn ? (LAYM_ON ? laymPct + '% Lime from every order' : 'Safety and free waiting') : 'Up to 10% off rides and $0 Courier fees'}
            </T>
          </View>
          <Icon name="chevron_right" size={22} color={c.text3} />
        </Press>
      </TabIn>
      )}
    </TabScroll>
  );
}

