import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AVATARS } from '@/data/misc';
import { AuthBody, AuthFrame } from '@/features/auth/frame';
import { StepHeader } from '@/features/auth/parts';
import { useApp, useAvatar } from '@/store/app';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** -1 = photo, 0..5 = colour avatars (`avatars` in the prototype). */
const CHOICES = [-1, ...AVATARS.map((_, i) => i)];
const PHOTO_BG = '#D9D9D9';

/** "Add a profile photo" (step 1 of 2): camera-roll photo or one of six colour avatars. */
export default function PhotoScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const avatar = useApp((s) => s.avatar);
  const photoUri = useApp((s) => s.photoUri);
  const av = useAvatar();

  const next = () => router.push('/interests');

  const upload = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      const uri = res.canceled ? null : res.assets[0]?.uri;
      if (!uri) return;
      useApp.getState().setPhoto(uri);
    } catch {
      // Picker unavailable (e.g. restricted device) — fall back to the current photo.
      useApp.getState().setAvatar(-1);
    }
    toast('Photo updated', 'Using your camera roll photo', 'photo_camera');
  };

  return (
    <AuthFrame>
      <AuthBody bottom={40} gap={14}>
        <StepHeader label="Step 1 of 2" />
        <T w="d8" s={30} lh={1.05} ls={-0.03} accessibilityRole="header" style={{ marginTop: 10 }}>
          Add a profile photo
        </T>
        <T w="b5" s={14.5} lh={1.45} color={c.text3}>
          Helps drivers and couriers recognise you at pickup.
        </T>

        <View
          style={{
            flexGrow: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 24,
            paddingVertical: 12,
          }}>
          <Press
            onPress={upload}
            accessibilityRole="button"
            accessibilityLabel="Choose a profile photo"
            style={{ width: 150, height: 150 }}>
            <Animated.View
              style={{
                width: 150,
                height: 150,
                borderRadius: 75,
                backgroundColor: av.bg,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
                transitionProperty: 'backgroundColor',
                transitionDuration: 300,
              }}>
              {av.uri ? (
                <Image
                  source={{ uri: av.uri }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={200}
                />
              ) : (
                <T w="d8" s={52} color="#000000">
                  {av.initials}
                </T>
              )}
            </Animated.View>
            <View
              style={{
                position: 'absolute',
                right: 4,
                bottom: 4,
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: c.inv,
                borderWidth: 4,
                borderColor: c.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Icon name="photo_camera" size={20} color={c.invInk} />
            </View>
          </Press>

          <View style={{ flexDirection: 'row', gap: 10 }}>
            {CHOICES.map((i) => {
              const on = i === avatar;
              return (
                <Press
                  key={i}
                  onPress={() => useApp.getState().setAvatar(i)}
                  haptic="select"
                  scale={0.92}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={i < 0 ? 'Use photo' : `Colour avatar ${i + 1}`}>
                  <Animated.View
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 19,
                      backgroundColor: i < 0 ? PHOTO_BG : AVATARS[i],
                      boxShadow: `0px 0px 0px 2px ${c.bg}, 0px 0px 0px 4px ${on ? c.text1 : 'rgba(0,0,0,0)'}`,
                      transform: [{ scale: on ? 1.1 : 1 }],
                      transitionProperty: 'transform',
                      transitionDuration: 300,
                      transitionTimingFunction: EZ.bounce,
                    }}>
                    {/* the person's own photo once picked; before that a camera (not Milliy's demo face) */}
                    {i < 0 && photoUri ? (
                      <Image source={{ uri: photoUri }} style={{ width: 38, height: 38, borderRadius: 19 }} contentFit="cover" />
                    ) : i < 0 ? (
                      <View style={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}>
                        <Icon name="photo_camera" size={18} color={c.text2} />
                      </View>
                    ) : null}
                  </Animated.View>
                </Press>
              );
            })}
          </View>
        </View>

        <Button title="Continue" onPress={next} />
        <Press
          onPress={next}
          accessibilityRole="button"
          style={{ height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <T w="b6" s={15}>
            Skip for now
          </T>
        </Press>
      </AuthBody>
    </AuthFrame>
  );
}
