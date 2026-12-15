import { useState, type ReactNode } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import Animated from 'react-native-reanimated';

import { FadeUp } from '@/components/motion';
import { SheetBody, SheetFooter, SheetHandle } from '@/components/sheet/Sheet';
import { Toggle } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { BRAND_COLORS, BRAND_NAMES, cardBrand, fmtCardNumber, fmtExpiry, luhn, TEST_CARDS, type PayTest } from '@/data/payments';
import { withAlpha } from '@/features/eats/ui';
import { money } from '@/lib/format';
import { checkoutTotals, useEats } from '@/store/eats';
import { closeSheet, toast } from '@/store/ui';
import { useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'card' | 'apple' | 'google' | 'later';

const TABS: [Tab, string, IconName][] = [
  ['card', 'Card', 'credit_card'],
  ['apple', 'Apple Pay', 'phone_iphone'],
  ['google', 'Google Pay', 'g_mobiledata'],
  ['later', 'Pay later', 'event_repeat'],
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Nov 2" for today + `weeks`. */
const inWeeks = (weeks: number) => {
  const d = new Date();
  d.setDate(d.getDate() + weeks * 7);
  return MONTHS[d.getMonth()] + ' ' + d.getDate();
};

const EMPTY = { num: '', exp: '', cvc: '', zip: '', save: true };

/** "Add payment method" — the mock Stripe Payment Element (card / Apple Pay / Google Pay / Pay in 4). */
export default function StripeSheet() {
  const { c } = useTheme();
  const [tab, setTab] = useState<Tab>('card');
  const [card, setCard] = useState(EMPTY);
  const [tried, setTried] = useState(false);
  const total = useEats((s) => checkoutTotals(s, false, 0).total);
  const q4 = money((total || 0) / 4);

  const dg = card.num.replace(/\D/g, '');
  const brand = cardBrand(dg);
  const now = new Date();
  const cy = now.getFullYear() % 100;
  const cm = now.getMonth() + 1;
  const em = +card.exp.slice(0, 2);
  const ey = +card.exp.slice(3, 5);
  const expOk = card.exp.length === 5 && em >= 1 && em <= 12 && (ey > cy || (ey === cy && em >= cm));
  const numOk = dg.length >= 15 && luhn(dg);
  const cvcOk = card.cvc.length >= 3;
  const zipOk = card.zip.length === 5;
  const all = numOk && expOk && cvcOk && zipOk;
  const err =
    !numOk && (dg.length >= 15 || tried)
      ? 'Your card number is invalid.'
      : card.exp.length === 5 && !expOk
        ? 'Your card’s expiration date is in the past.'
        : tried && !expOk
          ? 'Your card’s expiration date is incomplete.'
          : tried && !cvcOk
            ? 'Your card’s security code is incomplete.'
            : tried && !zipOk
              ? 'Your ZIP is incomplete.'
              : '';
  const [bBg, bFg] = BRAND_COLORS[brand];
  const brandBg = bBg === 'surface3' ? c.surface3 : bBg;
  const brandFg = bFg === 'text3' ? c.text3 : bFg;
  const patch = (o: Partial<typeof EMPTY>) => setCard((s) => ({ ...s, ...o }));

  const cta = tab === 'card' ? 'Save card' : tab === 'apple' ? 'Use Apple Pay' : tab === 'google' ? 'Use Google Pay' : 'Choose Pay in 4';
  const ctaIcon: IconName = tab === 'card' ? 'lock' : tab === 'later' ? 'event_repeat' : 'check_circle';

  const submit = () => {
    const w = useWallet.getState();
    const done = () => {
      useEats.getState().set({ ePayErr: '' });
      closeSheet();
    };
    if (tab === 'apple') {
      w.setPay('apple');
      done();
      toast('Apple Pay selected', 'Confirm with Face ID at checkout', 'phone_iphone');
      return;
    }
    if (tab === 'google') {
      w.addMethod({ id: 'gpay', t: 'Google Pay', s: '', icon: 'g_mobiledata', test: 'ok' }, 'first');
      done();
      toast('Google Pay added', 'Ready for checkout', 'check_circle');
      return;
    }
    if (tab === 'later') {
      w.addMethod({ id: 'later', t: 'Pay in 4', s: '4 interest-free payments', icon: 'event_repeat', test: 'ok' });
      done();
      toast('Pay in 4 selected', '4 payments of ' + q4, 'event_repeat');
      return;
    }
    if (!all) {
      setTried(true);
      return;
    }
    const last = dg.slice(-4);
    const name = BRAND_NAMES[brand];
    const test: PayTest = last === '0002' ? 'decline' : last === '3155' ? '3ds' : 'ok';
    w.addCard({ t: name + ' •••• ' + last, s: 'Expires ' + card.exp + (card.save ? ' · saved' : ' · this order only'), test });
    done();
    setCard(EMPTY);
    setTried(false);
    toast('Card added', name + ' •••• ' + last + ' · tokenised by Stripe', 'credit_card');
  };

  const plan = ['Today', inWeeks(2), inWeeks(4), inWeeks(6)];

  return (
    <>
      {/* Header (above the drag strip so Close stays tappable; everything else still drags the sheet). */}
      <View pointerEvents="box-none" style={{ zIndex: 3,  paddingHorizontal: 20, paddingBottom: 12, gap: 14 }}>
        <View pointerEvents="none">
          <SheetHandle />
        </View>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View pointerEvents="none" style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T w="d8" s={22} lh={1.05} ls={-0.02}>
                Add payment method
              </T>
              <View style={{ height: 20, paddingHorizontal: 7, borderRadius: 6, backgroundColor: withAlpha(c.warn, 0.18), justifyContent: 'center' }}>
                <T w="b7" s={10} ls={0.04} color={c.warn}>
                  TEST MODE
                </T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name="lock" size={14} fill color={c.text3} />
              <T w="b5" s={12.5} className="text-text-3">
                Secured by Stripe · PCI-DSS Level 1
              </T>
            </View>
          </View>
          <IconButton icon="close" label="Close" size={40} iconSize={20} onPress={closeSheet} />
        </View>
      </View>

      <SheetBody style={{ paddingTop: 0, gap: 14 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {TABS.map(([k, l, icon]) => {
            const a = tab === k;
            return (
              <Animated.View
                key={k}
                style={{
                  flex: 1,
                  minWidth: 0,
                  borderRadius: 18,
                  borderWidth: 2,
                  borderColor: a ? c.text1 : withAlpha(c.text1, 0),
                  backgroundColor: a ? c.bg : c.surface2,
                  transitionProperty: ['borderColor', 'backgroundColor'],
                  transitionDuration: 200,
                }}>
                <Press
                  onPress={() => setTab(k)}
                  haptic="select"
                  scale={0.96}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: a }}
                  style={{ height: 68, paddingVertical: 10, paddingHorizontal: 12, justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <Icon name={icon} size={21} fill />
                  <T w="b7" s={12} lh={1.1} numberOfLines={2}>
                    {l}
                  </T>
                </Press>
              </Animated.View>
            );
          })}
        </View>

        {tab === 'card' ? (
          <FadeUp key="card" duration={360} style={{ gap: 12 }}>
            <View style={{ gap: 6 }}>
              <T w="b6" s={12.5} className="text-text-2">
                Card information
              </T>
              <Animated.View
                style={{
                  borderRadius: 18,
                  overflow: 'hidden',
                  gap: 1,
                  backgroundColor: c.line,
                  borderWidth: 2,
                  borderColor: err ? c.err : all ? c.ok : withAlpha(c.text1, 0),
                  transitionProperty: 'borderColor',
                  transitionDuration: 200,
                }}>
                <Field>
                  <CardInput
                    value={card.num}
                    onChangeText={(v) => patch({ num: fmtCardNumber(v) })}
                    placeholder="1234 1234 1234 1234"
                    autoComplete="cc-number"
                    accessibilityLabel="Card number"
                    maxLength={19}
                  />
                  <Animated.View
                    style={{
                      height: 24,
                      minWidth: 38,
                      paddingHorizontal: 6,
                      borderRadius: 5,
                      backgroundColor: brandBg,
                      alignItems: 'center',
                      justifyContent: 'center',
                      transitionProperty: 'backgroundColor',
                      transitionDuration: 250,
                    }}>
                    <T w="d8" s={9.5} ls={0.06} color={brandFg}>
                      {brand}
                    </T>
                  </Animated.View>
                </Field>
                <View style={{ flexDirection: 'row', gap: 1, backgroundColor: c.line }}>
                  <Field style={{ flex: 1 }}>
                    <CardInput
                      value={card.exp}
                      onChangeText={(v) => patch({ exp: fmtExpiry(v) })}
                      placeholder="MM / YY"
                      autoComplete="cc-exp"
                      accessibilityLabel="Expiry date"
                      maxLength={5}
                    />
                  </Field>
                  <Field style={{ flex: 1 }}>
                    <CardInput
                      value={card.cvc}
                      onChangeText={(v) => patch({ cvc: v.replace(/\D/g, '').slice(0, 4) })}
                      placeholder="CVC"
                      autoComplete="cc-csc"
                      accessibilityLabel="Security code"
                      maxLength={4}
                    />
                    <Icon name="credit_card" size={20} color={c.text3} />
                  </Field>
                </View>
              </Animated.View>
              {err ? (
                <FadeUp key={err} duration={260} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="error" size={16} color={c.err} />
                  <T w="b5" s={12.5} color={c.err} style={{ flex: 1 }}>
                    {err}
                  </T>
                </FadeUp>
              ) : null}
            </View>

            <View style={{ gap: 6 }}>
              <T w="b6" s={12.5} className="text-text-2">
                Billing
              </T>
              <View style={{ borderRadius: 18, overflow: 'hidden', flexDirection: 'row', gap: 1, backgroundColor: c.line }}>
                <Field style={{ flex: 1.4 }}>
                  <T w="b6" s={15} style={{ flex: 1 }} numberOfLines={1}>
                    United States
                  </T>
                  <Icon name="expand_more" size={20} color={c.text3} />
                </Field>
                <Field style={{ flex: 1 }}>
                  <CardInput
                    value={card.zip}
                    onChangeText={(v) => patch({ zip: v.replace(/\D/g, '').slice(0, 5) })}
                    placeholder="ZIP"
                    autoComplete="postal-code"
                    accessibilityLabel="ZIP code"
                    maxLength={5}
                  />
                </Field>
              </View>
            </View>

            <Press
              onPress={() => patch({ save: !card.save })}
              haptic="select"
              scale={1}
              accessibilityRole="switch"
              accessibilityState={{ checked: card.save }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 18, backgroundColor: c.surface2 }}>
              <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="bookmark_added" size={21} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b6" s={15}>
                  Save for faster checkout
                </T>
                <T w="b5" s={12.5} lh={1.35} className="text-text-3">
                  Securely stored by Stripe for future Milliy payments
                </T>
              </View>
              <Toggle on={card.save} />
            </Press>

            <View style={{ gap: 8, padding: 14, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.lineStrong }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="science" size={17} color={c.text2} />
                <T w="b7" s={12} className="text-text-2">
                  Stripe test cards · tap to fill
                </T>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {TEST_CARDS.map((tc) => (
                  <Press
                    key={tc.n}
                    onPress={() => {
                      setCard({ num: tc.full, exp: '12/29', cvc: '123', zip: '94110', save: true });
                      setTried(false);
                    }}
                    haptic="select"
                    scale={0.95}
                    accessibilityRole="button"
                    accessibilityLabel={'Fill test card ' + tc.n + ', ' + tc.l}
                    style={{ height: 34, paddingHorizontal: 10, borderRadius: 12, backgroundColor: c.surface2, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c[tc.tone] }} />
                    <T w="b7" s={12} ls={0.04} tnum>
                      {tc.n}
                    </T>
                    <T w="b6" s={12}>
                      {tc.l}
                    </T>
                  </Press>
                ))}
              </View>
            </View>
          </FadeUp>
        ) : null}

        {tab === 'apple' || tab === 'google' ? (
          <FadeUp key="wallet" duration={360} style={{ gap: 12 }}>
            <View style={{ padding: 22, borderRadius: 24, backgroundColor: '#000000', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: '#1E1E1E', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={tab === 'apple' ? 'phone_iphone' : 'g_mobiledata'} size={32} fill color="#FFFFFF" />
              </View>
              <T w="d8" s={20} color="#FFFFFF">
                {tab === 'apple' ? 'Apple Pay' : 'Google Pay'}
              </T>
              <T w="b5" s={13} lh={1.5} center color="rgba(255,255,255,0.7)" style={{ maxWidth: 260 }}>
                {tab === 'apple'
                  ? 'Confirm with Face ID. Your billing and shipping details  come from Wallet.'
                  : 'Pay with any card saved to your Google account.'}
              </T>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
              <Icon name="fingerprint" size={22} color={c.text2} />
              <T w="b5" s={12.5} lh={1.45} className="text-text-2" style={{ flex: 1 }}>
                Your card number is never shared with Milliy — only a secure token.
              </T>
            </View>
          </FadeUp>
        ) : null}

        {tab === 'later' ? (
          <FadeUp key="later" duration={360} style={{ gap: 12 }}>
            <View style={{ padding: 18, borderRadius: 24, backgroundColor: c.accentSoft, gap: 6 }}>
              <T w="d8" s={22} lh={1.1} ls={-0.02}>
                {'4 interest-free payments of ' + q4}
              </T>
              <T w="b5" s={13} className="text-text-2">
                No fees when you pay on time. Soft credit check only.
              </T>
            </View>
            <View style={{ borderRadius: 22, overflow: 'hidden', gap: 1, backgroundColor: c.line }}>
              {plan.map((w, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: c.surface2 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: i === 0 ? c.inv : c.bg, alignItems: 'center', justifyContent: 'center' }}>
                    <T w="d8" s={12} color={i === 0 ? c.invInk : c.text1}>
                      {String(i + 1)}
                    </T>
                  </View>
                  <T w="b6" s={15} style={{ flex: 1 }}>
                    {i === 0 ? 'Due today' : w}
                  </T>
                  <T w="b7" s={14.5}>
                    {q4}
                  </T>
                </View>
              ))}
            </View>
          </FadeUp>
        ) : null}
      </SheetBody>

      <SheetFooter>
        <Animated.View style={{ opacity: tab !== 'card' || all ? 1 : 0.45, transitionProperty: 'opacity', transitionDuration: 200 }}>
          <Press
            onPress={submit}
            accessibilityRole="button"
            accessibilityState={{ disabled: tab === 'card' && !all }}
            haptic="medium"
            scale={0.98}
            style={{ height: 58, borderRadius: 18, backgroundColor: c.inv, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Icon name={ctaIcon} size={20} fill color={c.invInk} />
            <T w="b7" s={16.5} color={c.invInk}>
              {cta}
            </T>
          </Press>
        </Animated.View>
        <T w="b5" s={11} center className="text-text-3">
          By adding a method you authorise Milliy to charge it for orders and rides.
        </T>
      </SheetFooter>
    </>
  );
}

/** One cell of the card-information / billing box (56pt, --surface-2). */
function Field({ children, style }: { children: ReactNode; style?: { flex: number } }) {
  const { c } = useTheme();
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 56, backgroundColor: c.surface2 }, style]}>{children}</View>;
}

function CardInput(props: Omit<TextInputProps, 'style'>) {
  const { c } = useTheme();
  return (
    <TextInput
      keyboardType="number-pad"
      placeholderTextColor={c.text3}
      selectionColor={c.text1}
      {...props}
      style={{
        flex: 1,
        minWidth: 0,
        height: '100%',
        padding: 0,
        fontFamily: 'Figtree_600SemiBold',
        fontSize: 16,
        letterSpacing: 0.48,
        fontVariant: ['tabular-nums'],
        color: c.text1,
      }}
    />
  );
}
