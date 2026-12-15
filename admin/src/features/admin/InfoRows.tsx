import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AdminSection } from '@/features/admin/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** One line of a card: the label, the value and, when something is behind it, what a tap does (shown with a chevron). */
export type InfoRow = [label: string, value: string, onPress?: (() => void) | null];

/**
 * A card's block of label / value lines (the driver's and the restaurant's cards). A line with something behind it — call, the map, the
 * menu, the documents — is a button with a chevron; one without is plain text, so nothing looks tappable that is not.
 */
export function InfoRows({ title, rows }: { title: string; rows: InfoRow[] }) {
  const { c } = useTheme();
  return (
    <>
      <AdminSection>{title}</AdminSection>
      <View>
        {rows.map(([l, v, onPress]) => {
          const line = (
            <>
              <T w="b5" s={14} className="text-text-3" style={{ flex: 1 }}>
                {l}
              </T>
              <T w="b6" s={14} color={onPress ? c.text1 : undefined} style={{ flexShrink: 1, textAlign: 'right' }}>
                {v}
              </T>
              {onPress ? <Icon name="chevron_right" size={20} color={c.text3} /> : null}
            </>
          );
          const style = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, minHeight: 44, borderBottomWidth: 1, borderBottomColor: c.line };
          return onPress ? (
            <Press key={l} onPress={onPress} scale={0.98} haptic="select" accessibilityRole="button" accessibilityLabel={l + ': ' + v} style={style}>
              {line}
            </Press>
          ) : (
            <View key={l} style={style}>
              {line}
            </View>
          );
        })}
      </View>
    </>
  );
}
