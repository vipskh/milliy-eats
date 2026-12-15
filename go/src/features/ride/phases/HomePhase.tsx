import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSheetScroll } from '../sheetScroll';

import { FadeUp } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { PLACES } from '@/data/places';
import { useSaved } from '@/lib/saved';
import { tripMinutes } from '@/lib/pricing';
import { useSuggestions } from '@/lib/suggestions';
import { taxiOn } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useRide } from '@/store/ride';
import { openSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { useNowMinutes, usePhaseContent } from '../useRideLayout';


const greetingAt = (now: number, first: string) => {
  const h = Math.floor(now / 60);
  return `Good ${h < 5 ? 'evening' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}, ${first}`;
};

/** Ride sheet · home: greeting, search bar with the pickup-time pill, saved places and suggestions. */
export function HomePhase({ bottomPad }: { bottomPad: number }) {
  const sheetScroll = useSheetScroll();
  const router = useRouter();
  const { c } = useTheme();
  const first = useApp((s) => s.user.first);
  const when = useRide((s) => s.when);
  const pickDest = useRide((s) => s.pickDest);
  const setVeh = useRide((s) => s.setVeh);
  const now = useNowMinutes();

  const saved = useSaved();
  const SHORTCUTS = [...saved, { ...PLACES[0], icon: 'history' as IconName }, { ...PLACES[5], icon: 'history' as IconName }];
  const tiles = useSuggestions();
  const demo: { label: string; icon: IconName; tag?: string; go: () => void }[] = [
    { label: 'Ride', icon: 'directions_car', go: () => openSheet('search') },
    { label: 'Reserve', icon: 'event', tag: 'Promo', go: () => openSheet('schedule') },
    { label: 'Courier', icon: 'package_2', go: () => router.push('/courier') },
    {
      label: 'Moto',
      icon: 'two_wheeler',
      go: () => {
        setVeh('moto');
        pickDest(PLACES[4]);
      },
    },
  ];
  // with the taxi server the tiles are its list: a class opens the search with that class chosen
  const sugg = taxiOn
    ? tiles.slice(0, 4).map((s) => ({
        label: s.name,
        icon: s.icon,
        tag: s.mark || undefined,
        go: () => {
          if (s.kind === 'reserve') openSheet('schedule');
          else if (s.kind === 'courier') {
            // delivery: the first delivery class is chosen, the search asks where to; the car list then opens on the Delivery tab
            setVeh('courier_moto');
            openSheet('search');
          } else {
            if (s.kind === 'class') setVeh(s.class_id);
            openSheet('search');
          }
        },
      }))
    : demo;

  return (
    <ScrollView
      {...sheetScroll}
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      // the sheet takes the height of what is in it (see useRideLayout)
      onContentSizeChange={(w, h) => {
        sheetScroll.onContentSizeChange(w, h);
        if (Math.abs(usePhaseContent.getState().home - h) > 1) usePhaseContent.getState().set('home', Math.round(h));
      }}
      contentContainerStyle={{ paddingTop: 4, paddingHorizontal: 16, paddingBottom: bottomPad, gap: 16 }}>
      <FadeUp style={{ gap: 4, paddingHorizontal: 4 }}>
        <T w="b5" s={13.5} className="text-text-3">
          {greetingAt(now, first)}
        </T>
        <T w="d8" s={26} lh={1.05} ls={-0.03}>
          Where are we going?
        </T>
      </FadeUp>

      <FadeUp delay={70}>
        <Press
          onPress={() => openSheet('search')}
          scale={0.98}
          accessibilityRole="search"
          accessibilityLabel="Search destination"
          style={{
            height: 58,
            borderRadius: 18,
            backgroundColor: c.surface2,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingLeft: 18,
            paddingRight: 8,
          }}>
          <Icon name="search" size={24} />
          <T w="b6" s={17} className="text-text-2" numberOfLines={1} style={{ flex: 1 }}>
            Search destination
          </T>
          <Press
            onPress={() => openSheet('schedule')}
            scale={0.95}
            haptic="select"
            accessibilityRole="button"
            accessibilityLabel={`Pickup time: ${when ? when.short : 'Now'}`}
            style={{
              height: 42,
              paddingLeft: 12,
              paddingRight: 10,
              borderRadius: 21,
              backgroundColor: c.bg,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              boxShadow: '0px 1px 3px rgba(0,0,0,0.08)',
            }}>
            <Icon name="schedule" size={18} fill />
            <T w="b6" s={14} numberOfLines={1}>
              {when ? when.short : 'Now'}
            </T>
            <Icon name="expand_more" size={18} />
          </Press>
        </Press>
      </FadeUp>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -16, flexGrow: 0 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
        {SHORTCUTS.map((p, i) => (
          <FadeUp key={p.id} delay={130 + i * 50} duration={480}>
            <Press
              onPress={() => pickDest(p)}
              scale={0.96}
              accessibilityRole="button"
              accessibilityLabel={p.name}
              style={{
                height: 46,
                paddingLeft: 6,
                paddingRight: 16,
                borderRadius: 23,
                borderWidth: 1,
                borderColor: c.line,
                backgroundColor: c.bg,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={p.icon} size={19} />
              </View>
              <View style={{ gap: 1 }}>
                <T w="b6" s={14} numberOfLines={1}>
                  {p.name}
                </T>
                <T w="b5" s={11.5} className="text-text-3" numberOfLines={1}>
                  {tripMinutes(p.km) + ' min'}
                </T>
              </View>
            </Press>
          </FadeUp>
        ))}
      </ScrollView>

      <FadeUp delay={200} duration={480} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: 4, paddingHorizontal: 4 }}>
        <T w="d7" s={18} ls={-0.01}>
          Suggestions
        </T>
        <Press
          onPress={() => router.navigate('/(tabs)/services')}
          scale={0.96}
          haptic="select"
          accessibilityRole="button"
          accessibilityLabel="See all services"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 }}>
          <T w="b6" s={14}>
            See all
          </T>
          <Icon name="chevron_right" size={18} />
        </Press>
      </FadeUp>

      {/* closer to its "Suggestions" title than the sections' 16dp gap: 12dp, still room for a tile's tag ("Aksiya") over its top */}
      <View style={{ flexDirection: 'row', gap: 8, paddingTop: 4, marginTop: -8 }}>
        {sugg.map((s, i) => (
          <FadeUp key={s.label} delay={240 + i * 50} duration={480} style={{ flex: 1, minWidth: 0 }}>
            <Press
              onPress={s.go}
              scale={0.94}
              accessibilityRole="button"
              accessibilityLabel={s.label}
              style={{
                height: 88,
                borderRadius: 18,
                backgroundColor: c.surface2,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}>
              {s.tag ? (
                <View pointerEvents="none" style={{ position: 'absolute', top: -7, left: 0, right: 0, alignItems: 'center' }}>
                  <View style={{ height: 18, paddingHorizontal: 7, borderRadius: 9, backgroundColor: c.accent, justifyContent: 'center' }}>
                    <T w="b7" s={10} color={c.accentInk} numberOfLines={1}>
                      {s.tag}
                    </T>
                  </View>
                </View>
              ) : null}
              <Icon name={s.icon} size={30} />
              <T w="b6" s={12.5} numberOfLines={1}>
                {s.label}
              </T>
            </Press>
          </FadeUp>
        ))}
      </View>
    </ScrollView>
  );
}
