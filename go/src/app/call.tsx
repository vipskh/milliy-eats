import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { PulseRing } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, useBottomPad, useTopPad } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { DRIVER } from '@/data/vehicles';
import { useLayout } from '@/hooks/useLayout';
import { mmss } from '@/lib/format';
import { useRide } from '@/store/ride';
import { toast } from '@/store/ui';

const WHITE = '#FFFFFF';

/** Masked (number-hidden) voice call with the driver. Ringing → live after 2s (simulation clock). */
export default function CallScreen() {
  const router = useRouter();
  const { short } = useLayout();
  const top = useTopPad();
  const bottom = useBottomPad();
  const call = useRide((s) => s.call);

  useEffect(() => {
    if (useRide.getState().call.st === 'idle') useRide.getState().startCall();
    return () => {
      // Leaving without "End" (e.g. Android back) still hangs up.
      if (useRide.getState().call.st !== 'idle') useRide.getState().endCall();
    };
  }, []);

  const end = () => {
    useRide.getState().endCall();
    router.back();
  };

  return (
    <Screen bg="black" statusBar="light" scroll={false} animate={false}>
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          paddingTop: top + (short ? 34 : 74),
          paddingHorizontal: 36,
          paddingBottom: bottom + (short ? 6 : 30),
        }}>
        <View style={{ width: 116, height: 116, alignItems: 'center', justifyContent: 'center' }}>
          <PulseRing
            duration={2400}
            style={{ top: 0, left: 0, width: 116, height: 116, borderRadius: 58, backgroundColor: 'rgba(255,255,255,0.12)' }}
          />
          <View style={{ width: 116, height: 116, borderRadius: 58, backgroundColor: '#2A2A2A', alignItems: 'center', justifyContent: 'center' }}>
            <T w="d7" s={38} color={WHITE}>
              {DRIVER.ini}
            </T>
          </View>
        </View>
        <T w="d8" s={32} lh={1} ls={-0.02} color={WHITE} style={{ marginTop: 26 }}>
          {DRIVER.first}
        </T>
        <T w="b6" s={16} tnum color="rgba(255,255,255,0.75)" style={{ marginTop: 10 }} accessibilityLiveRegion="polite">
          {call.st === 'live' ? mmss(call.secs) : 'Calling…'}
        </T>
        <View style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="lock" size={16} color="rgba(255,255,255,0.6)" />
          <T w="b5" s={12.5} color="rgba(255,255,255,0.6)">
            Masked call · your number is hidden
          </T>
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', gap: 28 }}>
          <CallButton icon="mic_off" label="Mute" on={call.mute} onPress={() => useRide.getState().toggleMute()} />
          <CallButton icon="dialpad" label="Keypad" on={false} onPress={() => toast('Keypad', 'Not needed for masked calls', 'dialpad')} />
          <CallButton icon="volume_up" label="Speaker" on={call.spk} onPress={() => useRide.getState().toggleSpk()} />
        </View>
        <Press
          onPress={end}
          scale={0.94}
          haptic="medium"
          accessibilityRole="button"
          accessibilityLabel="End call"
          style={{ marginTop: 40, width: 76, height: 76, borderRadius: 38, backgroundColor: '#E5383B', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="call_end" size={32} fill color={WHITE} />
        </Press>
      </View>
    </Screen>
  );
}

/** 72px round control; active → white disc with a black glyph (background fades over 200ms). */
function CallButton({ icon, label, on, onPress }: { icon: IconName; label: string; on: boolean; onPress: () => void }) {
  return (
    <Press
      onPress={onPress}
      haptic="select"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      style={{ width: 72, alignItems: 'center', gap: 8 }}>
      <Animated.View
        style={{
          width: 72,
          height: 72,
          borderRadius: 36,
          backgroundColor: on ? WHITE : 'rgba(255,255,255,0.14)',
          alignItems: 'center',
          justifyContent: 'center',
          transitionProperty: 'backgroundColor',
          transitionDuration: 200,
        }}>
        <Icon name={icon} size={28} color={on ? '#000000' : WHITE} />
      </Animated.View>
      <T w="b5" s={12.5} color={WHITE}>
        {label}
      </T>
    </Press>
  );
}
