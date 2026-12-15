import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Share, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';

import { tr } from '@/i18n';
import { Radio } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { PageTitle, Screen, ScreenHeader } from '@/components/ui/layout';
import { SectionLabel } from '@/components/ui/list';
import { HeroCard } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { toast } from '@/store/ui';
import { useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';

const INVITE_LINK = 'milliy.example/r/MAYA10';

export default function PromotionsScreen() {
  const { c } = useTheme();
  const promos = useWallet((s) => s.promos);
  const promo = useWallet((s) => s.promo);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');

  const apply = async () => {
    const e = await useWallet.getState().applyCode(code, 20000);
    if (e) {
      setErr(e);
      return;
    }
    setCode('');
    const p = useWallet.getState().promos[0];
    toast('Promo added', p ? p.code + ' · ' + p.t : 'MILLIY10 · 10% off your next ride', 'sell');
  };

  const invite = () => {
    Clipboard.setStringAsync('https://' + INVITE_LINK).catch(() => {});
    toast('Invite link copied', INVITE_LINK, 'link');
    Share.share({ message: 'https://' + INVITE_LINK }).catch(() => {});
  };

  return (
    <Screen header={<ScreenHeader title="Promotions" />} keyboard>
      <PageTitle title="Promotions" lede="Codes apply automatically to your next eligible ride or order." />

      <Animated.View
        style={{
          flexDirection: 'row',
          gap: 8,
          padding: 6,
          borderRadius: 20,
          backgroundColor: c.surface2,
          borderWidth: 1.5,
          borderColor: err ? c.err : c.line,
          transitionProperty: 'borderColor',
          transitionDuration: 200,
        }}>
        <TextInput
          value={code}
          onChangeText={(t) => {
            setCode(t.toUpperCase());
            setErr('');
          }}
          onSubmitEditing={apply}
          placeholder={tr('Enter promo code')}
          placeholderTextColor={c.text3}
          selectionColor={c.text1}
          cursorColor={c.text1}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          maxFontSizeMultiplier={1.3}
          style={[font('b7', 15, undefined, 0.06), { flex: 1, minWidth: 0, height: 46, paddingHorizontal: 12, paddingVertical: 0, color: c.text1 }]}
        />
        <Press
          onPress={apply}
          scale={0.96}
          accessibilityRole="button"
          accessibilityLabel="Apply"
          style={{ height: 46, paddingHorizontal: 18, borderRadius: 14, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
          <T w="b7" s={14.5} color={c.invInk}>
            Apply
          </T>
        </Press>
      </Animated.View>
      {err ? (
        <T w="b5" s={13} color={c.err} style={{ paddingHorizontal: 6 }}>
          {err}
        </T>
      ) : null}

      <SectionLabel>Active</SectionLabel>
      {promos.map((p) => {
        const on = p.code === promo;
        return (
          <Press
            key={p.code}
            onPress={() => useWallet.getState().setPromo(p.code)}
            scale={0.98}
            haptic="select"
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${p.code}. ${p.t}`}
            style={{
              flexDirection: 'row',
              alignItems: 'stretch',
              borderRadius: 22,
              borderWidth: 2,
              borderColor: on ? c.text1 : c.line,
              backgroundColor: c.surface2,
              overflow: 'hidden',
            }}>
            <View style={{ width: 84, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <Icon name="sell" size={26} color={c.accentInk} />
              <T w="d8" s={11} ls={0.06} color={c.accentInk}>
                {p.code}
              </T>
            </View>
            <View style={{ flex: 1, minWidth: 0, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <DashedEdge color={c.bg} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b6" s={15}>
                  {p.t}
                </T>
                <T w="b5" s={12.5} lh={1.35} className="text-text-3">
                  {p.s}
                </T>
              </View>
              <Radio on={on} />
            </View>
          </Press>
        );
      })}

      <HeroCard style={{ marginTop: 6, gap: 10 }} radius={24} circle={{ right: -46, top: -50, size: 104 }}>
        <T w="d8" s={24} lh={1.05} ls={-0.02} color={c.invInk} style={{ paddingRight: 60 }}>
          Give $10, get $10
        </T>
        <T w="b5" s={13.5} lh={1.45} color={c.invInk} style={{ opacity: 0.75, maxWidth: 250 }}>
          Friends get $10 off their first ride. You get $10 when they take it.
        </T>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
          <View
            style={{
              flex: 1,
              height: 48,
              borderRadius: 14,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: 'rgba(127,127,127,0.6)',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <T w="d8" s={17} ls={0.14} color={c.invInk} selectable>
              MAYA10
            </T>
          </View>
          <Press
            onPress={invite}
            scale={0.96}
            accessibilityRole="button"
            accessibilityLabel="Invite"
            style={{ height: 48, paddingHorizontal: 18, borderRadius: 14, backgroundColor: c.accent, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="ios_share" size={18} color={c.accentInk} />
            <T w="b7" s={14.5} color={c.accentInk}>
              Invite
            </T>
          </Press>
        </View>
      </HeroCard>
    </Screen>
  );
}

/** `border-left: 2px dashed` (RN can't dash a single border side), sized to its row. */
function DashedEdge({ color }: { color: string }) {
  const [h, setH] = useState(0);
  return (
    <View pointerEvents="none" onLayout={(e) => setH(Math.round(e.nativeEvent.layout.height))} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 2 }}>
      {h ? (
        <Svg width={2} height={h}>
          <Line x1={1} y1={0} x2={1} y2={h} stroke={color} strokeWidth={2} strokeDasharray="6 6" />
        </Svg>
      ) : null}
    </View>
  );
}
