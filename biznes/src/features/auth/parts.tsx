import { useRouter } from 'expo-router';
import type { Ref } from 'react';
import { TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { IconButton } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { useTheme } from '@/theme/ThemeProvider';

/** `#RRGGBB` → [r, g, b]. */
function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((x) => x + x)
          .join('')
      : h.slice(0, 6);
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

/** `color-mix(in oklch, <hex> <a*100>%, transparent)` → rgba. */
export function alpha(hex: string, a: number) {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** `color-mix(in oklch, <a> <t*100>%, <b>)` approximated in sRGB. */
export function mix(a: string, b: string, t: number) {
  const x = rgb(a);
  const y = rgb(b);
  const ch = (i: number) => Math.round(x[i] * t + y[i] * (1 - t));
  return `rgb(${ch(0)},${ch(1)},${ch(2)})`;
}

/** 44pt round back button on --surface-2 (`authBack`). */
export function BackButton() {
  const router = useRouter();
  return (
    <IconButton
      icon="arrow_back"
      label="Back"
      iconSize={22}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))}
    />
  );
}

/** Back button + "Step n of 2" (profile photo / interests). */
export function StepHeader({ label }: { label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <BackButton />
      <T w="b6" s={13} color={c.text3}>
        {label}
      </T>
    </View>
  );
}

/**
 * Back button + 3-segment progress + "n/3" (phone / code). Each filled segment grows from
 * the left (`transform 800ms var(--ez) <delay>`) while the screen is focused.
 */
export function ProgressHeader({
  on,
  fill,
  delays,
  label,
}: {
  on: boolean;
  fill: number[];
  delays: number[];
  label: string;
}) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <BackButton />
      <View
        style={{ flex: 1, flexDirection: 'row', gap: 6 }}
        accessibilityRole="progressbar"
        accessibilityLabel={`Step ${label}`}>
        {fill.map((f, i) => (
          <View
            key={i}
            style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: c.surface3, overflow: 'hidden' }}>
            <Animated.View
              style={{
                height: '100%',
                borderRadius: 2,
                backgroundColor: c.text1,
                transformOrigin: 'left center',
                transform: [{ scaleX: on && f ? 1 : 0 }],
                transitionProperty: 'transform',
                transitionDuration: 800,
                transitionDelay: delays[i] ?? 0,
                transitionTimingFunction: EZ.ez,
              }}
            />
          </View>
        ))}
      </View>
      <T w="b6" s={12.5} color={c.text3} tnum>
        {label}
      </T>
    </View>
  );
}

/** Filled 54pt text field (`height:54px; border-radius:14px; background: var(--surface-2); font: 500 16px`). */
export function AuthInput({ ref, style, ...rest }: TextInputProps & { ref?: Ref<TextInputInstance> }) {
  const { c } = useTheme();
  return (
    <TextInput
      ref={ref}
      placeholderTextColor={c.text3}
      selectionColor={c.text1}
      cursorColor={c.text1}
      maxFontSizeMultiplier={1.3}
      {...rest}
      style={[
        font('b5', 16),
        {
          height: 54,
          borderRadius: 14,
          backgroundColor: c.surface2,
          paddingHorizontal: 14,
          paddingVertical: 0,
          color: c.text1,
          includeFontPadding: false,
        },
        style,
      ]}
    />
  );
}
