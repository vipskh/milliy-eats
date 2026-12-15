import { LAYM_ON } from '@/lib/features';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ, kFade } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { LaymMark } from '@/components/ui/LaymMark';
import { UserAvatar } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import type { RidePhase } from '@/data/map';
import { unreadCount, useAccount } from '@/store/account';
import { taxiOn } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { useWallet } from '@/store/wallet';
import { grouped } from '@/lib/format';
import { openSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Quick fade-in so controls don't pop in mid camera move. */
const appear = { animationName: kFade, animationDuration: 220, animationFillMode: 'both' } as const;

/** 46pt round floating button on --bg with the map shadow. */
function FloatButton({ icon, label, onPress, fill, iconSize = 23 }: { icon: 'arrow_back' | 'notifications' | 'near_me'; label: string; onPress: () => void; fill?: boolean; iconSize?: number }) {
  const { c } = useTheme();
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      scale={0.92}
      style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.bg, boxShadow: c.shadow, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={iconSize} fill={fill} />
    </Press>
  );
}

/**
 * Floating map controls: avatar · Milliy pill · notifications (home), back (choose / pickup),
 * recenter FAB (home / pickup) and the Safety pill while a ride is live. The FAB/pill sit 14pt
 * above the sheet and glide with its height (520ms --ez).
 */
export function RideControls({ ph, top, fabBottom }: { ph: RidePhase; top: number; fabBottom: number }) {
  const router = useRouter();
  const { c } = useTheme();
  const unread = useAccount((s) => unreadCount(s));
  const rideBack = useRide((s) => s.rideBack);
  const laym = useWallet((s) => s.laym);

  const home = ph === 'home';
  const back = ph === 'choose' || ph === 'pickup';
  const fab = ph === 'home' || ph === 'pickup';
  const live = ph === 'finding' || ph === 'arriving' || ph === 'trip';

  const fabPos = {
    position: 'absolute',
    right: 16,
    bottom: fabBottom,
    zIndex: 3,
    transitionProperty: 'bottom',
    transitionDuration: 520,
    transitionTimingFunction: EZ.ez,
  } as const;

  return (
    <>
      {home ? (
        <Animated.View
          key="top"
          style={[{ position: 'absolute', top, left: 16, right: 16, zIndex: 3, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, appear]}>
          <Press
            onPress={() => router.navigate('/(tabs)/account')}
            accessibilityRole="button"
            accessibilityLabel="Account"
            scale={0.92}
            style={{ width: 46, height: 46, padding: 3, borderRadius: 23, backgroundColor: c.bg, boxShadow: c.shadow }}>
            <UserAvatar size={40} />
          </Press>
          {/* the wordmark stays in the middle whatever is on the sides */}
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, alignItems: 'center' }}>
            <View
              style={{
                height: 40,
                paddingHorizontal: 16,
                borderRadius: 20,
                backgroundColor: c.bg,
                boxShadow: c.shadow,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
              }}>
              <T w="d8" s={18} ls={-0.03}>
                Milliy
              </T>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent, marginTop: 6 }} />
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {taxiOn && LAYM_ON ? (
              <Press
                onPress={() => openSheet('wallet')}
                accessibilityRole="button"
                accessibilityLabel={'Lime ' + laym}
                scale={0.94}
                style={{ height: 40, paddingLeft: 7, paddingRight: 10, borderRadius: 20, backgroundColor: c.bg, boxShadow: c.shadow, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <LaymMark size={24} />
                {/* short, so the pill never reaches the "Milliy" wordmark in the middle: 9 800, 12.4k, 50k */}
                <T w="d8" s={14} tnum>
                  {laym < 10000 ? grouped(laym) : (Math.floor(laym / 100) / 10).toFixed(laym < 100000 ? 1 : 0).replace(/\.0$/, '') + 'k'}
                </T>
              </Press>
            ) : null}
          {/* the messages bell: on the home screen while Lime is off (where the Lime pill was), and in Milliy's demo */}
          {taxiOn && LAYM_ON ? null : (
          <View>
            <FloatButton icon="notifications" label="Messages" onPress={() => openSheet('inbox')} />
            {unread > 0 ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  top: 10,
                  right: 11,
                  width: 9,
                  height: 9,
                  borderRadius: 5,
                  backgroundColor: c.accent,
                  borderWidth: 2,
                  borderColor: c.bg,
                }}
              />
            ) : null}
          </View>
          )}
          </View>
        </Animated.View>
      ) : null}

      {back ? (
        <Animated.View key="back" style={[{ position: 'absolute', top, left: 16, zIndex: 3 }, appear]}>
          <FloatButton icon="arrow_back" label="Back" onPress={rideBack} />
        </Animated.View>
      ) : null}

      {fab ? (
        <Animated.View key="fab" style={[fabPos, appear]}>
          <FloatButton
            icon="near_me"
            label="Recenter"
            fill
            iconSize={22}
            onPress={() => (taxiOn ? void useRide.getState().locate() : toast('Location updated', '2190 Mission St · accurate to 5 m', 'my_location'))}
          />
        </Animated.View>
      ) : null}

      {live ? (
        <Animated.View key="safety" style={[fabPos, appear]}>
          <Press
            onPress={() => openSheet('safety')}
            accessibilityRole="button"
            accessibilityLabel="Safety"
            scale={0.95}
            style={{
              height: 46,
              paddingLeft: 12,
              paddingRight: 16,
              borderRadius: 23,
              backgroundColor: c.bg,
              boxShadow: c.shadow,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
            }}>
            <Icon name="shield" size={22} fill color={c.accentText} />
            <T w="b7" s={14}>
              Safety
            </T>
          </Press>
        </Animated.View>
      ) : null}
    </>
  );
}
