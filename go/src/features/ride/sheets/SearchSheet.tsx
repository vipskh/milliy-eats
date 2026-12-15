import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, TextInput, View, type TextInputInstance , Keyboard} from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { FadeUp } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { SheetDragArea, SheetHandle } from '@/components/sheet/Sheet';
import { useLayout } from '@/hooks/useLayout';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { PICKUP, PLACES, RECENT, type Place } from '@/data/places';
import { useSaved } from '@/lib/saved';
import { useAccount } from '@/store/account';
import { IconDisc, PlaceRow, SearchSection } from '@/features/ride/search/SearchRows';
import { titleCase } from '@/lib/format';
import { taxi, taxiOn } from '@/services/taxi';
import { useTx } from '@/i18n';
import { useRide } from '@/store/ride';
import { closeSheet, openSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const roadKm = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return Math.max(0.3, Math.round(6371 * 2 * Math.asin(Math.sqrt(h)) * 1.35 * 10) / 10);
};

/** Which field the search opens on: the destination, or the pickup when its row was tapped (read once, then back to the destination). */
export const searchStart: { field: 'dest' | 'pickup' } = { field: 'dest' };

/** No destination: the driver's taximeter counts the fare (distance and waiting) as the trip goes. */
const METER: Place = { id: 'meter', name: 'Taximeter ride', addr: 'No destination · pay by distance and waiting', km: 0, icon: 'speed' };

const AIRPORTS = PLACES.filter((p) => p.cat === 'Airports');
const RECENTS = RECENT.map((id) => PLACES.find((p) => p.id === id)).filter((p): p is Place => !!p);
const POPULAR = PLACES.filter((p) => p.cat === 'Popular');

/** The shape of the list, grey and breathing, until the list itself is there. */
function ListSkeleton() {
  const { c } = useTheme();
  const o = useSharedValue(0.55);
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 700 }), -1, true);
  }, [o]);
  const pulse = useAnimatedStyle(() => ({ opacity: o.value }));
  const bar = (w: number | string, h: number) => <View style={{ width: w as number, maxWidth: '100%', height: h, borderRadius: h / 2, backgroundColor: c.surface2 }} />;
  return (
    <Animated.View style={[{ flex: 1, paddingTop: 16 }, pulse]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 14 }}>
        {[120, 110, 100].map((w, i) => (
          <View key={i} style={{ width: w, height: 56, borderRadius: 28, backgroundColor: c.surface2 }} />
        ))}
      </View>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 68, paddingHorizontal: 20 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surface2 }} />
          <View style={{ flex: 1, gap: 8 }}>
            {bar(i % 2 ? '62%' : '78%', 14)}
            {bar(i % 2 ? '40%' : '52%', 11)}
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

/** Pill chip under the header (pickup time / rider). */
function HeaderChip({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Press
      onPress={onPress}
      scale={0.96}
      haptic="select"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ height: 38, paddingLeft: 12, paddingRight: 10, borderRadius: 19, backgroundColor: c.surface2, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Icon name={icon} size={17} fill />
      <T w="b6" s={13.5} numberOfLines={1}>
        {label}
      </T>
      <Icon name="expand_more" size={17} />
    </Press>
  );
}

/** Plan your ride (a sheet): pickup / stop / destination inputs, saved places, recents, airports and live search. */
export default function SearchSheet() {
  const router = useRouter();
  const { c } = useTheme();
  const when = useRide((s) => s.when);
  const stop = useRide((s) => s.stop);
  const stopQ = useRide((s) => s.stopQ);
  // what the fields hold when the search opens (as in Yandex Go): the destination already chosen and the pickup's address, as real text the
  // person can edit or delete (not a grey hint that cannot be). Left untouched it is not searched for: the lists below stay
  const [initDest] = useState(() => {
    const d = useRide.getState().dest;
    return taxiOn && d && d.id !== 'meter' && d.lat != null ? d.name : '';
  });
  const [initPickup] = useState(() => {
    const t = useRide.getState().pickup.text;
    return taxiOn && t && !['Current location', 'Selected place', 'Pickup', 'Pinned location'].includes(t) ? t : '';
  });
  const [query, setQuery] = useState(initDest);
  const [start] = useState(() => {
    const f = searchStart.field;
    searchStart.field = 'dest';
    return f;
  });
  const [field, setField] = useState<'dest' | 'stop' | 'pickup'>(start);
  const [pickupQ, setPickupQ] = useState(initPickup);
  const [destFocus, setDestFocus] = useState(false);
  const [pickupFocus, setPickupFocus] = useState(false);
  const tx = useTx();
  const saved = useSaved();
  const pickup = useRide((s) => s.pickup);
  // the taxi server's address search: what the geocoder finds for what is typed (after a short pause)
  const [remote, setRemote] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [listOn, setListOn] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);
  const pickupRef = useRef<TextInputInstance>(null);

  // the long list is built once the sheet has slid in; in the taxi the keyboard comes at once with the sheet (as in Yandex Go) with the
  // destination field ready to type in, not only when the person taps it again
  useEffect(() => {
    const l = setTimeout(() => setListOn(true), 540);
    const f = taxiOn ? setTimeout(() => (start === 'pickup' ? pickupRef : inputRef).current?.focus(), 120) : null;
    return () => {
      clearTimeout(l);
      if (f) clearTimeout(f);
    };
  }, []);

  const stopActive = stop && field === 'stop';
  const pickupActive = field === 'pickup';
  const typed = pickupActive ? pickupQ : stopActive ? stopQ : query;
  const untouched = pickupActive ? !!initPickup && pickupQ === initPickup : !stopActive && !!initDest && query === initDest;
  const q = untouched ? '' : typed.trim().toLowerCase();
  useEffect(() => {
    if (!taxiOn || q.length < 2) {
      setRemote([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    let off = false;
    const t = setTimeout(() => {
      taxi
        .geocode(typed.trim(), { lat: pickup.lat, lng: pickup.lng })
        .then(({ places }) => {
          if (!off) setRemote(places.map((g) => ({ id: g.id, name: g.name, addr: g.addr, km: roadKm(pickup, g), icon: 'location_on', lat: g.lat, lng: g.lng })));
        })
        .catch(() => !off && setRemote([]))
        .finally(() => !off && setSearching(false));
    }, 350);
    return () => {
      off = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const local = q ? PLACES.filter((p) => (p.name + ' ' + p.addr).toLowerCase().includes(q)) : PLACES;
  // the curated places first, then what the geocoder found (without the ones already listed)
  const results = taxiOn ? [...local, ...remote.filter((r) => !local.some((l) => l.lat != null && r.lat != null && Math.abs(l.lat - r.lat) < 0.0008 && Math.abs((l.lng ?? 0) - (r.lng ?? 0)) < 0.0008))] : local;
  const canUse = !taxiOn && q.length >= 4 && /\d/.test(q) && results.length === 0;
  const none = !!q && results.length === 0 && !searching && (taxiOn || !/\d/.test(q));

  // "Add a saved place" holds for this opening of the search only: closed without a place, the next search is an ordinary one again
  useEffect(() => () => useAccount.getState().setSaving(false), []);

  const go = (p: Place) => {
    // from "Saved places": the place is kept, not travelled to
    if (useAccount.getState().saving) {
      useAccount.getState().setSaving(false);
      if (p.lat != null && p.lng != null) {
        if (useAccount.getState().addSaved({ ...p, id: 'my' + Date.now(), icon: 'bookmark' })) toast('Saved', p.name, 'bookmark');
        else toast('Already saved', p.name, 'bookmark');
      } else toast('This place has no position', 'Pick another one', 'location_off');
      Keyboard.dismiss();
                    closeSheet();
      return;
    }
    // a place picked while typing the pickup is the pickup; the destination field is next
    if (pickupActive) {
      if (p.lat == null || p.lng == null) {
        toast('This place has no position', 'Pick another one', 'location_off');
        return;
      }
      useRide.getState().setPickup({ lat: p.lat, lng: p.lng, text: p.name, addr: p.addr }, { focus: true });
      setPickupQ('');
      if (useRide.getState().dest) {
        Keyboard.dismiss();
                    closeSheet();
        return;
      }
      setField('dest');
      setTimeout(() => inputRef.current?.focus(), 50);
      return;
    }
    // a place picked while typing the stop is the stop; the destination field is next
    if (stopActive) {
      useRide.getState().setStopPlace(p);
      useRide.getState().setStopQ(p.name);
      setField('dest');
      setTimeout(() => inputRef.current?.focus(), 50);
      return;
    }
    useRide.getState().pickDest(p);
    Keyboard.dismiss();
                    closeSheet();
    router.navigate('/(tabs)');
  };
  const pickTyped = () =>
    go({ id: 'custom', name: titleCase(query.trim()), addr: query.trim() + ', San Francisco, CA', km: 3.6, icon: 'location_on' });

  const inputStyle = {
    height: 42,
    paddingVertical: 0,
    borderRadius: 12,
    backgroundColor: c.bg,
    color: c.text1,
  } as const;

  const { height: winH } = useLayout();
  // the sheet stays put when the keyboard comes; the end of the list makes room for it, so every place can be scrolled above the keyboard
  const kb = useAnimatedKeyboard({ isStatusBarTranslucentAndroid: true, isNavigationBarTranslucentAndroid: true });
  const room = useAnimatedStyle(() => ({ height: kb.height.value }));
  return (
    <View style={{ height: Math.round(winH * 0.92) }}>
      <SheetDragArea>
        <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 4 }}>
          <SheetHandle />
        </View>
      </SheetDragArea>
      <View style={{ flexDirection: 'row', gap: 8, paddingTop: 14, paddingHorizontal: 16 }}>
        <HeaderChip icon="schedule" label={when ? when.short : 'Pickup now'} onPress={() => openSheet('schedule')} />
        <HeaderChip
          icon="person"
          label="For me"
          onPress={() => toast('Riding for someone else?', 'Pick a contact and we’ll text them trip details', 'person_add')}
        />
      </View>

      <View style={{ marginTop: 12, marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: 'row',
            gap: 12,
            paddingVertical: 10,
            paddingRight: 10,
            paddingLeft: 14,
            borderRadius: 20,
            backgroundColor: c.surface2,
            borderWidth: 2,
            borderColor: c.text1,
          }}>
          <View style={{ alignItems: 'center', justifyContent: 'space-between', paddingVertical: 17 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 3, borderColor: c.text1 }} />
            <View style={{ width: 2, flex: 1, minHeight: 12, backgroundColor: c.lineStrong, marginVertical: 3 }} />
            {stop ? (
              <>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.text3 }} />
                <View style={{ width: 2, flex: 1, minHeight: 12, backgroundColor: c.lineStrong, marginVertical: 3 }} />
              </>
            ) : null}
            <View style={{ width: 10, height: 10, backgroundColor: c.text1 }} />
          </View>

          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            <View style={{ height: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.bg, justifyContent: 'center' }}>
              <T w="b6" s={10.5} className="text-text-3" numberOfLines={1}>
                Pickup · current location
              </T>
              <TextInput
                ref={pickupRef}
                value={pickupQ}
                onChangeText={setPickupQ}
                placeholder={taxiOn ? pickup.addr || pickup.text || PICKUP.full : PICKUP.full}
                placeholderTextColor={c.text1}
                returnKeyType="search"
                autoCorrect={false}
                onFocus={() => {
                  setField('pickup');
                  setPickupFocus(true);
                }}
                onBlur={() => setPickupFocus(false)}
                accessibilityLabel="Pickup"
                style={[font('b6', 14), { color: c.text1, height: 22, paddingVertical: 0, paddingHorizontal: 0, paddingRight: pickupFocus && (!pickupQ || pickupQ === initPickup) ? 70 : 0 }]}
              />
              {pickupFocus && (!pickupQ || pickupQ === initPickup) ? (
                <Press
                  onPress={() => {
                    Keyboard.dismiss();
                    closeSheet();
                    router.push('/pick-dest?for=pickup' as never);
                  }}
                  scale={0.94}
                  haptic="select"
                  accessibilityRole="button"
                  accessibilityLabel="Set pickup on the map"
                  style={{ position: 'absolute', right: 6, top: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: c.surface3, alignItems: 'center', justifyContent: 'center' }}>
                  <T w="b6" s={13}>
                    Map
                  </T>
                </Press>
              ) : null}
            </View>

            {stop ? (
              <FadeUp duration={300} style={{ flexDirection: 'row', gap: 6 }}>
                <TextInput
                  value={stopQ}
                  onChangeText={(t) => {
                    useRide.getState().setStopQ(t);
                    // typing again means a different place
                    if (useRide.getState().stopPlace) useRide.getState().setStopPlace(null);
                  }}
                  placeholder={tx('Add a stop')}
                  placeholderTextColor={c.text3}
                  returnKeyType="next"
                  onSubmitEditing={() => inputRef.current?.focus()}
                  onFocus={() => setField('stop')}
                  accessibilityLabel="Stop"
                  style={[inputStyle, font('b5', 15), { flex: 1, minWidth: 0, paddingHorizontal: 12 }]}
                />
                <Press
                  onPress={() => useRide.getState().toggleStop()}
                  scale={0.92}
                  accessibilityRole="button"
                  accessibilityLabel="Remove stop"
                  style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" size={18} />
                </Press>
              </FadeUp>
            ) : null}

            <View>
              <TextInput
                ref={inputRef}
                value={query}
                onChangeText={setQuery}
                placeholder={tx(taxiOn ? 'Where to? Address or place' : 'Where to? Address, place or ZIP')}
                placeholderTextColor={c.text3}
                returnKeyType="search"
                autoCorrect={false}
                onFocus={() => {
                  setField('dest');
                  setDestFocus(true);
                }}
                onBlur={() => setDestFocus(false)}
                accessibilityLabel="Destination"
                onSubmitEditing={() => {
                  if (results.length && q) go(results[0]);
                  else if (canUse) pickTyped();
                }}
                style={[inputStyle, font('b6', 15), { paddingLeft: 12, paddingRight: q || !destFocus ? 38 : 76 }]}
              />
              {q ? (
                <Press
                  onPress={() => setQuery('')}
                  scale={0.9}
                  haptic="select"
                  accessibilityRole="button"
                  accessibilityLabel="Clear"
                  style={{ position: 'absolute', right: 7, top: 9, width: 24, height: 24, borderRadius: 12, backgroundColor: c.surface3, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" size={15} />
                </Press>
              ) : destFocus ? (
                <Press
                  onPress={() => {
                    if (!taxiOn) return go(PLACES[4]);
                    // saving a place: the spot on the map is saved, not travelled to
                    const saving = useAccount.getState().saving;
                    Keyboard.dismiss();
                    closeSheet();
                    router.push((saving ? '/pick-dest?for=save' : '/pick-dest') as never);
                  }}
                  scale={0.94}
                  haptic="select"
                  accessibilityRole="button"
                  accessibilityLabel="Set location on map"
                  style={{ position: 'absolute', right: 6, top: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: c.surface3, alignItems: 'center', justifyContent: 'center' }}>
                  <T w="b6" s={13}>
                    Map
                  </T>
                </Press>
              ) : null}
            </View>
          </View>
        </View>
      </View>

      {listOn ? (
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: 6, paddingBottom: 34 }}>
        <FadeUp duration={200}>
          {!q ? (
            <>
              {pickupActive && taxiOn ? (
                <Press
                  onPress={() => {
                    void useRide.getState().locate();
                    // with a destination chosen the ride sheet goes on, so this one closes; without one the destination is next
                    if (useRide.getState().dest) {
                      Keyboard.dismiss();
                    closeSheet();
                      return;
                    }
                    setField('dest');
                    setPickupQ('');
                    setTimeout(() => inputRef.current?.focus(), 50);
                  }}
                  scale={1}
                  activeBg={c.surface2}
                  haptic="select"
                  accessibilityRole="button"
                  accessibilityLabel="Use my location"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 8, paddingHorizontal: 20, marginTop: 8 }}>
                  <IconDisc icon="my_location" fill />
                  <T w="b6" s={15} style={{ flex: 1 }}>
                    Use my location
                  </T>
                </Press>
              ) : null}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 8, paddingTop: 10, paddingHorizontal: 16, paddingBottom: 2 }}>
                {saved.map((p) => (
                  <Press
                    key={p.id}
                    onPress={() => go(p)}
                    scale={0.96}
                    accessibilityRole="button"
                    accessibilityLabel={`${p.name}, ${p.addr}`}
                    style={{
                      height: 56,
                      paddingLeft: 8,
                      paddingRight: 16,
                      borderRadius: 28,
                      borderWidth: 1,
                      borderColor: c.line,
                      backgroundColor: c.bg,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                    }}>
                    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name={p.icon} size={20} fill color={c.invInk} />
                    </View>
                    <View style={{ gap: 1 }}>
                      <T w="b7" s={14}>
                        {p.name}
                      </T>
                      <T w="b5" s={11.5} className="text-text-3" numberOfLines={1}>
                        {p.addr.split(',')[0]}
                      </T>
                    </View>
                  </Press>
                ))}
                <Press
                  onPress={() => {
                    Keyboard.dismiss();
                    closeSheet();
                    router.push('/places');
                  }}
                  scale={0.96}
                  accessibilityRole="button"
                  accessibilityLabel="Add place"
                  style={{
                    height: 56,
                    paddingHorizontal: 16,
                    borderRadius: 28,
                    borderWidth: 1,
                    borderStyle: 'dashed',
                    borderColor: c.lineStrong,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                  }}>
                  <Icon name="add" size={19} />
                  <T w="b6" s={13.5}>
                    Add place
                  </T>
                </Press>
              </ScrollView>

              {taxiOn ? <PlaceRow place={METER} q="" onPress={() => go(METER)} /> : null}
              <SearchSection>Recent</SearchSection>
              {RECENTS.map((p) => (
                <PlaceRow key={p.id} place={p} q="" icon="history" onPress={() => go(p)} />
              ))}
              <SearchSection>Airports</SearchSection>
              {AIRPORTS.map((p) => (
                <PlaceRow key={p.id} place={p} q="" onPress={() => go(p)} />
              ))}
              <SearchSection>Popular around Tashkent</SearchSection>
              {POPULAR.map((p) => (
                <PlaceRow key={p.id} place={p} q="" onPress={() => go(p)} />
              ))}
            </>
          ) : (
            <>
              {results.length ? (
                <T w="b6" s={12.5} className="text-text-3" style={{ paddingTop: 12, paddingHorizontal: 20, paddingBottom: 4 }}>
                  {results.length + (results.length === 1 ? ' place' : ' places') + ' match “' + query.trim() + '”' + (searching ? ' · searching…' : '')}
                </T>
              ) : null}
              {results.slice(0, 12).map((p) => (
                <PlaceRow key={p.id} place={p} q={q} onPress={() => go(p)} animate />
              ))}
              {canUse ? (
                <Press
                  onPress={pickTyped}
                  scale={1}
                  activeBg={c.surface2}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${titleCase(query.trim())}, San Francisco`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 8, paddingHorizontal: 20 }}>
                  <IconDisc icon="location_on" inverted fill />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T w="b7" s={15} numberOfLines={1}>
                      {titleCase(query.trim())}
                    </T>
                    <T w="b5" s={12.5} className="text-text-3">
                      San Francisco, CA · use this address
                    </T>
                  </View>
                </Press>
              ) : null}
              {none ? (
                <FadeUp duration={300} style={{ margin: 20, paddingVertical: 28, paddingHorizontal: 20, borderRadius: 22, backgroundColor: c.surface2, alignItems: 'center', gap: 8 }}>
                  <Icon name="wrong_location" size={40} weight={300} />
                  <T w="d8" s={17} center>
                    No matching places
                  </T>
                  <T w="b5" s={13} lh={1.45} className="text-text-3" center>
                    {taxiOn ? 'Try a street name, a venue or a landmark.' : 'Try a street number and name, a venue, or a ZIP code like 94110.'}
                  </T>
                </FadeUp>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 16 }}>
                <Icon name="public" size={14} color={c.text3} />
                <T w="b5" s={11.5} className="text-text-3">
                  {taxiOn ? 'Addresses in Uzbekistan' : 'Addresses in the United States'}
                </T>
              </View>
            </>
          )}
        </FadeUp>
        <Animated.View style={room} />
      </ScrollView>
      ) : (
        <ListSkeleton />
      )}
    </View>
  );
}
