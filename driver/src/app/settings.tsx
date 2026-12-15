import { Linking, Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Radio } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { SignOutButton } from '@/features/account/ui';
import { LANGS, useT, type I18nKey } from '@/lib/i18n';
import { useApp, type Prefs } from '@/store/app';
import { useDrive } from '@/store/drive';
import { useTheme } from '@/theme/ThemeProvider';
import type { ThemeName } from '@/theme/tokens';

/** Appearance cards: [theme, label key, icon, preview bg, preview fg, preview card] (as in the rider app). */
const THEMES: [ThemeName, I18nKey, IconName, string, string, string][] = [
  ['light', 'themeLight', 'light_mode', '#FFFFFF', '#111111', '#EDEDED'],
  ['dark', 'themeDark', 'dark_mode', '#0A0A0A', '#FFFFFF', '#222222'],
];

const ICONS: Record<keyof Prefs, IconName> = {
  autoArrive: 'my_location',
  buzzOffer: 'notifications',
  buzzChat: 'chat_bubble',
};
const DRIVING: [keyof Prefs, I18nKey, I18nKey][] = [['autoArrive', 'prefAutoArrive', 'prefAutoArriveSub']];
const ALERTS: [keyof Prefs, I18nKey, I18nKey][] = [
  ['buzzOffer', 'prefBuzzOffer', 'prefBuzzOfferSub'],
  ['buzzChat', 'prefBuzzChat', 'prefBuzzChatSub'],
];

/** Settings, laid out like the rider app's: appearance cards, toggle groups, language, about, sign out. */
export default function Settings() {
  const { c, name } = useTheme();
  const t = useT();
  const lang = useApp((s) => s.lang);
  const prefs = useApp((s) => s.prefs);
  const fake = useDrive((s) => s.fakeGps);

  const toggles = (rows: [keyof Prefs, I18nKey, I18nKey][]) => (
    <ListGroup>
      {rows.map(([k, l, s]) => (
        <ListRow key={k} icon={ICONS[k]} title={t(l)} sub={t(s)} trailing={{ toggle: prefs[k] }} onPress={() => useApp.getState().setPref(k, !prefs[k])} />
      ))}
    </ListGroup>
  );

  return (
    <Screen header={<ScreenHeader title={t('settings')} />}>
      <SectionLabel>{t('appearance')}</SectionLabel>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {THEMES.map(([k, l, icon, pb, pf, pc]) => {
          const on = name === k;
          return (
            <View key={k} style={{ flex: 1 }}>
              <Press onPress={() => useApp.getState().setTheme(k)} scale={0.97} haptic="select" accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={t(l)}>
                <Animated.View style={{ padding: 10, borderRadius: 22, borderWidth: 2, borderColor: on ? c.text1 : c.line, gap: 10, transitionProperty: 'borderColor', transitionDuration: 200 }}>
                  <View style={{ height: 86, borderRadius: 14, backgroundColor: pb, gap: 6, padding: 10 }}>
                    <View style={{ width: '60%', height: 8, borderRadius: 4, backgroundColor: pf }} />
                    <View style={{ width: '85%', height: 22, borderRadius: 7, backgroundColor: pc }} />
                    <View style={{ flexDirection: 'row', gap: 4 }}>
                      <View style={{ flex: 1, height: 18, borderRadius: 6, backgroundColor: pc }} />
                      <View style={{ width: 30, height: 18, borderRadius: 6, backgroundColor: c.accent }} />
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Icon name={icon} size={19} />
                      <T w="b7" s={14.5}>
                        {t(l)}
                      </T>
                    </View>
                    <Radio on={on} size={20} />
                  </View>
                </Animated.View>
              </Press>
            </View>
          );
        })}
      </View>

      <SectionLabel>{t('language')}</SectionLabel>
      <ListGroup>
        {LANGS.map((l) => (
          <ListRow key={l.code} icon="language" title={l.name} trailing={{ radio: lang === l.code }} onPress={() => useDrive.getState().setLang(l.code)} />
        ))}
      </ListGroup>

      <SectionLabel>{t('driving')}</SectionLabel>
      {toggles(DRIVING)}
      {/* Samsung and others put apps to sleep in the background: the app's own settings, where its battery is set "unrestricted" */}
      {Platform.OS === 'android' ? (
        <ListGroup>
          <ListRow icon="battery_full" title={t('batteryFree')} sub={t('batteryFreeSub')} onPress={() => void Linking.openSettings()} />
        </ListGroup>
      ) : null}
      <SectionLabel>{t('notifications')}</SectionLabel>
      {toggles(ALERTS)}

      <SectionLabel>{t('about')}</SectionLabel>
      <ListGroup>
        <ListRow icon="privacy_tip" title={t('privacy')} sub={t('privacySub')} />
        <ListRow icon="gavel" title={t('legal')} sub={t('legalSub')} />
        <ListRow icon="info" title="Milliy Driver" sub="1.0" trailing="none" />
      </ListGroup>

      {__DEV__ ? (
        <>
          <SectionLabel>Debug</SectionLabel>
          <ListGroup>
            <ListRow icon="near_me" title={t('testGps')} trailing={{ toggle: fake }} onPress={() => useDrive.getState().setFakeGps(!fake)} />
          </ListGroup>
        </>
      ) : null}

      <SignOutButton style={{ marginTop: 8 }} />
    </Screen>
  );
}
