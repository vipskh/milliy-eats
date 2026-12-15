import { useRouter } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { nextStep } from '@/features/apply/flow';
import { useT, type I18nKey } from '@/lib/i18n';
import type { DocPart } from '@/services/taxi';
import { useApply } from '@/store/apply';
import { useTheme } from '@/theme/ThemeProvider';

const GROUPS: { g: string; key: I18nKey; icon: IconName }[] = [
  { g: 'passport', key: 'apGPassport', icon: 'badge' },
  { g: 'license', key: 'apGLicense', icon: 'badge' },
  { g: 'techpass', key: 'apGTechpass', icon: 'directions_car' },
  { g: 'car', key: 'apGCar', icon: 'directions_car' },
  { g: 'selfie', key: 'apGSelfie', icon: 'person' },
  { g: 'osago', key: 'apGOptional', icon: 'verified_user' },
  { g: 'inspection', key: 'apGOptional', icon: 'verified_user' },
];
const PART_KEY: Record<string, I18nKey> = {
  passport_1: 'dPassport1',
  passport_2: 'dPassport2',
  license_1: 'dLicense1',
  license_2: 'dLicense2',
  techpass_1: 'dTech1',
  techpass_2: 'dTech2',
  car_front: 'dCarFront',
  car_back: 'dCarBack',
  car_left: 'dCarLeft',
  car_right: 'dCarRight',
  selfie: 'dSelfie',
  osago: 'dOsago',
  inspection: 'dInspection',
};

/**
 * Step 4: the photos. Each part is a row: not sent, sent (waiting), accepted, or sent back with the admin's reason. A tap opens Milliy's
 * sheet (camera or gallery); a row that is accepted or waiting can still be replaced while the application is open.
 */
export default function ApplyDocsScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const v = useApply((s) => s.view);
  const uploading = useApply((s) => s.uploading);
  const open = v?.status === 'draft' || v?.status === 'rejected';
  const label = (d: DocPart) => (PART_KEY[d.part] ? t(PART_KEY[d.part]) : d.label);
  const left = v ? v.docs.filter((d) => !d.optional && (!d.sent || d.status === 'rejected')).length : 0;

  // the optional ones (insurance, inspection) together at the end
  const sections: { title: string; icon: IconName; docs: DocPart[] }[] = [];
  for (const gr of GROUPS) {
    const docs = v?.docs.filter((d) => d.group === gr.g) ?? [];
    if (!docs.length) continue;
    const title = t(gr.key);
    const same = sections.find((s) => s.title === title);
    if (same) same.docs.push(...docs);
    else sections.push({ title, icon: gr.icon, docs });
  }

  const row = (d: DocPart, icon: IconName) => {
    const busy = uploading === d.part;
    const st = d.status;
    const sub = busy ? t('apUploading') : st === 'ok' ? t('apDocOk') : st === 'rejected' ? (d.note || t('kRejected')) : d.sent ? t('apDocSent') : d.optional ? t('apDocOptional') : t('apDocNeeded');
    const trailing = busy ? (
      <ActivityIndicator color={c.text2} />
    ) : st === 'ok' ? (
      <Icon name="check_circle" size={22} fill color={c.ok} />
    ) : st === 'rejected' ? (
      <Icon name="error" size={22} fill color={c.err} />
    ) : d.sent ? (
      <Icon name="schedule" size={22} color={c.text3} />
    ) : (
      <Icon name="photo_camera" size={22} color={c.text1} />
    );
    return (
      <ListRow
        key={d.part}
        icon={icon}
        title={label(d)}
        sub={sub}
        trailing={trailing}
        onPress={open && !busy && !uploading ? () => useApply.getState().askPhoto(d.part, label(d)) : undefined}
      />
    );
  };

  return (
    <Screen
      header={<ScreenHeader title={t('apStepDocs')} />}
      footer={
        open ? (
          <BottomBar>
            <Button title={left ? t('apDocsLeft', { n: left }) : t('continue')} onPress={() => nextStep(router, v, 'docs')} radius={16} fontSize={16.5} dim={left > 0} />
          </BottomBar>
        ) : null
      }>
      <View style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: 18, backgroundColor: c.surface2 }}>
        <Icon name="photo_camera" size={22} color={c.text2} />
        <T w="b5" s={13.5} lh={1.45} className="text-text-2" style={{ flex: 1 }}>
          {t('apDocsLede')}
        </T>
      </View>
      {sections.map((s) => (
        <View key={s.title} style={{ gap: 8 }}>
          <SectionLabel>{s.title}</SectionLabel>
          <ListGroup>{s.docs.map((d) => row(d, s.icon))}</ListGroup>
        </View>
      ))}
    </Screen>
  );
}
