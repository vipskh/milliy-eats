import { useRouter } from 'expo-router';
import { Linking, Share, View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useT, type I18nKey } from '@/lib/i18n';
import { useDrive } from '@/store/drive';
import { useTheme } from '@/theme/ThemeProvider';

const NUMBERS: { n: string; key: I18nKey; icon: IconName }[] = [
  { n: '112', key: 'sosAll', icon: 'emergency' },
  { n: '102', key: 'sosPolice', icon: 'shield' },
  { n: '103', key: 'sosAmbulance', icon: 'emergency' },
  { n: '101', key: 'sosFire', icon: 'warning' },
];

/** Safety toolkit (as in the rider app): the emergency numbers and sharing where the car is. */
export default function Safety() {
  const { c } = useTheme();
  const router = useRouter();
  const t = useT();
  const pos = useDrive((s) => s.pos);
  const a = useDrive((s) => s.active);

  const share = () => {
    if (!pos) return;
    const link = `https://www.google.com/maps?q=${pos.lat},${pos.lng}`;
    void Share.share({ message: t('shareText', { link, plate: useDrive.getState().me?.driver.plate ?? '', trip: a?.number ?? '' }) });
  };

  return (
    <Screen header={<ScreenHeader title={t('sos')} />}>
      <T w="b5" s={14.5} lh={1.45} className="text-text-2">
        {t('sosHint')}
      </T>
      {NUMBERS.map((x) => (
        <Press key={x.n} onPress={() => Linking.openURL('tel:' + x.n)} scale={0.98} accessibilityRole="button" accessibilityLabel={x.n}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, backgroundColor: x.n === '112' ? c.errSoft : c.surface2 }}>
            <Icon name={x.icon} size={26} fill color={x.n === '112' ? c.err : undefined} />
            <T w="b7" s={16} style={{ flex: 1 }}>
              {t(x.key)}
            </T>
            <T w="d8" s={22} tnum color={x.n === '112' ? c.err : undefined}>
              {x.n}
            </T>
          </View>
        </Press>
      ))}
      <Press onPress={() => router.push('/report')} scale={0.98} accessibilityRole="button" accessibilityLabel={t('reportRow')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, backgroundColor: c.surface2 }}>
          <Icon name="report" size={24} />
          <T w="b7" s={16} style={{ flex: 1 }}>
            {t('reportRow')}
          </T>
          <Icon name="chevron_right" size={22} color={c.text3} />
        </View>
      </Press>
      <Press onPress={share} scale={0.98} accessibilityRole="button" accessibilityLabel={t('shareLocation')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, backgroundColor: c.surface2, opacity: pos ? 1 : 0.5 }}>
          <Icon name="ios_share" size={24} />
          <T w="b7" s={16} style={{ flex: 1 }}>
            {t('shareLocation')}
          </T>
          <Icon name="chevron_right" size={22} color={c.text3} />
        </View>
      </Press>
    </Screen>
  );
}
