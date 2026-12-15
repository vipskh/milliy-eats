import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, View, type TextInputInstance, Alert } from 'react-native';
import Animated from 'react-native-reanimated';

import { FadeUp, PulseRing } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { AuthBody, AuthFrame } from '@/features/auth/frame';
import { Rise, useFocusActive } from '@/features/auth/motion';
import { OtpBoxes, ResendRing } from '@/features/auth/otp';
import { ProgressHeader } from '@/features/auth/parts';
import { phoneFmt } from '@/lib/format';
import { PHONE } from '@/lib/phone';
import { tr } from '@/lib/i18n';
import { auth, AuthError, type Session } from '@/services/auth';
import { useApp } from '@/store/app';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const RESEND = 30;
const FALLBACK_PHONE = PHONE.len === 9 ? '901234567' : '4155550132';

/**
 * Step 2/3: SMS code (4 digits in the demo, 6 with Firebase) checked by the auth provider, with the
 * demo's autofill suggestion, resend countdown and call-me fallback where the provider supports them.
 */
export default function OtpScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const { c } = useTheme();
  const params = useLocalSearchParams<{ phone?: string }>();
  const digits =
    typeof params.phone === 'string' && params.phone.length === PHONE.len && /^\d+$/.test(params.phone) ? params.phone : FALLBACK_PHONE;
  const shown = phoneFmt(digits);
  const on = useFocusActive();
  const input = useRef<TextInputInstance>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const provider = auth();
  const lang = useApp((s) => s.lang);
  const len = provider.codeLength;
  const smsCode = provider.demoCode;
  const [otp, setOtp] = useState('');
  const [resend, setResend] = useState(RESEND);
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (resend <= 0) return;
    const t = setTimeout(() => setResend((r) => Math.max(0, r - 1)), 1000);
    return () => clearTimeout(t);
  }, [resend]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };

  /** Verified → continue to "Your name" (pre-filled for returning riders) if still on this screen. */
  const advance = (session: Session, ms: number) =>
    later(() => {
      if (!navigation.isFocused()) return;
      const { first, last } = session.user;
      useApp.getState().setUser({ phone: shown, first, last });
      router.push(useApp.getState().kinds.length ? '/location' : ('/work' as never));
    }, ms);

  const verify = async (code: string, ms: number, register = false) => {
    if (checking) return;
    setChecking(true);
    try {
      const session = await provider.checkVerification(digits, code, register);
      setDone(true);
      advance(session, ms);
    } catch (err) {
      if (err instanceof AuthError && err.code === 'not_a_driver') {
        // an unknown number: offer to register (the admin then checks the documents)
        Alert.alert(tr(lang, 'registerYes'), tr(lang, 'registerAsk'), [
          { text: tr(lang, 'registerNo'), style: 'cancel', onPress: () => setOtp('') },
          { text: tr(lang, 'registerYes'), onPress: () => void verify(code, 300, true) },
        ]);
        return;
      }
      setOtp('');
      toast(tr(lang, 'aCodeWrong'), err instanceof AuthError ? err.message : tr(lang, 'aTryAgain'), 'error');
      input.current?.focus();
    } finally {
      setChecking(false);
    }
  };

  const onOtp = (v: string) => {
    setOtp(v);
    if (v.length === len) {
      input.current?.blur();
      void verify(v, 1000);
    }
  };

  /** Demo only: type the suggested code like the prototype's "From Messages" chip. */
  const fillOtp = () => {
    if (!smsCode) return;
    Keyboard.dismiss();
    setOtp('');
    smsCode.split('').forEach((d, i) => later(() => setOtp((s) => (s + d).slice(0, len)), 160 + i * 140));
    later(() => void verify(smsCode, 900), 160 + smsCode.length * 140);
  };

  const doResend = async () => {
    if (resend > 0) return;
    setResend(RESEND);
    try {
      await provider.startVerification(digits);
      toast(tr(lang, 'aNewCode'), tr(lang, 'aCheckMsg'), 'sms');
    } catch (err) {
      setResend(0);
      toast(tr(lang, 'aCodeFail'), err instanceof AuthError ? err.message : tr(lang, 'aTryAgain'), 'error');
    }
  };

  const callMe = async () => {
    try {
      await provider.startVerification(digits, 'call');
      toast('Calling ' + PHONE.cc + ' ' + shown, 'An automated voice will read your code', 'call');
    } catch (err) {
      toast('Couldn’t call you', err instanceof AuthError ? err.message : 'Please try again.', 'error');
    }
  };

  const canResend = resend === 0;

  return (
    <AuthFrame>
      <AuthBody bottom={30}>
        <ProgressHeader on={on} fill={[1, 1, 0]} delays={[150, 370, 590]} label="2/3" />

        <Rise on={on} delay={60} style={{ marginTop: 34, width: 64, height: 64 }}>
          <PulseRing
            duration={2600}
            style={{ left: 0, top: 0, width: 64, height: 64, borderRadius: 22, backgroundColor: c.accent }}
          />
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 22,
              backgroundColor: c.accent,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name={done ? 'verified' : 'sms'} size={30} fill color={c.accentInk} />
          </View>
        </Rise>

        <Rise on={on} delay={120} style={{ marginTop: 22, gap: 10 }}>
          <T w="d8" s={34} lh={1.02} ls={-0.035} accessibilityRole="header">
            {done ? tr(lang, 'aChecked') : tr(lang, 'aCheckTitle')}
          </T>
          <T w="b5" s={15} lh={1.5} color={c.text2}>
            {tr(lang, 'aEnterCode', { len })}
            <T w="b7" s={15} color={c.text1}>
              {(PHONE.cc + ' ' + shown).replace(/ /g, ' ')}
            </T>{' '}
            <T
              w="b7"
              s={15}
              color={c.text1}
              onPress={() => router.back()}
              accessibilityRole="link"
              accessibilityLabel="Edit phone number"
              style={{ textDecorationLine: 'underline' }}
            >
              {tr(lang, 'aEdit')}
            </T>
          </T>
        </Rise>

        <Rise on={on} delay={200} style={{ marginTop: 28 }}>
          <OtpBoxes
            value={otp}
            length={len}
            done={done}
            active={on && !checking}
            onChange={onOtp}
            inputRef={input}
          />
        </Rise>

        {done ? (
          <FadeUp
            duration={420}
            style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <Icon name="verified" size={20} fill color={c.ok} />
            <T w="b7" s={14} color={c.ok} accessibilityLiveRegion="polite">
              Number verified
            </T>
          </FadeUp>
        ) : smsCode ? (
          <Rise on={on} delay={280} style={{ marginTop: 16, alignSelf: 'flex-start' }}>
            <Press
              onPress={fillOtp}
              accessibilityRole="button"
              accessibilityLabel={`Use code ${smsCode} from Messages`}
              style={{
                height: 44,
                paddingLeft: 12,
                paddingRight: 16,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: c.lineStrong,
                backgroundColor: c.bg,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <Icon name="sms" size={20} fill color={c.accentText} />
              <View>
                <T w="b6" s={11} color={c.text3}>
                  From Messages
                </T>
                <T w="d8" s={15} ls={0.14}>
                  {smsCode}
                </T>
              </View>
            </Press>
          </Rise>
        ) : null}

        <View style={{ flexGrow: 1, minHeight: 20 }} />

        <Rise
          on={on}
          delay={340}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingVertical: 14,
            paddingHorizontal: 16,
            borderRadius: 18,
            backgroundColor: c.surface2,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 }}>
            <ResendRing left={resend} total={RESEND} />
            <View style={{ gap: 1, flexShrink: 1 }}>
              <T w="b6" s={14}>
                {tr(lang, 'aDidnt')}
              </T>
              <T w="b5" s={12.5} color={c.text3} tnum>
                {resend > 0
                  ? tr(lang, 'aResendIn', { s: resend })
                  : tr(lang, 'aRequestNow')}
              </T>
            </View>
          </View>
          <Press
            onPress={doResend}
            accessibilityRole="button"
            accessibilityLabel="Resend code"
            accessibilityState={{ disabled: !canResend }}
            style={{ borderRadius: 19 }}
          >
            <Animated.View
              style={{
                height: 38,
                paddingHorizontal: 14,
                borderRadius: 19,
                justifyContent: 'center',
                backgroundColor: canResend ? c.inv : c.surface3,
                transitionProperty: 'backgroundColor',
                transitionDuration: 300,
              }}
            >
              <Animated.Text
                maxFontSizeMultiplier={1.3}
                style={[
                  font('b7', 13.5),
                  {
                    color: canResend ? c.invInk : c.text3,
                    transitionProperty: 'color',
                    transitionDuration: 300,
                  },
                ]}
              >
                {tr(lang, 'aResend')}
              </Animated.Text>
            </Animated.View>
          </Press>
        </Rise>

        {provider.voiceCodes ? (
          <Rise on={on} delay={400} style={{ marginTop: 8 }}>
            <Press
              onPress={callMe}
              accessibilityRole="button"
              style={{
                height: 44,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <Icon name="call" size={19} />
              <T w="b6" s={14.5}>
                Call me with a code instead
              </T>
            </Press>
          </Rise>
        ) : null}
      </AuthBody>
    </AuthFrame>
  );
}
