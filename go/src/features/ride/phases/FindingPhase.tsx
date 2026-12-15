import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSheetScroll } from '../sheetScroll';
import Animated, { css } from 'react-native-reanimated';

import { EZ, FadeUp, kIdle } from '@/components/motion';
import { RouteDots } from '@/components/ui/list';
import { VehicleArt } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { PICKUP } from '@/data/places';
import { money } from '@/lib/format';
import { useRide } from '@/store/ride';
import { fareText, isMetered } from '@/lib/pricing';
import { toast } from '@/store/ui';
import { selectedPay, useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';
import { ArtFrame, PhaseTitle } from '../parts';
import { useRideQuote } from '../useRideLayout';

/** `k-slide`: a 40%-wide bar sweeping from -110% to 260% of its own width, 1.3s, forever. */
function SlideBar() {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const bar = w * 0.4;
  const slide = css.keyframes({
    from: { transform: [{ translateX: -1.1 * bar }] },
    to: { transform: [{ translateX: 2.6 * bar }] },
  });
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ height: 4, borderRadius: 2, backgroundColor: c.surface3, overflow: 'hidden' }}
    >
      {w > 0 ? (
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: bar,
            borderRadius: 2,
            backgroundColor: c.text1,
            animationName: slide,
            animationDuration: 1300,
            animationIterationCount: 'infinite',
            animationTimingFunction: EZ.slide,
          }}
        />
      ) : null}
    </View>
  );
}

/** Ride sheet · finding: matching progress, chosen vehicle + fare, route summary, cancel. */
export function FindingPhase() {
  const sheetScroll = useSheetScroll();
  const { c } = useTheme();
  const pay = useWallet(selectedPay);
  const { v, d, total } = useRideQuote();
  const metered = useRide((s) => isMetered(s.dest));
  const pickupText = useRide((s) => s.pickup.text);

  const cancel = () => {
    useRide.getState().cancelFinding();
    toast('Request canceled', 'You were not charged', 'close');
  };

  return (
    <View style={{ flex: 1 }}>
      {/* the title and the progress stay in view; the rest scrolls when a small screen needs it */}
      <FadeUp duration={480} style={{ gap: 12, paddingHorizontal: 20, paddingBottom: 12 }}>
        <PhaseTitle
          title="Connecting you to a driver"
          sub={'Matching you with a nearby ' + v.name + ' driver'}
        />
        <SlideBar />
      </FadeUp>
      <ScrollView {...sheetScroll} style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <FadeUp delay={60} duration={480} style={{ gap: 12, paddingHorizontal: 20, paddingBottom: 16 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 12,
              borderRadius: 16,
              backgroundColor: c.surface2,
            }}
          >
            <ArtFrame width={80} height={52} radius={14} border={c.lineStrong} glow={c.bg}>
              <Animated.View
                style={{
                  animationName: kIdle,
                  animationDuration: 1200,
                  animationIterationCount: 'infinite',
                  animationTimingFunction: 'ease-in-out',
                }}
              >
                <VehicleArt xml={v.art} width={74} height={36} />
              </Animated.View>
            </ArtFrame>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b7" s={15.5} numberOfLines={1}>
                {v.name}
              </T>
              <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
                {pay.t}
              </T>
            </View>
            <T w="b7" s={16} tnum>
              {fareText(total, v.id, metered)}
            </T>
          </View>
          <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 4 }}>
            <RouteDots />
            <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
              <T w="b6" s={14.5} numberOfLines={1}>
                {pickupText || PICKUP.short}
              </T>
              <T w="b6" s={14.5} numberOfLines={1}>
                {d.name}
              </T>
            </View>
          </View>
          <Press
            onPress={cancel}
            scale={0.98}
            accessibilityRole="button"
            accessibilityLabel="Cancel request"
            style={{
              height: 52,
              borderRadius: 14,
              backgroundColor: c.surface2,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T w="b7" s={16} color={c.err}>
              Cancel request
            </T>
          </Press>
        </FadeUp>
      </ScrollView>
    </View>
  );
}
