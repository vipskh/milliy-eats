import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { tr } from '@/i18n';
import { EZ } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { UserAvatar } from '@/components/ui/misc';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AVATARS, MAYA_PHOTO } from '@/data/misc';
import { Field } from '@/features/account/ui';
import { phoneFmt } from '@/lib/format';
import { fullName, useApp } from '@/store/app';
import { taxi, taxiOn } from '@/services/taxi';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const CHOICES = [-1, ...AVATARS.map((_, i) => i)];

export default function EditProfileScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const user = useApp((s) => s.user);
  const avatar = useApp((s) => s.avatar);
  const photoUri = useApp((s) => s.photoUri);

  const photoUpdated = () => toast('Photo updated', 'Using your camera roll photo', 'photo_camera');

  const pickPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      const uri = res.canceled ? null : res.assets[0]?.uri;
      if (!uri) return;
      useApp.getState().setPhoto(uri);
      photoUpdated();
    } catch {
      // Picker unavailable (e.g. simulator without a library) — fall back to the existing photo like the prototype.
      useApp.getState().setAvatar(-1);
      photoUpdated();
    }
  };

  const onPhone = (t: string) => {
    const prev = user.phone;
    const before = prev.replace(/\D/g, '');
    let d = t.replace(/\D/g, '').slice(0, 10);
    // Deleting a formatting character ("(", ")", " ", "-") removes the digit before it.
    if (t.length < prev.length && d === before) d = d.slice(0, -1);
    useApp.getState().setUser({ phone: phoneFmt(d) });
  };

  const save = async () => {
    if (taxiOn) {
      try {
        await taxi.updateMe({ name: fullName(user) });
      } catch {
        toast('Couldn’t save', 'Check the connection and try again', 'error');
        return;
      }
    }
    router.back();
    toast('Profile updated', fullName(user), 'check_circle');
  };

  return (
    <Screen
      keyboard
      header={<ScreenHeader title="Edit profile" />}
      footer={
        <BottomBar>
          <Button title="Save changes" onPress={save} radius={16} fontSize={16.5} />
        </BottomBar>
      }>
      <View style={{ alignItems: 'center', gap: 14, paddingTop: 10, paddingBottom: 6 }}>
        <View>
          <UserAvatar size={112} ring="accent" />
          <View style={{ position: 'absolute', right: 0, bottom: 0 }}>
            <Press
              onPress={pickPhoto}
              scale={0.9}
              accessibilityRole="button"
              accessibilityLabel="Change photo"
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                backgroundColor: c.inv,
                borderWidth: 3,
                borderColor: c.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Icon name="photo_camera" size={18} color={c.invInk} />
            </Press>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          {CHOICES.map((i) => {
            const on = i === avatar;
            return (
              <Press
                key={i}
                onPress={() => useApp.getState().setAvatar(i)}
                scale={1}
                haptic="select"
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={i < 0 ? 'Use photo' : 'Colour avatar'}>
                <Animated.View
                  style={{
                    width: 34,
                    height: 34,
                    transform: [{ scale: on ? 1.1 : 1 }],
                    transitionProperty: 'transform',
                    transitionDuration: 300,
                    transitionTimingFunction: EZ.bounce,
                  }}>
                  <Animated.View
                    style={{
                      position: 'absolute',
                      top: -4,
                      left: -4,
                      right: -4,
                      bottom: -4,
                      borderRadius: 21,
                      borderWidth: 2,
                      borderColor: c.text1,
                      opacity: on ? 1 : 0,
                      transitionProperty: 'opacity',
                      transitionDuration: 200,
                    }}
                  />
                  <View style={{ flex: 1, borderRadius: 17, overflow: 'hidden', backgroundColor: i < 0 ? '#D9D9D9' : AVATARS[i] }}>
                    {i < 0 ? <Image source={{ uri: photoUri ?? MAYA_PHOTO }} style={{ flex: 1 }} contentFit="cover" transition={200} /> : null}
                  </View>
                </Animated.View>
              </Press>
            );
          })}
        </View>
      </View>

      <SectionLabel>Personal info</SectionLabel>
      <ListGroup>
        <View style={{ flexDirection: 'row', gap: 1 }}>
          <Field
            label="First name"
            value={user.first}
            onChangeText={(first) => useApp.getState().setUser({ first })}
            placeholder={tr('First')}
            autoCapitalize="words"
            textContentType="givenName"
            style={{ flex: 1 }}
          />
          <Field
            label="Last name"
            value={user.last}
            onChangeText={(last) => useApp.getState().setUser({ last })}
            placeholder={tr('Last')}
            autoCapitalize="words"
            textContentType="familyName"
            style={{ flex: 1 }}
          />
        </View>
        <Field
          label="Phone number"
          value={user.phone}
          onChangeText={onPhone}
          editable={!taxiOn}
          placeholder={tr('Phone')}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          padRight={90}
          right={{
            inset: 14,
            node: (
              <View style={{ height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: c.accentSoft, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Icon name="verified" size={14} fill color={c.accentText} />
                <T w="b7" s={11.5} color={c.accentText}>
                  Verified
                </T>
              </View>
            ),
          }}
        />
        {(
        <Field
          label="Email"
          value={user.email}
          onChangeText={(email) => useApp.getState().setUser({ email })}
          placeholder={tr('Email')}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoCapitalize="none"
          autoCorrect={false}
          padRight={taxiOn ? 0 : 90}
          // the taxi does not check e-mails: Milliy's "Verify" is the demo's only
          right={taxiOn ? undefined : {
            inset: 10,
            node: (
              <Press
                onPress={() => toast('Email verified', user.email, 'verified')}
                scale={0.95}
                accessibilityRole="button"
                accessibilityLabel="Verify email"
                style={{ height: 34, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.bg, justifyContent: 'center' }}>
                <T w="b6" s={13}>
                  Verify
                </T>
              </Press>
            ),
          }}
        />
        )}
      </ListGroup>

      {/* Milliy's demo rows (passkey, password, devices): Milliy has none of them yet, so the taxi does not show them */}
      {!taxiOn ? (
        <>
      <SectionLabel>Sign-in & security</SectionLabel>
      <ListGroup>
        <ListRow
          icon="passkey"
          title="Passkey · Face ID"
          sub="Sign in without a password"
          trailing={
            <T w="b7" s={12.5} color={c.ok}>
              On
            </T>
          }
        />
        <ListRow icon="lock" title="Password" sub="Updated 3 months ago" />
        <ListRow icon="devices" title="Signed-in devices" sub="iPhone 17 Pro · MacBook Air" />
      </ListGroup>
        </>
      ) : null}
    </Screen>
  );
}
