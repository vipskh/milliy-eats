import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, View, type TextInputInstance } from 'react-native';

import { tr } from '@/i18n';
import { Checkbox } from '@/components/ui/controls';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AuthBody, AuthFrame } from '@/features/auth/frame';
import { taxi, taxiOn } from '@/services/taxi';
import { AuthInput, BackButton } from '@/features/auth/parts';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme/ThemeProvider';

/** "What's your name?" — first/last (prefilled after social sign-in), optional email, terms. */
export default function NameScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const params = useLocalSearchParams<{ first?: string; last?: string }>();
  const [first, setFirst] = useState(typeof params.first === 'string' ? params.first : '');
  const [last, setLast] = useState(typeof params.last === 'string' ? params.last : '');
  const [email, setEmail] = useState('');
  const [terms, setTerms] = useState(false);
  const lastRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const ok = !!first.trim() && terms;

  const next = () => {
    if (!ok) return;
    Keyboard.dismiss();
    const mail = email.trim();
    useApp.getState().setUser({ first: first.trim(), last: last.trim(), ...(mail ? { email: mail } : null) });
    if (taxiOn) void taxi.updateMe({ name: (first.trim() + ' ' + last.trim()).trim() }).catch(() => {});
    router.push('/photo');
  };

  return (
    <AuthFrame>
      <AuthBody bottom={40} gap={12}>
        <View style={{ alignSelf: 'flex-start' }}>
          <BackButton />
        </View>
        <T w="d8" s={30} lh={1.05} ls={-0.03} accessibilityRole="header" style={{ marginTop: 10 }}>
          What’s your name?
        </T>
        <T w="b5" s={14.5} color={c.text3}>
          Drivers will see your first name.
        </T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <AuthInput
            value={first}
            onChangeText={setFirst}
            placeholder={tr('First name')}
            autoComplete="given-name"
            textContentType="givenName"
            autoCapitalize="words"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => lastRef.current?.focus()}
            accessibilityLabel="First name"
            style={{ flex: 1, minWidth: 0 }}
          />
          <AuthInput
            ref={lastRef}
            value={last}
            onChangeText={setLast}
            placeholder={tr('Last name')}
            autoComplete="family-name"
            textContentType="familyName"
            autoCapitalize="words"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => emailRef.current?.focus()}
            accessibilityLabel="Last name"
            style={{ flex: 1, minWidth: 0 }}
          />
        </View>
        <AuthInput
          ref={emailRef}
          value={email}
          onChangeText={setEmail}
          placeholder={tr('Email for receipts (optional)')}
          keyboardType="email-address"
          inputMode="email"
          autoComplete="email"
          textContentType="emailAddress"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          accessibilityLabel="Email for receipts, optional"
        />
        <Press
          onPress={() => setTerms((t) => !t)}
          haptic="select"
          scale={1}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: terms }}
          accessibilityLabel="I agree to the Terms of Use and acknowledge the Privacy Notice."
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 6 }}>
          <Checkbox on={terms} size={24} radius={7} />
          <T w="b5" s={13.5} lh={1.5} color={c.text2} style={{ flex: 1 }}>
            I agree to the Terms of Use and acknowledge the Privacy Notice.
          </T>
        </Press>
        <View style={{ marginTop: 'auto' }}>
          <Button title="Next" dim={!ok} onPress={next} />
        </View>
      </AuthBody>
    </AuthFrame>
  );
}
