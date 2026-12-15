import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Radio } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { SignOutButton } from '@/features/account/ui';
import { LANGS, useT, type I18nKey } from '@/lib/i18n';
import { useApp } from '@/store/app';
import { useOwner } from '@/store/owner';
import { useTheme } from '@/theme/ThemeProvider';
import type { ThemeName } from '@/theme/tokens';

/** Appearance cards: [theme, label key, icon, preview bg, preview fg, preview card] (as in the rider app). */
const THEMES: [ThemeName, I18nKey, IconName, string, string, string][] = [
  ['light', 'themeLight', 'light_mode', '#FFFFFF', '#111111', '#EDEDED'],
  ['dark', 'themeDark', 'dark_mode', '#0A0A0A', '#FFFFFF', '#222222'],
];

/** Settings, laid out like the rider app's: appearance cards, language, about, sign out. */
export default function Settings() {
  const { c, name } = useTheme();
  const t = useT();
  const lang = useApp((s) => s.lang);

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
          <ListRow key={l.code} icon="language" title={l.name} trailing={{ radio: lang === l.code }} onPress={() => void useOwner.getState().setLang(l.code)} />
        ))}
      </ListGroup>

      <SectionLabel>{t('about')}</SectionLabel>
      <ListGroup>
        <ListRow icon="info" title="Milliy Biznes" sub="1.0" trailing="none" />
      </ListGroup>

      <SignOutButton style={{ marginTop: 8 }} />
    </Screen>
  );
}
