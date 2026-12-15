import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, TextInput, View, type TextInputInstance } from 'react-native';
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
import { LANGS } from '@/i18n';
import { useApp } from '@/store/app';
import { taxiOn } from '@/services/taxi';
import { Chip } from '@/components/ui/controls';
import { auth, AuthError } from '@/services/auth';
import { tgLogin } from '@/services/tgLogin';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const SOCIAL: { label: string; icon?: IconName }[] = [
  { label: 'Apple', icon: 'phone_iphone' },
  { label: 'Google' },
  { label: 'Email', icon: 'mail' },
];

/** The taxi signs in with Telegram here (Apple, Google and email are Milliy's demo). */
const TAXI_SOCIAL: { label: string; icon?: IconName }[] = [{ label: 'Telegram', icon: 'send' }];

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
  // the taxi signs in with Telegram only: its button is always ready
  const okBtn = taxiOn || ok;

  const next = async () => {
    if (!ok || sending) return;
    Keyboard.dismiss();
    setSending(true);
    try {
      await auth().startVerification(digits);
      router.push({ pathname: '/otp', params: { phone: digits } });
    } catch (err) {
      toast('Couldn’t send a code', err instanceof AuthError ? err.message : 'Please try again.', 'error');
    } finally {
      setSending(false);
    }
  };
  // the taxi: Telegram (the person shares his number with our bot; no SMS)
  const alive = useRef(true);
  useEffect(() => () => {
    alive.current = false;
  }, []);
  const telegram = async () => {
    if (sending) return;
    Keyboard.dismiss();
    setSending(true);
    try {
      const r = await tgLogin('passenger', false, () => !alive.current);
      if (!r) return;
      const phone = phoneFmt(r.user.phone.replace(/^998/, ''));
      if (!r.isNew && r.first) {
        // he has been here before (his name is on the server): straight into the app, no onboarding again
        useApp.getState().setUser({ phone, first: r.first, last: r.last });
        useApp.getState().completeOnboarding();
        router.replace('/(tabs)');
        return;
      }
      // new (or never gave a name): the onboarding, the name filled in from Telegram when there is one
      useApp.getState().setUser({ phone });
      router.push(r.first ? { pathname: '/name', params: { first: r.first, last: r.last } } : '/name');
    } catch (err) {
      toast('Telegram', err instanceof Error ? err.message : 'Please try again.', 'error');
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
    router.push({ pathname: '/name', params: { first: 'Maya', last: 'Chen' } });
  };

  return (
    <AuthFrame>
      <AuthBody bottom={30}>
        <ProgressHeader on={on} fill={[1, 0, 0]} delays={[250, 250, 250]} label="1/3" />

        <Rise on={on} delay={80} style={{ marginTop: 34, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
            <T w="b7" s={11.5} ls={0.12} upper color={c.accentText}>
              Welcome to Milliy
            </T>
          </View>
          <T w="d8" s={34} lh={1.02} ls={-0.035} accessibilityRole="header">
            {taxiOn ? 'Telegram orqali\nkiring' : 'What’s your\nmobile number?'}
          </T>
          <T w="b5" s={15} lh={1.5} color={c.text2}>
            {taxiOn ? 'Raqamingizni Telegram botimizga ulashasiz. SMS kerak emas.' : 'We’ll text you a code to keep your account secure.'}
          </T>
          {taxiOn ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
              {LANGS.map((l) => (
                <Chip key={l.code} label={l.name} on={lang === l.code} height={36} onPress={() => useApp.getState().setLang(l.code)} />
              ))}
            </View>
          ) : null}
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
            {ok ? (taxiOn ? 'Tayyor — kod olish uchun Davom etishni bosing' : PHONE.good) : PHONE.hint}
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
                {taxiOn ? (sending ? 'Telegram kutilmoqda…' : 'Telegram orqali davom etish') : sending ? 'Sending code…' : 'Continue'}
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
        <Rise
          on={on}
          delay={300}
          style={{ marginTop: 26, marginBottom: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}
        >
          <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
          <T w="b6" s={12} color={c.text3}>
            or continue with
          </T>
          <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
        </Rise>

        <Rise on={on} delay={360} style={{ flexDirection: 'row', gap: 10 }}>
          {(taxiOn ? TAXI_SOCIAL : SOCIAL).map((s) => (
            <View key={s.label} style={{ flex: 1, minWidth: 0 }}>
              <Press
                onPress={taxiOn ? () => void telegram() : social}
                accessibilityRole="button"
                accessibilityLabel={`Continue with ${s.label}`}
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
                }}
              >
                {s.icon ? (
                  <Icon name={s.icon} size={20} fill={s.icon === 'phone_iphone'} />
                ) : (
                  <T w="d8" s={17}>
                    G
                  </T>
                )}
                <T w="b6" s={14} numberOfLines={1}>
                  {s.label}
                </T>
              </Press>
            </View>
          ))}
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
            Your number stays private. Drivers and couriers only ever see a masked line.
          </T>
        </Rise>

        <Rise on={on} delay={460} style={{ marginTop: 12 }}>
          <T w="b5" s={11.5} lh={1.5} center color={c.text3}>
            Msg & data rates may apply. By continuing you agree to receive SMS from Milliy.
          </T>
        </Rise>
      </AuthBody>
    </AuthFrame>
  );
}
