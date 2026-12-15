import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { EZ } from '@/components/motion';
import type { RidePhase } from '@/data/map';
import { useTheme } from '@/theme/ThemeProvider';
import { WIDE_SHEET_W } from './map/geometry';
import { ChoosePhase } from './phases/ChoosePhase';
import { FindingPhase } from './phases/FindingPhase';
import { HomePhase } from './phases/HomePhase';
import { ArrivingPhase, TripPhase } from './phases/LivePhases';
import { PickupPhase } from './phases/PickupPhase';
import { SheetScrollContext } from './sheetScroll';

const SPRING = { damping: 24, stiffness: 220 };
/** Movement (px) before a touch counts as a drag, and the sideways movement that makes it a swipe for something else. */
const SLOP = 8;
const SIDE = 12;
/** The top strip of the sheet (the grab handle and a little below it), px. */
const HANDLE = 44;

/**
 * The ride sheet: bottom-anchored (or floating on the left when wide), radius 28, soft upward
 * shadow, grab handle. Its height glides between the per-phase values (520ms --ez) while each
 * phase's content rises in with the design's k-up staggers.
 *
 * It can be dragged from anywhere on it: down to `peek` (the handle and the first lines), so the map can be seen, and up again to
 * the full height of the phase. Expanded, a downward drag closes it only when the content is scrolled to the very top (otherwise
 * the content scrolls, as it should); collapsed, an upward drag opens it. Sideways swipes and upward drags on an open sheet are left
 * to whatever is under the finger. The gesture takes over from the first touch's own movement, so the sheet never jumps under the
 * finger; a fast flick decides on its own, a slow drag snaps to the nearer end. `open` and `onOpenChange` keep the screen informed
 * (the map frames itself above the visible part and the buttons move with it). Not on the wide layout.
 */
export function RideSheet({
  ph,
  height,
  wide,
  homeBottomPad,
  open,
  peek,
  onOpenChange,
}: {
  ph: RidePhase;
  height: number;
  wide: boolean;
  homeBottomPad: number;
  open: boolean;
  peek: number;
  onOpenChange: (open: boolean) => void;
}) {
  const { c } = useTheme();
  const closedY = Math.max(0, height - peek);
  const y = useSharedValue(open ? 0 : closedY);
  const start = useSharedValue(0);
  // mirrors of what the gesture needs on the UI thread
  const isOpen = useSharedValue(open);
  const scrollY = useSharedValue(0);
  const downX = useSharedValue(0);
  const downY = useSharedValue(0);
  const onHandle = useSharedValue(false);
  const decided = useSharedValue(false);

  useEffect(() => {
    isOpen.value = open;
    y.value = withSpring(open ? 0 : closedY, SPRING);
  }, [open, closedY, y, isOpen]);

  // a new phase has a new list, scrolled to its top
  useEffect(() => {
    scrollY.value = 0;
  }, [ph, scrollY]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!wide)
        .manualActivation(true)
        .onTouchesDown((e) => {
          const t = e.allTouches[0];
          downX.value = t.absoluteX;
          downY.value = t.absoluteY;
          // the grab handle (the sheet's top strip) always moves the sheet, whatever the list under it does
          onHandle.value = t.y < HANDLE;
          decided.value = false;
        })
        .onTouchesMove((e, manager) => {
          if (decided.value) return;
          const t = e.allTouches[0];
          const dx = t.absoluteX - downX.value;
          const dy = t.absoluteY - downY.value;
          if (Math.abs(dx) > SIDE && Math.abs(dx) > Math.abs(dy)) {
            decided.value = true;
            manager.fail();
            return;
          }
          if (Math.abs(dy) < SLOP) return;
          decided.value = true;
          // down on an open sheet whose content is at the top, or up on a collapsed one: the sheet moves; anything else is not ours
          if ((isOpen.value && dy > 0 && (scrollY.value <= 0 || onHandle.value)) || (!isOpen.value && dy < 0)) manager.activate();
          else manager.fail();
        })
        // active now: the sheet is where it was, whatever the finger has already travelled (no jump)
        .onStart((e) => {
          start.value = y.value - e.translationY;
        })
        .onUpdate((e) => {
          const next = start.value + e.translationY;
          // a little give past either end
          y.value = next < 0 ? next * 0.15 : next > closedY ? closedY + (next - closedY) * 0.15 : next;
        })
        .onEnd((e) => {
          const goOpen = e.velocityY < -600 ? true : e.velocityY > 600 ? false : y.value < closedY / 2;
          y.value = withSpring(goOpen ? 0 : closedY, SPRING);
          isOpen.value = goOpen;
          scheduleOnRN(onOpenChange, goOpen);
        }),
    [wide, closedY, y, start, isOpen, scrollY, downX, downY, onHandle, decided, onOpenChange],
  );

  const drag = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  return (
    <SheetScrollContext.Provider value={scrollY}>
      <GestureDetector gesture={pan}>
        <Animated.View
          style={[
            {
              position: 'absolute',
              zIndex: 4,
              height,
              backgroundColor: c.bg,
              overflow: 'hidden',
              boxShadow: '0px -10px 40px rgba(0,0,0,0.16)',
              transitionProperty: 'height',
              transitionDuration: 520,
              transitionTimingFunction: EZ.ez,
            },
            wide
              ? { left: 16, width: WIDE_SHEET_W, bottom: 16, borderRadius: 28 }
              : { left: 0, right: 0, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
            drag,
          ]}>
          <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 12 }}>
            <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: c.lineStrong }} />
          </View>
          {ph === 'home' ? (
            <HomePhase key="home" bottomPad={homeBottomPad} />
          ) : ph === 'choose' ? (
            <ChoosePhase key="choose" bottomPad={28} />
          ) : ph === 'pickup' ? (
            <PickupPhase key="pickup" />
          ) : ph === 'finding' ? (
            <FindingPhase key="finding" />
          ) : ph === 'arriving' ? (
            <ArrivingPhase key="arriving" />
          ) : (
            <TripPhase key="trip" />
          )}
        </Animated.View>
      </GestureDetector>
    </SheetScrollContext.Provider>
  );
}
