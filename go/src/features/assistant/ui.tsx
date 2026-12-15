import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { FadeUp, kFloat, kSpin, PulseRing } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import type { IconName } from '@/components/ui/icon-glyphs';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import type { AssistantShortcut } from '@/services/assistant';
import { useTheme } from '@/theme/ThemeProvider';
import { SHORTCUT_ICON } from './shortcuts';

/** Four-point sparkle (24×24 grid): the large star and a small companion. */
const SPARK = 'M10.5 3c.45 3.9 3.1 6.55 7 7-3.9.45-6.55 3.1-7 7-.45-3.9-3.1-6.55-7-7 3.9-.45 6.55-3.1 7-7Z';
const SPARK_SM = 'M18.5 14.5c.2 1.75 1.25 2.8 3 3-1.75.2-2.8 1.25-3 3-.2-1.75-1.25-2.8-3-3 1.75-.2 2.8-1.25 3-3Z';

/**
 * Milliy Assistant mark: accent sparkles on an --inv disc, or an accent disc (`tone="accent"`, the
 * default in dark mode) for dark surfaces.
 * `hero` floats it inside pulse rings.
 */
export function AssistantMark({ size = 32, hero, tone }: { size?: number; hero?: boolean; tone?: 'inv' | 'accent' }) {
  const { c, dark } = useTheme();
  // --inv flips to white in dark mode, where accent-on-white loses contrast: use the accent disc there.
  const t = tone ?? (dark ? 'accent' : 'inv');
  const ink = t === 'accent' ? c.accentInk : c.accent;
  const disc = (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t === 'accent' ? c.accent : c.inv, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24">
        <Path d={SPARK} fill={ink} />
        <Path d={SPARK_SM} fill={ink} opacity={0.85} />
      </Svg>
    </View>
  );
  if (!hero) return disc;
  return (
    <View style={{ width: size * 2, height: size * 2, alignItems: 'center', justifyContent: 'center' }}>
      <PulseRing duration={2600} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accent }} />
      <PulseRing duration={2600} delay={1300} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.accent }} />
      <Animated.View style={{ animationName: kFloat, animationDuration: 4200, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' }}>{disc}</Animated.View>
    </View>
  );
}

/**
 * The assistant's light markdown: paragraphs, "- " / "1. " list items and **bold** runs.
 * Anything else renders as plain text.
 */
export function RichText({ text, color, caret }: { text: string; color: string; caret?: boolean }) {
  const blocks = text.split('\n').reduce<string[][]>((acc, line) => {
    if (!line.trim()) acc.push([]);
    else acc[acc.length - 1]!.push(line);
    return acc;
  }, [[]]).filter((b) => b.length);
  const last = blocks.length - 1;
  return (
    <View style={{ gap: 8 }}>
      {blocks.map((lines, bi) => (
        <View key={bi} style={{ gap: 4 }}>
          {lines.map((line, li) => {
            const tail = caret && bi === last && li === lines.length - 1;
            const item = /^\s*(?:[-•*]|(\d+)\.)\s+(.*)$/.exec(line);
            if (item) {
              return (
                <View key={li} style={{ flexDirection: 'row', gap: 8, paddingRight: 4 }}>
                  <T w="b7" s={15} lh={1.45} color={color} style={{ minWidth: item[1] ? 16 : 8 }}>
                    {item[1] ? `${item[1]}.` : '•'}
                  </T>
                  <T w="b5" s={15} lh={1.45} color={color} style={{ flex: 1 }}>
                    <Inline text={item[2]!} color={color} />
                    {tail ? <Caret color={color} /> : null}
                  </T>
                </View>
              );
            }
            return (
              <T key={li} w="b5" s={15} lh={1.45} color={color}>
                <Inline text={line} color={color} />
                {tail ? <Caret color={color} /> : null}
              </T>
            );
          })}
        </View>
      ))}
      {!blocks.length && caret ? (
        <T w="b5" s={15} lh={1.45} color={color}>
          <Caret color={color} />
        </T>
      ) : null}
    </View>
  );
}

function Inline({ text, color }: { text: string; color: string }) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <T key={i} w="b7" s={15} lh={1.45} color={color}>
        {part.slice(2, -2)}
      </T>
    ) : (
      part
    ),
  );
}

/** Text caret at the end of a streaming answer (an inline span, so it follows the last word). */
function Caret({ color }: { color: string }) {
  return (
    <T w="b5" s={15} color={color} style={{ opacity: 0.45 }}>
      {' ▎'}
    </T>
  );
}

/** Spinner + "Looking through your trips…". */
export function StatusLine({ label }: { label: string }) {
  const { c } = useTheme();
  return (
    <View accessibilityLiveRegion="polite" accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Animated.View
        style={{
          width: 16,
          height: 16,
          borderRadius: 8,
          borderWidth: 2,
          borderColor: c.lineStrong,
          borderTopColor: c.text1,
          animationName: kSpin,
          animationDuration: 800,
          animationIterationCount: 'infinite',
          animationTimingFunction: 'linear',
        }}
      />
      <T w="b6" s={13.5} className="text-text-2">
        {label}…
      </T>
    </View>
  );
}

/** Tappable deep links under an answer. */
export function ShortcutChips({ shortcuts, onOpen }: { shortcuts: AssistantShortcut[]; onOpen: (s: AssistantShortcut) => void }) {
  const { c } = useTheme();
  return (
    <FadeUp delay={60} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {shortcuts.map((s) => (
        <Press
          key={`${s.screen}:${s.id ?? ''}:${s.label}`}
          onPress={() => onOpen(s)}
          scale={0.95}
          accessibilityRole="button"
          accessibilityLabel={s.label}
          style={{ height: 38, paddingLeft: 12, paddingRight: 14, borderRadius: 19, borderWidth: 1, borderColor: c.lineStrong, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: c.bg }}>
          <Icon name={SHORTCUT_ICON[s.screen]} size={17} />
          <T w="b6" s={13.5} numberOfLines={1}>
            {s.label}
          </T>
        </Press>
      ))}
    </FadeUp>
  );
}

/** Empty-state prompt card. */
export function SuggestionCard({ icon, text, onPress, delay, compact }: { icon: IconName; text: string; onPress: () => void; delay: number; compact?: boolean }) {
  const { c } = useTheme();
  return (
    <FadeUp delay={delay} style={{ flexBasis: '47%', flexGrow: 1 }}>
      <Press
        onPress={onPress}
        scale={0.97}
        accessibilityRole="button"
        accessibilityLabel={text}
        style={[
          { minHeight: 96, padding: 14, borderRadius: 20, backgroundColor: c.surface2, justifyContent: 'space-between', gap: 10 },
          // Compact: icon beside the text, so six prompts fit a short screen.
          compact ? { minHeight: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', paddingVertical: 11, borderRadius: 16 } : null,
        ]}>
        <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={18} />
        </View>
        <T w="b6" s={14} lh={1.3} style={compact ? { flex: 1 } : null}>
          {text}
        </T>
      </Press>
    </FadeUp>
  );
}
