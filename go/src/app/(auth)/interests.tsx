import { useRouter } from 'expo-router';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { INTERESTS } from '@/data/misc';
import { AuthBody, AuthFrame } from '@/features/auth/frame';
import { StepHeader } from '@/features/auth/parts';
import { useApp } from '@/store/app';
import { useTheme } from '@/theme/ThemeProvider';

/** "What will you use Milliy for?" (step 2 of 2): multi-select service tiles. */
export default function InterestsScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const interests = useApp((s) => s.interests);

  return (
    <AuthFrame>
      <AuthBody bottom={40} gap={14}>
        <StepHeader label="Step 2 of 2" />
        <T w="d8" s={30} lh={1.05} ls={-0.03} accessibilityRole="header" style={{ marginTop: 10 }}>
          What will you use Milliy for?
        </T>
        <T w="b5" s={14.5} lh={1.45} color={c.text3}>
          We’ll tailor your home screen. Pick as many as you like.
        </T>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
          {INTERESTS.map(([label, icon]) => {
            const on = interests.includes(label);
            return (
              <View key={label} style={{ flexGrow: 1, flexBasis: '40%', minWidth: 0 }}>
                <Press
                  onPress={() => useApp.getState().toggleInterest(label)}
                  haptic="select"
                  scale={0.97}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={label}>
                  <Animated.View
                    style={{
                      height: 104,
                      padding: 14,
                      borderRadius: 20,
                      borderWidth: 2,
                      borderColor: on ? c.text1 : c.line,
                      backgroundColor: on ? c.surface2 : 'rgba(0,0,0,0)',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      transitionProperty: ['borderColor', 'backgroundColor'],
                      transitionDuration: 200,
                    }}>
                    <Icon name={icon} size={28} />
                    <T w="b7" s={15} numberOfLines={1}>
                      {label}
                    </T>
                    <Animated.View
                      style={{
                        position: 'absolute',
                        top: 12,
                        right: 12,
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        backgroundColor: c.text1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: on ? 1 : 0,
                        transform: [{ scale: on ? 1 : 0 }],
                        transitionProperty: ['opacity', 'transform'],
                        transitionDuration: [200, 300],
                        transitionTimingFunction: ['ease', EZ.bounce],
                      }}>
                      <Icon name="check" size={15} weight={700} color={c.bg} />
                    </Animated.View>
                  </Animated.View>
                </Press>
              </View>
            );
          })}
        </View>

        <View style={{ flexGrow: 1 }} />
        <Button title="Continue" onPress={() => router.push('/location')} />
      </AuthBody>
    </AuthFrame>
  );
}
