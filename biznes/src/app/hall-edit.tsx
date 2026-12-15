import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { Field } from '@/features/account/ui';
import { grouped } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { photoUrl, taxi, TaxiError, type Hall, type HallInput, type Photo } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useOwner } from '@/store/owner';
import { usePlace } from '@/store/place';
import { confirmSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const MAX_PHOTOS = 10;
const digits = (s: string) => s.replace(/\D/g, '');
/** "998901234567" -> "901234567" (the field shows the number after +998). */
const national = (p: string) => (p.startsWith('998') ? p.slice(3) : p);
/** What is typed into a time field, as "hh:mm": "1000" -> "10:00", "9" -> "9". */
const asTime = (s: string) => {
  const d = digits(s).slice(0, 4);
  return d.length > 2 ? d.slice(0, 2) + ':' + d.slice(2) : d;
};
const goodTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
/** "10:00 – 23:00" -> ["10:00", "23:00"]. */
const splitHours = (h: string) => {
  const m = h.match(/(\d{1,2}:\d{2}).*?(\d{1,2}:\d{2})/);
  return m ? [m[1].padStart(5, '0'), m[2].padStart(5, '0')] : ['', ''];
};

/**
 * A new hall, or one of the owner's halls: pictures, the hall (name, guests, price, hours), region and district, address and the place on
 * the map, phones, what the price includes (the listed ones and his own words), about.
 */
export default function HallEditScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const lang = useApp((s) => s.lang);
  const { id, section } = useLocalSearchParams<{ id?: string; section?: string }>();
  const me = useOwner((s) => s.me);
  const old = me?.halls.find((h) => String(h.id) === id) ?? null;
  // a studio (photo and video, wedding services): its group, what it does and its price list instead of guests, a price and what it includes
  const studio = (old ? old.section : section) === 'studio';
  const ids = (me?.services ?? []).map((s) => s.id);
  const [f, setF] = useState(() => {
    const [open, close] = splitHours(old?.hours ?? '');
    return {
      name: old?.name ?? '',
      region: old?.region ?? '',
      district: old?.district ?? '',
      address: old?.address ?? '',
      landmark: old?.landmark ?? '',
      lat: old?.lat ?? null,
      lng: old?.lng ?? null,
      phone: national(old?.phone ?? ''),
      phone2: national(old?.phone2 ?? ''),
      capacity: old ? String(old.capacity) : '',
      price: old ? String(old.price) : '',
      open,
      close,
      about: old?.about ?? '',
      services: old?.services ?? [],
      enabled: old?.enabled ?? true,
      category: old?.category ?? '',
      subcats: old?.subcats ?? (old?.subcat ? old.subcat.split(',') : []),
      // the rows as typed (the price as digits)
      prices: (old?.price_list?.length ? old.price_list : [{ name: '', price: NaN }]).map((x) => ({ name: x.name, price: Number.isFinite(x.price) ? String(x.price) : '' })),
    };
  });
  // pictures: the hall's (on the server), or for a new hall the ones picked, sent once it is saved
  const [photos, setPhotos] = useState<Photo[]>(old?.photos ?? []);
  const [local, setLocal] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // "+ Other": a field for the owner's own word
  const [adding, setAdding] = useState(false);
  const [word, setWord] = useState('');
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const region = me?.regions.find((r) => r.name === f.region);
  const hoursOk = (!f.open && !f.close) || (goodTime(f.open) && goodTime(f.close));
  const group = me?.studio_cats.find((g) => g.id === f.category);
  const goodPrices = f.prices.filter((x) => x.name.trim().length >= 2 && x.price !== '');
  const ok =
    f.name.trim().length >= 2 && !!region && region.places.includes(f.district) && digits(f.phone).length === 9 && hoursOk &&
    (studio ? !!group && f.subcats.length > 0 && f.subcats.every((s) => group.subs.some((x) => x.id === s)) && goodPrices.length > 0 : Number(f.capacity) > 0 && f.price !== '');
  const setPrice = (i: number, k: 'name' | 'price', v: string) => setF((s) => ({ ...s, prices: s.prices.map((x, j) => (j === i ? { ...x, [k]: v } : x)) }));

  // back from the map screen with a place
  useFocusEffect(
    useCallback(() => {
      const p = usePlace.getState().picked;
      if (!p) return;
      setF((s) => ({ ...s, lat: p.lat, lng: p.lng }));
      usePlace.getState().pick(null);
    }, []),
  );

  const fail = (e: unknown) => toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
  const changed = (h: Hall) => useOwner.getState().putHall(h);

  const pick = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [4, 3], quality: 0.6 });
      const uri = res.canceled ? null : res.assets[0]?.uri;
      if (!uri) return;
      if (!old) return setLocal((l) => [...l, uri].slice(0, MAX_PHOTOS));
      setBusy(true);
      const r = await taxi.addPhoto(old.id, uri);
      setPhotos(r.photos);
      changed({ ...old, photos: r.photos });
    } catch (e) {
      if (e instanceof TaxiError) fail(e);
    } finally {
      setBusy(false);
    }
  };

  /** Tapping a picture makes it the first (the cover); its × deletes it. */
  const first = async (p: Photo) => {
    if (!old || busy) return;
    try {
      const r = await taxi.orderPhotos(old.id, [p.id, ...photos.filter((x) => x.id !== p.id).map((x) => x.id)]);
      setPhotos(r.photos);
      changed({ ...old, photos: r.photos });
    } catch (e) {
      fail(e);
    }
  };
  const drop = async (p: Photo) => {
    if (!old || busy) return;
    try {
      const r = await taxi.deletePhoto(old.id, p.id);
      setPhotos(r.photos);
      changed({ ...old, photos: r.photos });
    } catch (e) {
      fail(e);
    }
  };

  const openMap = () => {
    const ctr = region?.center ?? [69.2797, 41.3111];
    router.push({
      pathname: '/pick-place',
      params: f.lat != null && f.lng != null ? { lat: String(f.lat), lng: String(f.lng) } : { clat: String(ctr[1]), clng: String(ctr[0]) },
    });
  };

  const addWord = () => {
    const w = word.trim().slice(0, 40);
    if (w.length >= 2 && !f.services.includes(w)) set('services', [...f.services, w]);
    setWord('');
    setAdding(false);
  };

  const save = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const body: HallInput = {
      name: f.name.trim(),
      region: f.region,
      district: f.district,
      address: f.address.trim(),
      landmark: f.landmark.trim(),
      lat: f.lat,
      lng: f.lng,
      phone: '998' + digits(f.phone),
      phone2: digits(f.phone2) ? '998' + digits(f.phone2) : '',
      capacity: studio ? 0 : Number(digits(f.capacity)),
      price: studio ? 0 : Number(digits(f.price)),
      hours: f.open && f.close ? f.open + ' – ' + f.close : '',
      about: f.about.trim(),
      services: studio ? [] : f.services,
      ...(studio ? { section: 'studio' as const, category: f.category, subcats: f.subcats, price_list: goodPrices.map((x) => ({ name: x.name.trim(), price: Number(digits(x.price)) })) } : {}),
      ...(old ? { enabled: f.enabled } : {}),
    };
    try {
      let { hall } = old ? await taxi.saveHall(old.id, body) : await taxi.addHall(body);
      for (const uri of local) {
        try {
          hall = { ...hall, photos: (await taxi.addPhoto(hall.id, uri)).photos };
        } catch {
          // a picture that did not go stays out; it can be added again
        }
      }
      changed(hall);
      toast(old ? t('saved') : t('hallAdded'), hall.name, 'check_circle');
      router.back();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (!old) return;
    confirmSheet({
      icon: 'delete',
      title: t('deleteHall') + '?',
      sub: old.name + '. ' + t('deleteHallSub'),
      ok: t('deleteHall'),
      keep: t('keep'),
      danger: true,
      onOk: async () => {
        try {
          const r = await taxi.deleteHall(old.id);
          if (r.hidden) {
            changed({ ...old, enabled: false, status: 'hidden' });
            toast(t('hallHiddenNow'), old.name, 'visibility_off');
          } else {
            useOwner.getState().dropHall(old.id);
            toast(t('hallDeleted'), old.name, 'delete');
          }
          router.back();
        } catch (e) {
          fail(e);
        }
      },
    });
  };

  const tile = { width: 96, height: 96, borderRadius: 16, overflow: 'hidden' as const, backgroundColor: c.surface2 };
  const own = f.services.filter((s) => !ids.includes(s));

  return (
    <Screen
      keyboard
      header={<ScreenHeader title={studio ? (old ? t('editStudio') : t('newStudio')) : old ? t('editHall') : t('newHall')} />}
      footer={
        <BottomBar>
          <Button title={t('save')} onPress={save} radius={16} fontSize={16.5} disabled={busy} dim={!ok} />
        </BottomBar>
      }>
      <SectionLabel>{t('photos')}</SectionLabel>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 20 }}>
        {photos.map((p, i) => (
          <Press key={p.id} onPress={() => void first(p)} scale={0.95} accessibilityRole="button" accessibilityLabel={t('photos') + ' ' + (i + 1)} style={[tile, i === 0 ? { borderWidth: 2, borderColor: c.accent } : null]}>
            <Image source={{ uri: photoUrl(p.url) }} contentFit="cover" style={{ flex: 1 }} />
            <Press onPress={() => void drop(p)} scale={0.9} accessibilityRole="button" accessibilityLabel="×" style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={16} color={c.invInk} />
            </Press>
          </Press>
        ))}
        {local.map((uri, i) => (
          <View key={uri} style={[tile, photos.length + i === 0 ? { borderWidth: 2, borderColor: c.accent } : null]}>
            <Image source={{ uri }} contentFit="cover" style={{ flex: 1 }} />
            <Press onPress={() => setLocal((l) => l.filter((x) => x !== uri))} scale={0.9} accessibilityRole="button" accessibilityLabel="×" style={{ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={16} color={c.invInk} />
            </Press>
          </View>
        ))}
        {photos.length + local.length < MAX_PHOTOS ? (
          <Press onPress={() => void pick()} disabled={busy} scale={0.95} accessibilityRole="button" accessibilityLabel={t('addPhoto')} style={[tile, { alignItems: 'center', justifyContent: 'center', gap: 4 }]}>
            <Icon name="photo_camera" size={24} />
            <T w="b6" s={12.5}>
              {t('addPhoto')}
            </T>
          </Press>
        ) : null}
      </ScrollView>
      <T w="b5" s={12.5} lh={1.4} className="text-text-3" style={{ paddingHorizontal: 4 }}>
        {t('photosSub')}
      </T>

      <SectionLabel>{studio ? t('studioSec') : t('hallSec')}</SectionLabel>
      <ListGroup>
        <Field label={t('fName')} value={f.name} onChangeText={(v) => set('name', v)} placeholder={studio ? 'Lens Studio' : 'Registon Saroyi'} autoCapitalize="words" maxLength={80} />
        {studio ? null : (
          <View style={{ flexDirection: 'row', gap: 1 }}>
            <Field label={t('fCapacity')} value={grouped(f.capacity)} onChangeText={(v) => set('capacity', digits(v).slice(0, 5))} placeholder="300" keyboardType="number-pad" style={{ flex: 1 }} />
            <Field label={t('fPrice')} value={grouped(f.price)} onChangeText={(v) => set('price', digits(v).slice(0, 11))} placeholder="20 000 000" keyboardType="number-pad" style={{ flex: 1.4 }} />
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: 1 }}>
          <Field label={t('fOpen')} value={f.open} onChangeText={(v) => set('open', asTime(v))} placeholder="10:00" keyboardType="number-pad" maxLength={5} style={{ flex: 1 }} />
          <Field label={t('fClose')} value={f.close} onChangeText={(v) => set('close', asTime(v))} placeholder="23:00" keyboardType="number-pad" maxLength={5} style={{ flex: 1 }} />
        </View>
      </ListGroup>

      {studio ? (
        <>
          <SectionLabel>{t('fCategory')}</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(me?.studio_cats ?? []).map((g) => (
              <Chip key={g.id} label={g.label[lang] || g.label.uz} on={f.category === g.id} onPress={() => setF((s) => ({ ...s, category: g.id, subcats: s.category === g.id ? s.subcats : [] }))} />
            ))}
          </View>
          {group ? (
            <>
              <SectionLabel>{t('fSubcat')}</SectionLabel>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {group.subs.map((x) => (
                  <Chip key={x.id} label={x.label[lang] || x.label.uz} on={f.subcats.includes(x.id)} icon={f.subcats.includes(x.id) ? 'check' : undefined} onPress={() => set('subcats', f.subcats.includes(x.id) ? f.subcats.filter((y) => y !== x.id) : [...f.subcats, x.id])} />
                ))}
              </View>
            </>
          ) : null}

          <SectionLabel>{t('priceList')}</SectionLabel>
          {f.prices.map((p, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <ListGroup style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', gap: 1 }}>
                  <Field label={t('fItemName')} value={p.name} onChangeText={(v) => setPrice(i, 'name', v)} placeholder="To‘y fotosessiyasi" maxLength={60} style={{ flex: 1.5 }} />
                  <Field label={t('fItemPrice')} value={grouped(p.price)} onChangeText={(v) => setPrice(i, 'price', digits(v).slice(0, 11))} placeholder="2 000 000" keyboardType="number-pad" style={{ flex: 1 }} />
                </View>
              </ListGroup>
              {f.prices.length > 1 ? (
                <Press onPress={() => setF((s) => ({ ...s, prices: s.prices.filter((_, j) => j !== i) }))} scale={0.9} accessibilityRole="button" accessibilityLabel="×" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" size={18} />
                </Press>
              ) : null}
            </View>
          ))}
          {f.prices.length < 20 ? <Chip label={'+ ' + t('addPriceRow')} on={false} onPress={() => setF((s) => ({ ...s, prices: [...s.prices, { name: '', price: '' }] }))} /> : null}
          <T w="b5" s={12.5} lh={1.4} className="text-text-3" style={{ paddingHorizontal: 4 }}>
            {t('priceListSub')}
          </T>
        </>
      ) : null}

      <SectionLabel>{t('fRegion')}</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(me?.regions ?? []).map((r) => (
          <Chip key={r.name} label={r.name} on={f.region === r.name} onPress={() => setF((s) => ({ ...s, region: r.name, district: s.region === r.name ? s.district : '' }))} />
        ))}
      </View>

      {region ? (
        <>
          <SectionLabel>{t('fDistrict')}</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {region.places.map((d) => (
              <Chip key={d} label={d} on={f.district === d} onPress={() => set('district', d)} />
            ))}
          </View>
        </>
      ) : null}

      <SectionLabel>{t('fAddress')}</SectionLabel>
      <ListGroup>
        <Field label={t('fAddress')} value={f.address} onChangeText={(v) => set('address', v)} placeholder="Bunyodkor ko‘chasi 5" maxLength={160} />
        <Field label={t('fLandmark')} value={f.landmark} onChangeText={(v) => set('landmark', v)} placeholder="Metro yonida" maxLength={120} />
        <ListRow icon="location_on" title={t('location')} sub={f.lat != null ? t('locationSet') + ' · ' + f.lat.toFixed(5) + ', ' + (f.lng ?? 0).toFixed(5) : t('locationNone')} onPress={openMap} />
      </ListGroup>

      <SectionLabel>{t('contacts')}</SectionLabel>
      <ListGroup>
        <View style={{ flexDirection: 'row', gap: 1 }}>
          <Field label={t('fPhone') + ' +998'} value={f.phone} onChangeText={(v) => set('phone', digits(v).slice(0, 9))} placeholder="901234567" keyboardType="phone-pad" style={{ flex: 1 }} />
          <Field label={t('fPhone2') + ' +998'} value={f.phone2} onChangeText={(v) => set('phone2', digits(v).slice(0, 9))} placeholder="—" keyboardType="phone-pad" style={{ flex: 1 }} />
        </View>
      </ListGroup>

      {studio ? null : (
      <>
      <SectionLabel>{t('included')}</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(me?.services ?? []).map((s) => {
          const on = f.services.includes(s.id);
          return <Chip key={s.id} label={s.label[lang] || s.label.uz} on={on} icon={on ? 'check' : undefined} onPress={() => set('services', on ? f.services.filter((x) => x !== s.id) : [...f.services, s.id])} />;
        })}
        {/* the owner's own words: on, tapping one takes it off */}
        {own.map((w) => (
          <Chip key={w} label={w} on icon="close" onPress={() => set('services', f.services.filter((x) => x !== w))} />
        ))}
        {!adding ? <Chip label={'+ ' + t('other')} on={false} onPress={() => setAdding(true)} /> : null}
      </View>
      {adding ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <ListGroup style={{ flex: 1 }}>
            <Field label={t('other')} value={word} onChangeText={setWord} placeholder={t('otherPh')} autoFocus maxLength={40} returnKeyType="done" onSubmitEditing={addWord} />
          </ListGroup>
          <Button title={t('addIt')} onPress={addWord} height={52} radius={16} fontSize={15} dim={word.trim().length < 2} style={{ paddingHorizontal: 16 }} />
        </View>
      ) : null}
      </>
      )}

      <SectionLabel>{t('fAbout')}</SectionLabel>
      <ListGroup>
        <Field label={t('fAbout')} value={f.about} onChangeText={(v) => set('about', v)} placeholder={t('aboutPh')} multiline maxLength={800} size={15} />
      </ListGroup>

      {old ? (
        <>
          <ListGroup>
            <ListRow icon={f.enabled ? 'visibility' : 'visibility_off'} title={t('shown')} sub={t('shownSub')} trailing={{ toggle: f.enabled }} onPress={() => set('enabled', !f.enabled)} />
          </ListGroup>
          <Press
            onPress={remove}
            scale={0.98}
            haptic="medium"
            accessibilityRole="button"
            accessibilityLabel={t('deleteHall')}
            style={{ height: 52, borderRadius: 16, backgroundColor: c.errSoft, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Icon name="delete" size={20} color={c.err} />
            <T w="b7" s={15} color={c.err}>
              {t('deleteHall')}
            </T>
          </Press>
        </>
      ) : null}
    </Screen>
  );
}
