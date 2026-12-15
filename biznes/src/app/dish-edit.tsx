import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Chip, Radio } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { Field } from '@/features/account/ui';
import { grouped } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError, type EatsItemInput, type EatsOption } from '@/services/taxi';
import { useEats } from '@/store/eats';
import { confirmSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const digits = (s: string) => s.replace(/\D/g, '');
type Row = { title: string; price: string; def: boolean };

/**
 * A dish (laid out like the hall form): its picture, name, description, price, label and section, whether it is on sale, and the choices
 * Eats offers in its item sheet: sizes (one, with a default) and extras (any number), each with what it adds to the price.
 */
export default function DishEditScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const { rid, id, section } = useLocalSearchParams<{ rid: string; id?: string; section?: string }>();
  const restId = Number(rid);
  const menu = useEats((s) => s.menus[restId]);
  const old = menu?.items.find((i) => String(i.id) === id) ?? null;
  const rows = (kind: 'size' | 'extra'): Row[] =>
    (old?.options ?? [])
      .filter((o) => o.kind === kind)
      .map((o) => ({ title: o.title, price: String(o.price_delta || ''), def: !!o.is_default }));
  const [f, setF] = useState(() => ({
    name: old?.name ?? '',
    description: old?.description ?? '',
    price: old ? String(old.price) : '',
    tag: old?.tag ?? '',
    kcal: old?.kcal ? String(old.kcal) : '',
    flags: (old?.flags ?? '').split(' ').filter(Boolean),
    section: old ? old.section_id : section ? Number(section) : (menu?.sections[0]?.id ?? null),
    available: old ? !!old.is_available : true,
    sizes: rows('size'),
    extras: rows('extra'),
  }));
  const [image, setImage] = useState(old?.image ?? '');
  const [local, setLocal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  const sizes = f.sizes.filter((x) => x.title.trim());
  const extras = f.extras.filter((x) => x.title.trim());
  const ok = f.name.trim().length >= 2 && f.price !== '' && sizes.length !== 1;

  const fail = (e: unknown) =>
    toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');

  const pick = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.6,
      });
      const uri = res.canceled ? null : res.assets[0]?.uri;
      if (!uri) return;
      if (!old) return setLocal(uri);
      setBusy(true);
      const r = await taxi.eatsPhoto({ item: old.id }, uri);
      setImage(r.url);
      void useEats.getState().loadMenu(restId);
    } catch (e) {
      if (e instanceof TaxiError) fail(e);
    } finally {
      setBusy(false);
    }
  };

  const setRow = (k: 'sizes' | 'extras', i: number, patch: Partial<Row>) =>
    setF((s) => ({ ...s, [k]: s[k].map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const dropRow = (k: 'sizes' | 'extras', i: number) =>
    setF((s) => ({ ...s, [k]: s[k].filter((_, j) => j !== i) }));
  const addRow = (k: 'sizes' | 'extras') =>
    setF((s) => ({ ...s, [k]: [...s[k], { title: '', price: '', def: k === 'sizes' && !s.sizes.length }] }));
  const setDefault = (i: number) =>
    setF((s) => ({ ...s, sizes: s.sizes.map((x, j) => ({ ...x, def: j === i })) }));

  const save = async () => {
    if (!ok || busy) {
      if (sizes.length === 1) toast(t('dSizesTwo'), undefined, 'info');
      return;
    }
    setBusy(true);
    const options: EatsOption[] = [
      ...sizes.map((x) => ({
        kind: 'size' as const,
        title: x.title.trim(),
        price_delta: Number(digits(x.price) || '0'),
        is_default: x.def ? 1 : 0,
      })),
      ...extras.map((x) => ({
        kind: 'extra' as const,
        title: x.title.trim(),
        price_delta: Number(digits(x.price) || '0'),
        is_default: 0,
      })),
    ];
    const body: EatsItemInput = {
      name: f.name.trim(),
      description: f.description.trim(),
      price: Number(digits(f.price)),
      tag: f.tag.trim(),
      kcal: Number(digits(f.kcal) || '0'),
      flags: f.flags.join(' '),
      section_id: f.section,
      is_available: f.available,
      options,
    };
    try {
      if (old) {
        await taxi.eatsSaveItem(old.id, body);
        toast(t('saved'), body.name, 'check_circle');
      } else {
        const { id: newId } = await taxi.eatsAddItem(restId, body);
        if (local) {
          try {
            await taxi.eatsPhoto({ item: newId }, local);
          } catch {
            // the picture can be added again from the dish
          }
        }
        toast(t('dAdded'), body.name, 'check_circle');
      }
      await useEats.getState().loadMenu(restId);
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
      title: t('dDelete') + '?',
      sub: old.name + '. ' + t('dDeleteSub'),
      ok: t('dDelete'),
      keep: t('keep'),
      danger: true,
      onOk: async () => {
        try {
          await taxi.eatsDeleteItem(old.id);
          await useEats.getState().loadMenu(restId);
          router.back();
        } catch (e) {
          fail(e);
        }
      },
    });
  };

  const shown = local ?? image;
  const optionRows = (k: 'sizes' | 'extras') =>
    f[k].map((x, i) => (
      <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        {k === 'sizes' ? (
          <Press
            onPress={() => setDefault(i)}
            scale={0.9}
            haptic="select"
            accessibilityRole="radio"
            accessibilityState={{ selected: x.def }}
            accessibilityLabel={t('dDefault')}
            style={{ width: 36, alignItems: 'center' }}
          >
            <Radio on={x.def} />
          </Press>
        ) : null}
        <ListGroup style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', gap: 1 }}>
            <Field
              label={t('dOptName')}
              value={x.title}
              onChangeText={(v) => setRow(k, i, { title: v })}
              placeholder={k === 'sizes' ? '0.5 l' : 'Pishloq'}
              maxLength={80}
              style={{ flex: 1.5 }}
            />
            <Field
              label={t('dOptPrice')}
              value={grouped(x.price)}
              onChangeText={(v) => setRow(k, i, { price: digits(v).slice(0, 8) })}
              placeholder="0"
              keyboardType="number-pad"
              style={{ flex: 1 }}
            />
          </View>
        </ListGroup>
        <Press
          onPress={() => dropRow(k, i)}
          scale={0.9}
          accessibilityRole="button"
          accessibilityLabel="×"
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: c.surface2,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="close" size={18} />
        </Press>
      </View>
    ));

  return (
    <Screen
      keyboard
      header={<ScreenHeader title={old ? t('dEdit') : t('dNew')} />}
      footer={
        <BottomBar>
          <Button title={t('save')} onPress={save} radius={16} fontSize={16.5} disabled={busy} dim={!ok} />
        </BottomBar>
      }
    >
      <Press
        onPress={() => void pick()}
        disabled={busy}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={t('addPhoto')}
        style={{
          height: 190,
          borderRadius: 20,
          overflow: 'hidden',
          backgroundColor: c.surface2,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
        }}
      >
        {shown ? (
          <Image
            source={{ uri: shown }}
            contentFit="cover"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          />
        ) : null}
        {shown ? null : <Icon name="photo_camera" size={28} />}
        {shown ? null : (
          <T w="b6" s={13.5}>
            {t('addPhoto')}
          </T>
        )}
      </Press>

      <ListGroup>
        <Field
          label={t('dName')}
          value={f.name}
          onChangeText={(v) => set('name', v)}
          placeholder="Choyxona palovi"
          maxLength={120}
        />
        <Field
          label={t('dDesc')}
          value={f.description}
          onChangeText={(v) => set('description', v)}
          placeholder={t('dDescPh')}
          multiline
          maxLength={400}
          size={15}
        />
        <View style={{ flexDirection: 'row', gap: 1 }}>
          <Field
            label={t('dPrice')}
            value={grouped(f.price)}
            onChangeText={(v) => set('price', digits(v).slice(0, 9))}
            placeholder="45 000"
            keyboardType="number-pad"
            style={{ flex: 1 }}
          />
          <Field
            label={t('dTag')}
            value={f.tag}
            onChangeText={(v) => set('tag', v)}
            placeholder={t('dTagPh')}
            maxLength={30}
            style={{ flex: 1 }}
          />
        </View>
        <Field
          label={t('dKcal')}
          value={f.kcal}
          onChangeText={(v) => set('kcal', digits(v).slice(0, 4))}
          placeholder="—"
          keyboardType="number-pad"
        />
      </ListGroup>

      <SectionLabel>{t('dDiet')}</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(
          [
            ['v', t('fVeg')],
            ['vg', t('fVegan')],
            ['gf', t('fGf')],
            ['sp', t('fSpicy')],
          ] as const
        ).map(([k, label]) => {
          const on = f.flags.includes(k);
          return (
            <Chip
              key={k}
              label={label}
              on={on}
              icon={on ? 'check' : undefined}
              onPress={() => set('flags', on ? f.flags.filter((x) => x !== k) : [...f.flags, k])}
            />
          );
        })}
      </View>

      {menu?.sections.length ? (
        <>
          <SectionLabel>{t('dSection')}</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {menu.sections.map((s) => (
              <Chip key={s.id} label={s.title} on={f.section === s.id} onPress={() => set('section', s.id)} />
            ))}
            <Chip label={t('mOther')} on={f.section == null} onPress={() => set('section', null)} />
          </View>
        </>
      ) : null}

      <ListGroup>
        <ListRow
          icon={f.available ? 'check_circle' : 'block'}
          title={t('dAvailable')}
          sub={t('dAvailableSub')}
          trailing={{ toggle: f.available }}
          onPress={() => set('available', !f.available)}
        />
      </ListGroup>

      <SectionLabel>{t('dSizes')}</SectionLabel>
      {optionRows('sizes')}
      <Chip label={'+ ' + t('dAddSize')} on={false} onPress={() => addRow('sizes')} />
      <T w="b5" s={12.5} lh={1.4} className="text-text-3" style={{ paddingHorizontal: 4 }}>
        {t('dSizesSub')}
      </T>

      <SectionLabel>{t('dExtras')}</SectionLabel>
      {optionRows('extras')}
      <Chip label={'+ ' + t('dAddExtra')} on={false} onPress={() => addRow('extras')} />
      <T w="b5" s={12.5} lh={1.4} className="text-text-3" style={{ paddingHorizontal: 4 }}>
        {t('dExtrasSub')}
      </T>

      {old ? (
        <Press
          onPress={remove}
          scale={0.98}
          haptic="medium"
          accessibilityRole="button"
          accessibilityLabel={t('dDelete')}
          style={{
            height: 52,
            borderRadius: 16,
            backgroundColor: c.errSoft,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            marginTop: 8,
          }}
        >
          <Icon name="delete" size={20} color={c.err} />
          <T w="b7" s={15} color={c.err}>
            {t('dDelete')}
          </T>
        </Press>
      ) : null}
    </Screen>
  );
}
