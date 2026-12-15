import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { FadeUp } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { taxiOn } from '@/services/taxi';
import { useAccount } from '@/store/account';
import { useTheme } from '@/theme/ThemeProvider';

/** The messages (Inbox): the Messages screen's rows, shared with the home's Messages sheet. A tap marks one read. */
export function InboxList() {
  const { c } = useTheme();
  const inbox = useAccount((s) => s.inbox);
  return (
    <>
      {taxiOn && inbox.length === 0 ? (
        <T w="b5" s={14} className="text-text-3" center style={{ paddingTop: 40 }}>
          No messages yet
        </T>
      ) : null}
      {inbox.map((n, i) => (
        <FadeUp key={n.sid ?? n.t} duration={420}>
          <Press
            onPress={() => useAccount.getState().readInbox(i)}
            scale={0.98}
            haptic="select"
            accessibilityRole="button"
            accessibilityLabel={`${n.unread ? 'Unread. ' : ''}${n.t}. ${n.s}`}>
            <Animated.View
              style={{
                flexDirection: 'row',
                gap: 14,
                padding: 16,
                borderRadius: 22,
                backgroundColor: n.unread ? c.surface2 : 'transparent',
                transitionProperty: 'backgroundColor',
                transitionDuration: 300,
              }}>
              <Animated.View
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 15,
                  backgroundColor: n.unread ? c.accent : c.surface2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  transitionProperty: 'backgroundColor',
                  transitionDuration: 300,
                }}>
                <Icon name={n.icon} size={23} color={n.unread ? c.accentInk : c.text1} />
              </Animated.View>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
                  <T w={n.unread ? 'b7' : 'b6'} s={15} style={{ flexShrink: 1 }}>
                    {n.t}
                  </T>
                  <T w="b5" s={12} className="text-text-3">
                    {n.time}
                  </T>
                </View>
                <T w="b5" s={13.5} lh={1.45} className="text-text-2">
                  {n.s}
                </T>
              </View>
            </Animated.View>
          </Press>
        </FadeUp>
      ))}
    </>
  );
}
