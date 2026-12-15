import { useState } from 'react';
import { TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Line } from 'react-native-svg';

import { tr } from '@/i18n';
import { FadeUp } from '@/components/motion';
import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Radio } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { BONUS_PROMO } from '@/data/payments';
import { taxiOn } from '@/services/taxi';
import { useRideQuote } from '../useRideLayout';
import { closeSheet, toast } from '@/store/ui';
import { useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetCTA, SheetLabel, SheetTextButton } from './SheetParts';

/** Vertical dashed divider (`border-left: 2px dashed var(--bg)`) — iOS can't dash a single side. */
function DashedEdge({ color }: { color: string }) {
  return (
    <Svg width={2} height="100%" style={{ position: 'absolute', left: 0, top: 0, bottom: 0 }}>
      <Line x1={1} y1={0} x2={1} y2="100%" stroke={color} strokeWidth={2} strokeDasharray="6 4" />
    </Svg>
  );
}

/** Promotions: code entry (MILLIY10 works), offers list with radio, "Don’t use a promotion". */
export default function PromoSheet() {
  const { c } = useTheme();
  const promos = useWallet((s) => s.promos);
  const promo = useWallet((s) => s.promo);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const { fare } = useRideQuote();

  const apply = async () => {
    const e = await useWallet.getState().applyCode(code, fare);
    if (e) {
      setErr(e);
      return;
    }
    setCode('');
    setErr('');
    const p = useWallet.getState().promos[0] ?? BONUS_PROMO;
    toast('Promo added', p.code + ' · ' + p.t, 'sell');
  };

  return (
    <>
      <RideSheetHeader icon="sell" title="Promotions" sub="Applied to this ride" />
      <SheetBody>
        <SheetIn delay={80}>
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
              placeholder={tr('ENTER PROMO CODE')}
              placeholderTextColor={c.text3}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={apply}
              accessibilityLabel="Promo code"
              style={[font('b7', 15, undefined, 0.06), { flex: 1, minWidth: 0, height: 46, paddingHorizontal: 12, paddingVertical: 0, color: c.text1 }]}
            />
            <Press
              onPress={apply}
              scale={0.96}
              accessibilityRole="button"
              accessibilityLabel="Apply"
              style={{ height: 46, paddingHorizontal: 18, borderRadius: 14, backgroundColor: c.inv, justifyContent: 'center' }}>
              <T w="b7" s={14.5} color={c.invInk}>
                Apply
              </T>
            </Press>
          </Animated.View>
        </SheetIn>

        {err ? (
          <FadeUp duration={300} style={{ paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="error" size={17} color={c.err} />
            <T w="b5" s={13} color={c.err} style={{ flex: 1 }}>
              {err}
            </T>
          </FadeUp>
        ) : null}

        {taxiOn ? null : (
          <T w="b5" s={12.5} className="text-text-3" style={{ paddingHorizontal: 6 }}>
            {'Tip: try '}
            <T w="b7" s={12.5} ls={0.04}>
              {BONUS_PROMO.code}
            </T>
            {' for 10% off'}
          </T>
        )}

        <SheetLabel>Your offers</SheetLabel>

        {promos.map((p) => {
          const on = p.code === promo;
          return (
            <FadeUp key={p.code} duration={420}>
              <Press
                onPress={() => {
                  useWallet.getState().setPromo(p.code);
                  closeSheet();
                }}
                scale={0.98}
                haptic="select"
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${p.code}: ${p.t}`}>
                <Animated.View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'stretch',
                    borderRadius: 22,
                    borderWidth: 2,
                    borderColor: on ? c.text1 : c.line,
                    backgroundColor: c.surface2,
                    overflow: 'hidden',
                    transitionProperty: 'borderColor',
                    transitionDuration: 200,
                  }}>
                  <View style={{ width: 80, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                    <Icon name="sell" size={24} color={c.accentInk} />
                    <T w="d8" s={10.5} ls={0.06} color={c.accentInk} numberOfLines={1}>
                      {p.code}
                    </T>
                  </View>
                  <View style={{ flex: 1, minWidth: 0, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <DashedEdge color={c.bg} />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <T w="b6" s={15}>
                        {p.t}
                      </T>
                      <T w="b5" s={12.5} lh={1.35} className="text-text-3">
                        {p.s}
                      </T>
                    </View>
                    <Radio on={on} size={24} />
                  </View>
                </Animated.View>
              </Press>
            </FadeUp>
          );
        })}
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Done" onPress={closeSheet} />
        <SheetTextButton
          title="Don’t use a promotion"
          onPress={() => {
            useWallet.getState().setPromo(null);
            closeSheet();
          }}
        />
      </SheetFooter>
    </>
  );
}
