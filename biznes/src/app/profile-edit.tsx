import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, SectionLabel } from '@/components/ui/list';
import { UserAvatar } from '@/components/ui/misc';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { Field } from '@/features/account/ui';
import { useT } from '@/lib/i18n';
import { TaxiError } from '@/services/taxi';
import { useOwner } from '@/store/owner';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Edit profile, as in the driver app: first / last name and the verified phone. */
export default function EditProfileScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const me = useOwner((s) => s.me);
  const [first0 = '', ...rest0] = (me?.user.name ?? '').split(' ');
  const [first, setFirst] = useState(first0);
  const [last, setLast] = useState(rest0.join(' '));
  const [saving, setSaving] = useState(false);
  const ok = first.trim().length >= 2;

  const save = async () => {
    if (!ok || saving) return;
    setSaving(true);
    try {
      const name = (first.trim() + ' ' + last.trim()).trim();
      await useOwner.getState().setName(name);
      toast(t('profileUpdated'), name, 'check_circle');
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
      <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 6 }}>
        <UserAvatar size={112} ring="accent" />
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
    </Screen>
  );
}
