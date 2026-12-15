import { Children, isValidElement, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { Radio, Toggle } from './controls';
import { Icon, type IconName } from './icon';
import { Press } from './press';
import { Eyebrow, T } from './text';

/** `padding:10px 4px 0` uppercase section label used on every settings-style screen. */
export function SectionLabel({ children, right, style }: { children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ paddingTop: 10, paddingHorizontal: 4, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, style]}>
      <Eyebrow>{children}</Eyebrow>
      {right}
    </View>
  );
}

/**
 * Grouped list: `border-radius:22px; overflow:hidden; gap:1px; background:var(--line)` —
 * the 1px gaps between --surface-2 rows draw the hairlines.
 */
export function ListGroup({ children, style, radius = 22 }: { children: ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  const { c } = useTheme();
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden', gap: 1, backgroundColor: c.line }, style]}>{items}</View>
  );
}

type Trailing = 'chevron' | 'none' | { toggle: boolean } | { radio: boolean } | ReactNode;

/**
 * Standard list row: 38px icon tile (radius 12, --bg), title 600 15px, subtitle 500 12.5px --text-3,
 * min-height 64, padding 10/16, --surface-2 background.
 */
export function ListRow({
  icon,
  iconFill,
  iconColor,
  tileBg,
  tileFg,
  tileSize = 38,
  leading,
  title,
  sub,
  trailing = 'chevron',
  onPress,
  minHeight = 64,
  style,
  titleW = 'b6',
}: {
  icon?: IconName;
  iconFill?: boolean;
  iconColor?: string;
  tileBg?: string;
  tileFg?: string;
  tileSize?: number;
  /** Replaces the icon tile entirely (avatars, card marks). */
  leading?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  trailing?: Trailing;
  onPress?: () => void;
  minHeight?: number;
  style?: StyleProp<ViewStyle>;
  titleW?: 'b6' | 'b7';
}) {
  const { c } = useTheme();
  const tile = leading ?? (icon ? (
    <View
      style={{
        width: tileSize,
        height: tileSize,
        borderRadius: tileSize >= 40 ? 13 : 12,
        backgroundColor: tileBg ?? c.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Icon name={icon} size={21} fill={iconFill} color={iconColor ?? tileFg ?? c.text1} />
    </View>
  ) : null);

  let right: ReactNode = null;
  if (trailing === 'chevron') right = <Icon name="chevron_right" size={20} color={c.text3} />;
  else if (trailing && typeof trailing === 'object' && 'toggle' in (trailing as object)) right = <Toggle on={(trailing as { toggle: boolean }).toggle} />;
  else if (trailing && typeof trailing === 'object' && 'radio' in (trailing as object)) right = <Radio on={(trailing as { radio: boolean }).radio} />;
  else if (trailing !== 'none') right = trailing as ReactNode;

  const body = (
    <>
      {tile}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        {typeof title === 'string' ? (
          <T w={titleW} s={15}>
            {title}
          </T>
        ) : (
          title
        )}
        {sub ? (
          typeof sub === 'string' ? (
            <T w="b5" s={12.5} lh={1.35} className="text-text-3">
              {sub}
            </T>
          ) : (
            sub
          )
        ) : null}
      </View>
      {right}
    </>
  );

  const rowStyle: StyleProp<ViewStyle> = [
    { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: c.surface2 },
    style,
  ];

  if (!onPress) return <View style={rowStyle}>{body}</View>;
  return (
    <Press onPress={onPress} scale={1} activeBg={c.surface3} haptic="select" style={rowStyle}>
      {body}
    </Press>
  );
}

/** Pickup → destination indicator: ring, line, (stop dot), square. */
export function RouteDots({ stop, minLine = 18, size = 10 }: { stop?: boolean; minLine?: number; size?: number }) {
  const { c } = useTheme();
  const line = <View style={{ width: 2, flex: 1, minHeight: minLine, backgroundColor: c.lineStrong, marginVertical: 3 }} />;
  return (
    <View style={{ alignItems: 'center', paddingTop: 5 }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: size >= 10 ? 3 : 2.5, borderColor: c.text1 }} />
      {line}
      {stop ? (
        <>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.text3 }} />
          {line}
        </>
      ) : null}
      <View style={{ width: size, height: size, backgroundColor: c.text1 }} />
    </View>
  );
}

/** Label/value line used in fare breakdowns. */
export function KV({ l, v, bold, color, style }: { l: ReactNode; v: ReactNode; bold?: boolean; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', justifyContent: 'space-between' }, style]}>
      <T w={bold ? 'b7' : 'b5'} s={bold ? 16 : 14.5} className={bold ? undefined : 'text-text-2'}>
        {l}
      </T>
      <T w={bold ? 'b7' : 'b5'} s={bold ? 16 : 14.5} color={color}>
        {v}
      </T>
    </View>
  );
}
