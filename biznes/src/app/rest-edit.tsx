import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { Field } from '@/features/account/ui';
import { grouped } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError, type EatsRestInput } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useEats } from '@/store/eats';
import { usePlace } from '@/store/place';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const digits = (s: string) => s.replace(/\D/g, '');
/** "998901234567" -> "901234567" (the field shows the number after +998). */
const national = (p: string) => (p.startsWith('998') ? p.slice(3) : p);
/** What is typed into a time field, as "hh:mm": "1000" -> "10:00". */
const asTime = (s: string) => {
  const d = digits(s).slice(0, 4);
  return d.length > 2 ? d.slice(0, 2) + ':' + d.slice(2) : d;
};
const goodTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s) || s === '24:00';
const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const fromMin = (m: number) =>
  String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

/**
 * Applying to open a restaurant, or its details (laid out like the hall form): the cover and the logo, the restaurant (name, cuisine,
 * hours, cooking and delivery time, the minimum order, the price level), the address with its place on the map, and the phone.
 * A new one goes to the admin; a returned one goes back to him once it is saved.
 */
export default function RestaurantEditScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const lang = useApp((s) => s.lang);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const old = useEats((s) => s.rests.find((r) => String(r.id) === id)) ?? null;
  const cuisines = useEats((s) => s.cuisines);
  const [f, setF] = useState(() => ({
    name: old?.name ?? '',
    phone: national(old?.phone ?? ''),
    address: old?.address ?? '',
    lat: old?.lat ?? null,
    lng: old?.lng ?? null,
    open: old ? fromMin(old.opens_min) : '10:00',
    close: old ? fromMin(old.closes_min) : '23:00',
    tmin: old ? String(old.time_min) : '25',
    tmax: old ? String(old.time_max) : '40',
    minOrder: old ? String(old.min_order) : '',
    level: old?.price_level ?? 2,
    cuisines: old?.cuisines ?? ([] as string[]),
    halal: !!old?.halal,
    pickup: !!old?.pickup,
  }));
  // pictures: on the server for a restaurant that exists, otherwise picked now and sent once it is created
  const [cover, setCover] = useState<string>(old?.image ?? '');
  const [logo, setLogo] = useState<string>(old?.logo ?? '');
  const [local, setLocal] = useState<{ cover?: string; logo?: string }>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  const timesOk =
    goodTime(f.open) &&
    goodTime(f.close) &&
    Number(f.tmin) >= 5 &&
    Number(f.tmax) >= Number(f.tmin) &&
    Number(f.tmax) <= 240;
  const ok =
    f.name.trim().length >= 2 &&
    f.address.trim().length >= 3 &&
    f.lat != null &&
    digits(f.phone).length === 9 &&
    timesOk &&
    f.cuisines.length > 0;

  // back from the map screen with a place
  useFocusEffect(
    useCallback(() => {
      const p = usePlace.getState().picked;
      if (!p) return;
      setF((s) => ({ ...s, lat: p.lat, lng: p.lng }));
      usePlace.getState().pick(null);
    }, []),
  );

  const fail = (e: unknown) =>
    toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');

  const pick = async (which: 'cover' | 'logo') => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: which === 'logo' ? [1, 1] : [16, 9],
        quality: 0.6,
      });
      const uri = res.canceled ? null : res.assets[0]?.uri;
      if (!uri) return;
      if (!old) return setLocal((l) => ({ ...l, [which]: uri }));
      setBusy(true);
      const r = await taxi.eatsPhoto({ restaurant: old.id, for: which }, uri);
      if (which === 'cover') setCover(r.url);
      else setLogo(r.url);
      void useEats.getState().load();
    } catch (e) {
      if (e instanceof TaxiError) fail(e);
    } finally {
      setBusy(false);
    }
  };

  const openMap = () =>
    router.push({
      pathname: '/pick-place',
      params:
        f.lat != null && f.lng != null
          ? { lat: String(f.lat), lng: String(f.lng) }
          : { clat: '41.3111', clng: '69.2797' },
    });

  const save = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const body: EatsRestInput = {
      name: f.name.trim(),
      phone: '998' + digits(f.phone),
      address: f.address.trim(),
      lat: f.lat ?? undefined,
      lng: f.lng ?? undefined,
      opens_min: toMin(f.open),
      closes_min: f.close === '24:00' ? 1440 : toMin(f.close),
      time_min: Number(f.tmin),
      time_max: Number(f.tmax),
      min_order: Number(digits(f.minOrder) || '0'),
      price_level: f.level,
      cuisines: f.cuisines,
      halal: f.halal,
      pickup: f.pickup,
    };
    try {
      if (old) {
        await taxi.eatsSaveRest(old.id, body);
        toast(old.review === 'rejected' ? t('rApplied') : t('saved'), body.name, 'check_circle');
      } else {
        const { id: rid } = await taxi.eatsApply(body);
        for (const which of ['cover', 'logo'] as const) {
          const uri = local[which];
          if (!uri) continue;
          try {
            await taxi.eatsPhoto({ restaurant: rid, for: which }, uri);
          } catch {
            // a picture that did not go can be added again from the details
          }
        }
        toast(t('rApplied'), t('rPendingSub'), 'check_circle');
      }
      await useEats.getState().load();
      router.back();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const coverUri = local.cover ?? cover;
  const logoUri = local.logo ?? logo;

  return (
    <Screen
      keyboard
      header={<ScreenHeader title={old ? t('rEditTitle') : t('rNewTitle')} />}
      footer={
        <BottomBar>
          <Button
            title={old ? t('save') : t('rApply')}
            onPress={save}
            radius={16}
            fontSize={16.5}
            disabled={busy}
            dim={!ok}
          />
        </BottomBar>
      }
    >
      {old?.review === 'rejected' ? (
        <View style={{ padding: 14, borderRadius: 16, backgroundColor: c.errSoft, gap: 4 }}>
          <T w="b7" s={14.5} color={c.err}>
            {t('rRejected')}
          </T>
          {old.review_note ? (
            <T w="b5" s={13.5} lh={1.4} color={c.err}>
              {old.review_note}
            </T>
          ) : null}
          <T w="b5" s={12.5} color={c.err}>
            {t('rRejectedSub')}
          </T>
        </View>
      ) : null}

      <SectionLabel>{t('photos')}</SectionLabel>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Press
          onPress={() => void pick('cover')}
          disabled={busy}
          scale={0.97}
          accessibilityRole="button"
          accessibilityLabel={t('rCover')}
          style={{
            flex: 1,
            height: 110,
            borderRadius: 16,
            overflow: 'hidden',
            backgroundColor: c.surface2,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
          }}
        >
          {coverUri ? (
            <Image
              source={{ uri: coverUri }}
              contentFit="cover"
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            />
          ) : null}
          {coverUri ? null : <Icon name="photo_camera" size={24} />}
          <View
            style={{
              position: 'absolute',
              left: 8,
              bottom: 8,
              paddingHorizontal: 8,
              height: 24,
              borderRadius: 12,
              backgroundColor: c.inv,
              justifyContent: 'center',
            }}
          >
            <T w="b6" s={12} color={c.invInk}>
              {t('rCover')}
            </T>
          </View>
        </Press>
        <Press
          onPress={() => void pick('logo')}
          disabled={busy}
          scale={0.97}
          accessibilityRole="button"
          accessibilityLabel={t('rLogo')}
          style={{
            width: 110,
            height: 110,
            borderRadius: 16,
            overflow: 'hidden',
            backgroundColor: c.surface2,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {logoUri ? (
            <Image
              source={{ uri: logoUri }}
              contentFit="cover"
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            />
          ) : (
            <Icon name="storefront" size={24} />
          )}
          <View
            style={{
              position: 'absolute',
              left: 8,
              bottom: 8,
              paddingHorizontal: 8,
              height: 24,
              borderRadius: 12,
              backgroundColor: c.inv,
              justifyContent: 'center',
            }}
          >
            <T w="b6" s={12} color={c.invInk}>
              {t('rLogo')}
            </T>
          </View>
        </Press>
      </View>
      <T w="b5" s={12.5} lh={1.4} className="text-text-3" style={{ paddingHorizontal: 4 }}>
        {t('rPhotosSub')}
      </T>

      <SectionLabel>{t('tabRestaurant')}</SectionLabel>
      <ListGroup>
        <Field
          label={t('fName')}
          value={f.name}
          onChangeText={(v) => set('name', v)}
          placeholder="Navat Oshxona"
          autoCapitalize="words"
          maxLength={80}
        />
        <View style={{ flexDirection: 'row', gap: 1 }}>
          <Field
            label={t('fOpen')}
            value={f.open}
            onChangeText={(v) => set('open', asTime(v))}
            placeholder="10:00"
            keyboardType="number-pad"
            maxLength={5}
            style={{ flex: 1 }}
          />
          <Field
            label={t('fClose')}
            value={f.close}
            onChangeText={(v) => set('close', asTime(v))}
            placeholder="23:00"
            keyboardType="number-pad"
            maxLength={5}
            style={{ flex: 1 }}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 1 }}>
          <Field
            label={t('fDelivery') + ' · ' + t('fFrom')}
            value={f.tmin}
            onChangeText={(v) => set('tmin', digits(v).slice(0, 3))}
            placeholder="25"
            keyboardType="number-pad"
            style={{ flex: 1 }}
          />
          <Field
            label={t('fTo')}
            value={f.tmax}
            onChangeText={(v) => set('tmax', digits(v).slice(0, 3))}
            placeholder="40"
            keyboardType="number-pad"
            style={{ flex: 0.6 }}
          />
        </View>
        <Field
          label={t('fMinOrder')}
          value={grouped(f.minOrder)}
          onChangeText={(v) => set('minOrder', digits(v).slice(0, 8))}
          placeholder="0"
          keyboardType="number-pad"
        />
      </ListGroup>

      <SectionLabel>{t('fCuisines')}</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {cuisines.map((k) => {
          const on = f.cuisines.includes(k.code);
          return (
            <Chip
              key={k.code}
              label={lang === 'ru' ? k.name_ru : k.name_uz}
              on={on}
              icon={on ? 'check' : undefined}
              onPress={() =>
                set(
                  'cuisines',
                  on ? f.cuisines.filter((x) => x !== k.code) : [...f.cuisines, k.code].slice(0, 6),
                )
              }
            />
          );
        })}
      </View>

      <ListGroup>
        <ListRow
          icon="verified"
          title={t('rHalal')}
          sub={t('rHalalSub')}
          trailing={{ toggle: f.halal }}
          onPress={() => set('halal', !f.halal)}
        />
        <ListRow
          icon="storefront"
          title={t('rPickup')}
          sub={t('rPickupSub')}
          trailing={{ toggle: f.pickup }}
          onPress={() => set('pickup', !f.pickup)}
        />
      </ListGroup>

      <SectionLabel>{t('fPriceLevel')}</SectionLabel>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {([1, 2, 3] as const).map((n) => (
          <Chip
            key={n}
            label={'$'.repeat(n) + ' · ' + t(n === 1 ? 'pl1' : n === 2 ? 'pl2' : 'pl3')}
            on={f.level === n}
            onPress={() => set('level', n)}
          />
        ))}
      </View>

      <SectionLabel>{t('fAddress')}</SectionLabel>
      <ListGroup>
        <Field
          label={t('fAddress')}
          value={f.address}
          onChangeText={(v) => set('address', v)}
          placeholder="Bunyodkor ko‘chasi 5"
          maxLength={200}
        />
        <ListRow
          icon="location_on"
          title={t('location')}
          sub={
            f.lat != null
              ? t('locationSet') + ' · ' + f.lat.toFixed(5) + ', ' + (f.lng ?? 0).toFixed(5)
              : t('locationNone')
          }
          onPress={openMap}
        />
      </ListGroup>

      <SectionLabel>{t('contacts')}</SectionLabel>
      <ListGroup>
        <Field
          label={t('fPhone') + ' +998'}
          value={f.phone}
          onChangeText={(v) => set('phone', digits(v).slice(0, 9))}
          placeholder="901234567"
          keyboardType="phone-pad"
        />
      </ListGroup>
    </Screen>
  );
}
