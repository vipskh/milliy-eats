import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import { Platform, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { IconButton } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy's restaurant page: the glass header fades in once the page is scrolled past this (pt). */
export const GLASS_AFTER = 180;

/**
 * The glass header of Milliy's restaurant page (app/restaurant/[id].tsx), as it is: blurred, with the back button and the name, fading in
 * when the picture has scrolled away (`visible`), so the way back is always on the screen. Used by the hall and the studio pages.
 */
export function GlassHeader({ title, visible }: { title: string; visible: boolean }) {
  const router = useRouter();
  const { c, dark } = useTheme();
  const { insets } = useLayout();
  const hdrTop = Math.max(insets.top, 24);
  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 5,
        height: hdrTop + 52,
        paddingTop: hdrTop,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
        overflow: 'hidden',
        opacity: visible ? 1 : 0,
        transitionProperty: 'opacity',
        transitionDuration: 260,
      }}>
      <BlurView intensity={Platform.OS === 'android' ? 30 : 50} tint={dark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'} style={StyleSheet.absoluteFill} />
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.glass }]} />
      <IconButton icon="arrow_back" label="Back" size={40} iconSize={21} onPress={() => router.back()} />
      <T w="d7" s={17} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
        {title}
      </T>
    </Animated.View>
  );
}

/** A place on Yandex Maps (the app, or the site when it is not installed). */
export const mapUrl = (lat: number, lng: number) => `https://yandex.uz/maps/?pt=${lng},${lat}&z=17&l=map`;
