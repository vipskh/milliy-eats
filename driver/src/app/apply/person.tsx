import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, SectionLabel } from '@/components/ui/list';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { Field } from '@/features/account/ui';
import { nextStep } from '@/features/apply/flow';
import { useT } from '@/lib/i18n';
import { useApply } from '@/store/apply';
import { useTheme } from '@/theme/ThemeProvider';

/** "2019-05-14" -> "14.05.2019" */
const toShown = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};
/** what is typed -> "14.05.2019" as it goes (the dots come by themselves) */
const dateMask = (raw: string) => {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('.');
};
/** "14.05.2019" -> "2019-05-14" when it is a real day in the past, else null */
const toIso = (shown: string) => {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(shown);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  if (d.getUTCMonth() !== +m[2] - 1 || d.getTime() > Date.now() || +m[3] < 1950) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
};
const yearsSince = (iso: string) => {
  const [y, mo, d] = iso.split('-').map(Number);
  const n = new Date();
  let k = n.getFullYear() - y;
  if (n.getMonth() + 1 < mo || (n.getMonth() + 1 === mo && n.getDate() < d)) k--;
  return k;
};

/** Step 1: the name as in the passport, and the day the licence was given (the years behind the wheel come from it). */
export default function ApplyPersonScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const v = useApply((s) => s.view);
  const parts = (v?.full_name ?? '').split(' ');
  const [last, setLast] = useState(parts[0] ?? '');
  const [first, setFirst] = useState(parts[1] ?? '');
  const [father, setFather] = useState(parts.slice(2).join(' '));
  const [date, setDate] = useState(toShown(v?.license_date ?? ''));
  const [saving, setSaving] = useState(false);

  const iso = toIso(date);
  const years = iso ? yearsSince(iso) : null;
  const min = v?.requirements.min_experience ?? 3;
  const ok = last.trim().length >= 2 && first.trim().length >= 2 && !!iso;

  const save = async () => {
    if (!ok || saving) return;
    setSaving(true);
    const full_name = [last, first, father].map((x) => x.trim()).filter(Boolean).join(' ');
    const done = await useApply.getState().save({ full_name, license_date: iso! });
    setSaving(false);
    if (done) nextStep(router, useApply.getState().view, 'person');
  };

  return (
    <Screen
      keyboard
      header={<ScreenHeader title={t('apStepPerson')} />}
      footer={
        <BottomBar>
          <Button title={t('continue')} onPress={save} radius={16} fontSize={16.5} disabled={saving} dim={!ok} />
        </BottomBar>
      }>
      <T w="b5" s={14} lh={1.45} className="text-text-3" style={{ paddingHorizontal: 4 }}>
        {t('apPersonLede')}
      </T>

      <SectionLabel>{t('apAsPassport')}</SectionLabel>
      <ListGroup>
        <Field label={t('apLastName')} value={last} onChangeText={setLast} placeholder={t('apLastName')} autoCapitalize="words" textContentType="familyName" maxLength={40} />
        <Field label={t('apFirstName')} value={first} onChangeText={setFirst} placeholder={t('apFirstName')} autoCapitalize="words" textContentType="givenName" maxLength={40} />
        <Field label={t('apFatherName')} value={father} onChangeText={setFather} placeholder={t('apFatherOpt')} autoCapitalize="words" textContentType="middleName" maxLength={40} />
      </ListGroup>

      <SectionLabel>{t('apLicense')}</SectionLabel>
      <ListGroup>
        <Field label={t('apLicenseDate')} value={date} onChangeText={(x) => setDate(dateMask(x))} placeholder="KK.OO.YYYY" keyboardType="number-pad" maxLength={10} />
      </ListGroup>
      {years != null ? (
        <View style={{ paddingHorizontal: 4 }}>
          <T w="b6" s={13} color={years >= min ? c.ok : c.err}>
            {t('apYears', { n: years }) + (years < min ? ' — ' + t('apLicenseHint', { n: min }) : '')}
          </T>
        </View>
      ) : date.length === 10 ? (
        <T w="b6" s={13} color={c.err} style={{ paddingHorizontal: 4 }}>
          {t('apBadDate')}
        </T>
      ) : null}
    </Screen>
  );
}
