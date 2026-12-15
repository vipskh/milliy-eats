import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { UserAvatar } from '@/components/ui/misc';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AVATARS } from '@/data/misc';
import { Field } from '@/features/account/ui';
import { useT } from '@/lib/i18n';
import { TaxiError, taxiOn } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useApply } from '@/store/apply';
import { useDrive } from '@/store/drive';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const CHOICES = [-1, ...AVATARS.map((_, i) => i)];

/** Edit profile, laid out like the rider app's: avatar and its choices, first / last name, the verified phone, and the car. */
export default function EditProfileScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const me = useDrive((s) => s.me);
  const avatar = useApp((s) => s.avatar);
  const photoUri = useApp((s) => s.photoUri);
  const [first0 = '', ...rest0] = (me?.user.name ?? '').split(' ');
  const [first, setFirst] = useState(first0);
  const [last, setLast] = useState(rest0.join(' '));
  const [saving, setSaving] = useState(false);
  const d = me?.driver;
  const appCar = useApply((s) => s.view?.car);
  const ok = first.trim().length >= 2;

  const pickPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      const uri = res.canceled ? null : res.assets[0]?.uri;
      if (!uri) return;
      useApp.getState().setPhoto(uri);
      if (taxiOn) await useDrive.getState().uploadPhoto('face', uri);
      else toast(t('photoUpdated'), undefined, 'photo_camera');
    } catch {
      // no picker on this device: the colour avatar stays
    }
  };

  const save = async () => {
    if (!ok || saving) return;
    setSaving(true);
    try {
      await useDrive.getState().saveName((first.trim() + ' ' + last.trim()).trim());
      toast(t('profileUpdated'), (first.trim() + ' ' + last.trim()).trim(), 'check_circle');
      router.back();
    } catch (e) {
      toast(e instanceof TaxiError && e.code === 'network' ? t('networkErr') : t('retry'), undefined, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      keyboard
      header={<ScreenHeader title={t('editProfile')} />}
      footer={
        <BottomBar>
          <Button title={t('saveChanges')} onPress={save} radius={16} fontSize={16.5} disabled={saving} dim={!ok} />
        </BottomBar>
      }>
      <View style={{ alignItems: 'center', gap: 14, paddingTop: 10, paddingBottom: 6 }}>
        <View>
          <UserAvatar size={112} ring="accent" />
          <View style={{ position: 'absolute', right: 0, bottom: 0 }}>
            <Press
              onPress={pickPhoto}
              scale={0.9}
              accessibilityRole="button"
              accessibilityLabel={t('changePhoto')}
              style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.inv, borderWidth: 3, borderColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="photo_camera" size={18} color={c.invInk} />
            </Press>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          {CHOICES.map((i) => {
            const on = i === avatar;
            // the photo choice only exists once a photo has been picked
            if (i < 0 && !photoUri) return null;
            return (
              <Press key={i} onPress={() => useApp.getState().setAvatar(i)} scale={1} haptic="select" accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={i < 0 ? t('usePhoto') : t('colourAvatar')}>
                <Animated.View style={{ width: 34, height: 34, transform: [{ scale: on ? 1.1 : 1 }], transitionProperty: 'transform', transitionDuration: 300, transitionTimingFunction: EZ.bounce }}>
                  <Animated.View style={{ position: 'absolute', top: -4, left: -4, right: -4, bottom: -4, borderRadius: 21, borderWidth: 2, borderColor: c.text1, opacity: on ? 1 : 0, transitionProperty: 'opacity', transitionDuration: 200 }} />
                  <View style={{ flex: 1, borderRadius: 17, overflow: 'hidden', backgroundColor: i < 0 ? '#D9D9D9' : AVATARS[i] }}>
                    {i < 0 && photoUri ? <Image source={{ uri: photoUri }} style={{ flex: 1 }} contentFit="cover" transition={200} /> : null}
                  </View>
                </Animated.View>
              </Press>
            );
          })}
        </View>
      </View>

      <SectionLabel>{t('personalInfo')}</SectionLabel>
      <ListGroup>
        <View style={{ flexDirection: 'row', gap: 1 }}>
          <Field label={t('firstName')} value={first} onChangeText={setFirst} placeholder={t('firstName')} autoCapitalize="words" textContentType="givenName" style={{ flex: 1 }} maxLength={40} />
          <Field label={t('lastName')} value={last} onChangeText={setLast} placeholder={t('lastName')} autoCapitalize="words" textContentType="familyName" style={{ flex: 1 }} maxLength={40} />
        </View>
        <Field
          label={t('phone')}
          value={me ? '+' + me.user.phone : ''}
          readOnly
          padRight={90}
          right={{
            inset: 14,
            node: (
              <View style={{ height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: c.accentSoft, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Icon name="verified" size={14} fill color={c.accentText} />
                <T w="b7" s={11.5} color={c.accentText}>
                  {t('verified')}
                </T>
              </View>
            ),
          }}
        />
      </ListGroup>

      <SectionLabel>{t('carSection')}</SectionLabel>
      <ListGroup>
        <ListRow icon="directions_car" title={[appCar?.make, appCar?.model].filter(Boolean).join(' ') || t('apStepCar')} sub={[d?.plate, d?.color].filter(Boolean).join(' · ') || '—'} onPress={() => router.push('/apply' as Href)} />
        <ListRow icon="verified_user" title={t('apStepDocs')} sub={t('apTitle')} onPress={() => router.push('/apply/docs' as Href)} />
      </ListGroup>
      <T w="b5" s={12.5} lh={1.4} className="text-text-3" style={{ paddingHorizontal: 4 }}>
        {t('adminChanges')}
      </T>
    </Screen>
  );
}
