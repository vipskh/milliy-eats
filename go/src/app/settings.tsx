import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Radio } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { SignOutButton } from '@/features/account/ui';
import { LANGS } from '@/i18n';
import { taxiOn } from '@/services/taxi';
import { useAccount, type Prefs } from '@/store/account';
import { useApp } from '@/store/app';
import type { ThemeName } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

/** Appearance cards: [theme, label, icon, preview bg, preview fg, preview card]. */
const THEMES: [ThemeName, string, IconName, string, string, string][] = [
  ['light', 'Light', 'light_mode', '#FFFFFF', '#111111', '#EDEDED'],
  ['dark', 'Dark', 'dark_mode', '#0A0A0A', '#FFFFFF', '#222222'],
];

const ICONS: Record<keyof Prefs, IconName> = {
  trip: 'directions_car',
  offers: 'sell',
  email: 'mail',
  pin: 'pin',
  ridecheck: 'sensors',
  live: 'share_location',
  a11y: 'hearing',
};

const SAFETY: [keyof Prefs, string, string][] = [
  ...(taxiOn ? [] : [['pin', 'Verify rides with a PIN', 'Share a 4-digit PIN before you get in'] as [keyof Prefs, string, string]]),
  ['ridecheck', 'RideCheck', 'Check in if a trip stops unexpectedly'],
  // sharing with trusted contacts needs SMS: Milliy's demo only for now
  ...(taxiOn ? [] : [['live', 'Always share live location', 'With trusted contacts on every trip'] as [keyof Prefs, string, string]]),
];
const NOTIF: [keyof Prefs, string, string][] = [
  ['trip', 'Trip updates', 'Driver arrival, delays and receipts'],
  ['offers', 'Offers & promotions', 'Discounts and new services'],
  ['email', 'Email receipts', 'Send a receipt after every trip'],
];
const ACCESS: [keyof Prefs, string, string][] = [['a11y', 'Hearing support', 'Drivers will be notified to text, not call']];

const ABOUT: [IconName, string, string][] = [
  ['language', 'Language', 'English (US)'],
  ['privacy_tip', 'Privacy center', 'Manage data and permissions'],
  ['gavel', 'Legal', 'Terms, privacy, licences'],
];

export default function SettingsScreen() {
  const { c, name } = useTheme();
  const prefs = useAccount((s) => s.prefs);
  const lang = useApp((s) => s.lang);
  // the Language row of "About": each tap moves on to the next language
  const cycleLang = () => {
    const i = LANGS.findIndex((x) => x.code === lang);
    useApp.getState().setLang(LANGS[(i + 1) % LANGS.length].code);
  };

  const toggles = (rows: [keyof Prefs, string, string][]) => (
    <ListGroup>
      {rows.map(([k, l, s]) => (
        <ListRow key={k} icon={ICONS[k]} title={l} sub={s} trailing={{ toggle: prefs[k] }} onPress={() => useAccount.getState().togglePref(k)} />
      ))}
    </ListGroup>
  );

  return (
    <Screen header={<ScreenHeader title="Settings" />}>
      <SectionLabel>Appearance</SectionLabel>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {THEMES.map(([k, l, icon, pb, pf, pc]) => {
          const on = name === k;
          return (
            <View key={k} style={{ flex: 1 }}>
              <Press
                onPress={() => useApp.getState().setTheme(k)}
                scale={0.97}
                haptic="select"
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${l} appearance`}>
                <Animated.View
                  style={{
                    padding: 10,
                    borderRadius: 22,
                    borderWidth: 2,
                    borderColor: on ? c.text1 : c.line,
                    gap: 10,
                    transitionProperty: 'borderColor',
                    transitionDuration: 200,
                  }}>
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
                        {l}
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

      {(
        <>
          <SectionLabel>Safety</SectionLabel>
          {toggles(SAFETY)}
          <SectionLabel>Notifications</SectionLabel>
          {toggles(NOTIF)}
          <SectionLabel>Accessibility</SectionLabel>
          {toggles(ACCESS)}
        </>
      )}

      <SectionLabel>About</SectionLabel>
      <ListGroup>
        {ABOUT.map(([icon, l, s]) => (
          <ListRow
            key={l}
            icon={icon}
            title={l}
            sub={l === 'Language' && taxiOn ? (LANGS.find((x) => x.code === lang)?.name ?? s) : s}
            onPress={l === 'Language' && taxiOn ? cycleLang : undefined}
          />
        ))}
      </ListGroup>

      <SignOutButton style={{ marginTop: 8 }} />
    </Screen>
  );
}
