import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { AuthBody, AuthFrame } from '@/features/auth/frame';
import { Rise, useFocusActive } from '@/features/auth/motion';
import { ProgressHeader } from '@/features/auth/parts';
import { phoneFmt } from '@/lib/format';
import { nationalDigits, PHONE } from '@/lib/phone';
import { LANGS, tr } from '@/lib/i18n';
import { useApp } from '@/store/app';
import { Chip } from '@/components/ui/controls';
import { auth, AuthError } from '@/services/auth';
import { tgLogin } from '@/services/tgLogin';
import { TaxiError, taxiOn } from '@/services/taxi';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const SOCIAL: { label: string; icon?: IconName }[] = [
  { label: 'Apple', icon: 'phone_iphone' },
  { label: 'Google' },
  { label: 'Email', icon: 'mail' },
];

const digitsOf = nationalDigits;

/** Step 1/3: mobile number with live formatting, validity badge and social shortcuts. */
export default function PhoneScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const on = useFocusActive();
  const input = useRef<TextInputInstance>(null);
  const [digits, setDigits] = useState('');
  const [focus, setFocus] = useState(false);
  const [sending, setSending] = useState(false);
  const lang = useApp((s) => s.lang);
  const ok = digits.length === PHONE.len;
  // with the taxi server the driver signs in with Telegram only (no SMS): its button is always ready
  const okBtn = taxiOn || ok;

  const next = async () => {
    if (!ok || sending) return;
    Keyboard.dismiss();
    setSending(true);
    try {
      await auth().startVerification(digits);
      router.push({ pathname: '/otp', params: { phone: digits } });
    } catch (err) {
      toast(tr(lang, 'aCodeFail'), err instanceof AuthError ? err.message : tr(lang, 'aTryAgain'), 'error');
    } finally {
      setSending(false);
    }
  };
  // Telegram: the person shares his number with our bot (no SMS)
  const alive = useRef(true);
  useEffect(() => () => {
    alive.current = false;
  }, []);
  const telegram = async (register = false) => {
    if (sending) return;
    Keyboard.dismiss();
    setSending(true);
    try {
      const r = await tgLogin('driver', register, () => !alive.current);
      if (!r) return;
      useApp.getState().setUser({ phone: phoneFmt(r.user.phone.replace(/^998/, '')), first: r.first, last: r.last });
      router.push(useApp.getState().kinds.length ? '/location' : ('/work' as never));
    } catch (err) {
      // a number that is not a driver yet: offer to register (Telegram again, the admin then checks the documents)
      if (err instanceof TaxiError && err.code === 'not_a_driver' && !register) {
        Alert.alert(tr(lang, 'registerYes'), tr(lang, 'registerAsk'), [
          { text: tr(lang, 'registerNo'), style: 'cancel' },
          { text: tr(lang, 'registerYes'), onPress: () => void telegram(true) },
        ]);
        return;
      }
      toast('Telegram', err instanceof Error ? err.message : tr(lang, 'aTryAgain'), 'error');
    } finally {
      if (alive.current) setSending(false);
    }
  };
  const social = () => {
    Keyboard.dismiss();
    if (!auth().social) {
      toast('Use your phone number', 'Apple, Google and email sign-in aren’t set up yet', 'info');
      return;
    }
  };

  return (
    <AuthFrame>
      <AuthBody bottom={30}>
        <ProgressHeader on={on} fill={[1, 0, 0]} delays={[250, 250, 250]} label="1/3" />

        <Rise on={on} delay={80} style={{ marginTop: 34, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
            <T w="b7" s={11.5} ls={0.12} upper color={c.accentText}>
              Milliy Driver
            </T>
          </View>
          <T w="d8" s={34} lh={1.02} ls={-0.035} accessibilityRole="header">
            {tr(lang, taxiOn ? 'aTgTitle' : 'aPhoneTitle')}
          </T>
          <T w="b5" s={15} lh={1.5} color={c.text2}>
            {tr(lang, taxiOn ? 'aTgSub' : 'aPhoneSub')}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
            {LANGS.map((l) => (
              <Chip key={l.code} label={l.name} on={lang === l.code} height={36} onPress={() => useApp.getState().setLang(l.code)} />
            ))}
          </View>
        </Rise>

        {taxiOn ? null : (
        <>
        <Rise on={on} delay={160} style={{ marginTop: 28, height: 70 }}>
          {/* box-shadow: 0 0 0 5px var(--accent-soft) while focused */}
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: -5,
              left: -5,
              right: -5,
              bottom: -5,
              borderRadius: 27,
              backgroundColor: c.accentSoft,
              opacity: focus ? 1 : 0,
              transitionProperty: 'opacity',
              transitionDuration: 300,
            }}
          />
          <Animated.View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              borderRadius: 22,
              borderWidth: 2,
              borderColor: focus ? c.text1 : 'rgba(0,0,0,0)',
              backgroundColor: c.surface2,
              transitionProperty: 'borderColor',
              transitionDuration: 250,
            }}
          >
            <Pressable
              onPress={() => input.current?.focus()}
              accessibilityRole="button"
              accessibilityLabel={'Country code: ' + PHONE.countryName + ', ' + PHONE.cc}
              style={{
                alignSelf: 'stretch',
                paddingLeft: 18,
                paddingRight: 12,
                borderRightWidth: 1,
                borderRightColor: c.lineStrong,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <View style={{ gap: 1 }}>
                <T w="b7" s={11} ls={0.06} color={c.text3}>
                  {PHONE.region}
                </T>
                <T w="b7" s={17}>
                  {PHONE.cc}
                </T>
              </View>
              <Icon name="expand_more" size={18} color={c.text3} />
            </Pressable>
            <TextInput
              ref={input}
              value={phoneFmt(digits)}
              onChangeText={(t) => setDigits(digitsOf(t))}
              onFocus={() => setFocus(true)}
              onBlur={() => setFocus(false)}
              onSubmitEditing={next}
              placeholder={PHONE.placeholder}
              placeholderTextColor={c.text3}
              keyboardType="phone-pad"
              inputMode="tel"
              textContentType="telephoneNumber"
              autoComplete="tel-national"
              returnKeyType="done"
              selectionColor={c.text1}
              cursorColor={c.text1}
              maxFontSizeMultiplier={1.2}
              accessibilityLabel="Mobile number"
              style={[
                font('b6', 21),
                {
                  flex: 1,
                  minWidth: 0,
                  alignSelf: 'stretch',
                  paddingHorizontal: 14,
                  paddingVertical: 0,
                  letterSpacing: 0.02 * 21,
                  fontVariant: ['tabular-nums'],
                  color: c.text1,
                  includeFontPadding: false,
                },
              ]}
            />
            <Animated.View
              style={{
                width: 30,
                height: 30,
                marginRight: 16,
                borderRadius: 15,
                backgroundColor: c.ok,
                alignItems: 'center',
                justifyContent: 'center',
                transform: [{ scale: ok ? 1 : 0 }],
                transitionProperty: 'transform',
                transitionDuration: 420,
                transitionTimingFunction: EZ.pop,
              }}
            >
              <Icon name="check" size={18} weight={700} color="#FFFFFF" />
            </Animated.View>
          </Animated.View>
        </Rise>

        <Rise on={on} delay={200} style={{ marginTop: 10, paddingHorizontal: 4 }}>
          <Animated.Text
            maxFontSizeMultiplier={1.3}
            accessibilityLiveRegion="polite"
            style={[
              font('b5', 13),
              { color: ok ? c.ok : c.text3, transitionProperty: 'color', transitionDuration: 250 },
            ]}
          >
            {ok ? tr(lang, 'aGood') : tr(lang, 'aHint')}
          </Animated.Text>
        </Rise>

        </>
        )}

        <Rise on={on} delay={240} style={{ marginTop: 22 }}>
          <Press
            onPress={taxiOn ? () => void telegram() : next}
            scale={0.98}
            haptic={okBtn ? 'medium' : 'light'}
            accessibilityRole="button"
            accessibilityLabel="Continue"
            accessibilityState={{ disabled: !okBtn }}
            style={{ borderRadius: 30 }}
          >
            <Animated.View
              style={{
                height: 60,
                paddingLeft: 22,
                paddingRight: 8,
                borderRadius: 30,
                backgroundColor: okBtn ? c.inv : c.surface2,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                transitionProperty: 'backgroundColor',
                transitionDuration: 300,
              }}
            >
              <Animated.Text
                maxFontSizeMultiplier={1.3}
                style={[
                  font('b7', 17),
                  { color: okBtn ? c.invInk : c.text3, transitionProperty: 'color', transitionDuration: 300 },
                ]}
              >
                {taxiOn ? tr(lang, sending ? 'aTgWaiting' : 'aTgContinue') : tr(lang, sending ? 'aSending' : 'aContinue')}
              </Animated.Text>
              <Animated.View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: okBtn ? c.accent : c.surface3,
                  alignItems: 'center',
                  justifyContent: 'center',
                  transform: [{ translateX: okBtn ? 0 : -4 }, { rotate: okBtn ? '0deg' : '-30deg' }],
                  transitionProperty: ['transform', 'backgroundColor'],
                  transitionDuration: [420, 300],
                  transitionTimingFunction: [EZ.spring, 'ease'],
                }}
              >
                <Icon name="arrow_forward" size={22} color={okBtn ? c.accentInk : c.text3} />
              </Animated.View>
            </Animated.View>
          </Press>
        </Rise>

        {taxiOn ? null : (
        <>
        <Rise on={on} delay={300} style={{ marginTop: 26, marginBottom: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
          <T w="b6" s={12} color={c.text3}>
            {tr(lang, 'aOrWith')}
          </T>
          <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
        </Rise>

        <Rise on={on} delay={360}>
          <Press
            onPress={() => void telegram()}
            disabled={sending}
            accessibilityRole="button"
            accessibilityLabel={tr(lang, 'aTelegram')}
            style={{
              height: 56,
              borderRadius: 18,
              borderWidth: 1,
              borderColor: c.lineStrong,
              backgroundColor: c.bg,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}>
            <Icon name="send" size={20} />
            <T w="b6" s={14} numberOfLines={1}>
              {tr(lang, 'aTelegram')}
            </T>
          </Press>
        </Rise>
        </>
        )}

        <View style={{ flexGrow: 1, minHeight: 20 }} />

        <Rise
          on={on}
          delay={420}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingVertical: 14,
            paddingHorizontal: 16,
            borderRadius: 18,
            backgroundColor: c.surface2,
          }}
        >
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              backgroundColor: c.bg,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="shield_lock" size={21} fill color={c.accentText} />
          </View>
          <T w="b5" s={12.5} lh={1.45} color={c.text2} style={{ flex: 1 }}>
            {tr(lang, 'aPrivate')}
          </T>
        </Rise>

        <Rise on={on} delay={460} style={{ marginTop: 12 }}>
          <T w="b5" s={11.5} lh={1.5} center color={c.text3}>
            {tr(lang, 'aFooter')}
          </T>
        </Rise>
      </AuthBody>
    </AuthFrame>
  );
}
