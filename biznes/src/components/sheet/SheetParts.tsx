import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ, kUp22 } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { closeSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/*
 * Milliy's sheet parts (milliy-app/mobile/src/features/ride/sheets/SheetParts.tsx), copied as they are: the header, the bare handle and the
 * CTA of the confirm and actions sheets.
 */

/** The design's `shIn` header entrance (opacity 420ms / transform 620ms --ez, 40ms delay). */
const headerIn = {
  animationName: kUp22,
  animationDuration: 600,
  animationDelay: 40,
  animationTimingFunction: EZ.ez,
  animationFillMode: 'both',
} as const;

/**
 * Sheet header (handle, 48pt icon tile, 800 22px title, subtitle, close), stacked above the sheet's drag strip so the close button
 * always receives taps while the handle/title area still drags the sheet down.
 */
export function RideSheetHeader({
  icon,
  tone = 'accent',
  title,
  sub,
}: {
  icon: IconName;
  tone?: 'accent' | 'surface';
  title: string;
  sub: string;
}) {
  const { c } = useTheme();
  return (
    <View pointerEvents="box-none" style={{ zIndex: 3, paddingTop: 10, paddingHorizontal: 20, paddingBottom: 14, gap: 14 }}>
      <View pointerEvents="none" style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.lineStrong }} />
      <Animated.View pointerEvents="box-none" style={[{ flexDirection: 'row', alignItems: 'center', gap: 14 }, headerIn]}>
        <View
          pointerEvents="none"
          style={{
            width: 48,
            height: 48,
            borderRadius: 16,
            backgroundColor: tone === 'accent' ? c.accent : c.surface2,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Icon name={icon} size={25} fill color={tone === 'accent' ? c.accentInk : c.text1} />
        </View>
        <View pointerEvents="none" style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <T w="d8" s={22} lh={1.05} ls={-0.02} numberOfLines={2}>
            {title}
          </T>
          <T w="b5" s={13} lh={1.35} className="text-text-3">
            {sub}
          </T>
        </View>
        <IconButton icon="close" label="Close" size={40} iconSize={20} onPress={closeSheet} />
      </Animated.View>
    </View>
  );
}

/** A bare grab handle above the drag strip (sheets without a title row). */
export function RideSheetHandle() {
  const { c } = useTheme();
  return (
    <View pointerEvents="none" style={{ paddingTop: 10, paddingHorizontal: 20, alignItems: 'center' }}>
      <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: c.lineStrong }} />
    </View>
  );
}

/** Sheet CTA: 58pt, radius 18, --inv, 700 16.5px (optional leading icon). */
export function SheetCTA({
  title,
  onPress,
  icon,
  iconSize = 20,
  iconFill = true,
  dim,
  style,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  iconSize?: number;
  iconFill?: boolean;
  dim?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return (
    <Press
      onPress={onPress}
      scale={0.98}
      haptic="medium"
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[
        {
          height: 58,
          borderRadius: 18,
          backgroundColor: c.inv,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          opacity: dim ? 0.4 : 1,
        },
        style,
      ]}>
      {icon ? <Icon name={icon} size={iconSize} fill={iconFill} color={c.invInk} /> : null}
      <T w="b7" s={16.5} color={c.invInk} numberOfLines={1}>
        {title}
      </T>
    </Press>
  );
}
