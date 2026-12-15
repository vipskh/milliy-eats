import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { View } from 'react-native';

import { SheetBody, SheetFooter, SheetHeader, SheetIn } from '@/components/sheet/Sheet';
import { Icon } from '@/components/ui/icon';
import { ListGroup } from '@/components/ui/list';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { fmtCardNumber, fmtExpiry } from '@/data/payments';
import { Field } from '@/features/account/ui';
import { fullName, useApp } from '@/store/app';
import { closeSheet, toast } from '@/store/ui';
import { useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';

type Card = { num: string; exp: string; cvv: string; zip: string };

const EMPTY: Card = { num: '', exp: '', cvv: '', zip: '' };

/** Brand label printed on the card preview (`card.brand` in the prototype). */
const previewBrand = (d: string) => (d.startsWith('4') ? 'VISA' : /^5/.test(d) ? 'MASTERCARD' : /^3/.test(d) ? 'AMEX' : 'CARD');
/** Brand name used for the saved payment method. */
const savedBrand = (d: string) => (d.startsWith('4') ? 'Visa' : /^5/.test(d) ? 'Mastercard' : 'Card');

/** "Add a card" sheet: live card preview, scan, number / expiry / CVV / ZIP and Save card. */
export default function AddCardSheet() {
  const { c } = useTheme();
  const user = useApp((s) => s.user);
  const [card, setCard] = useState<Card>(EMPTY);
  const set = (o: Partial<Card>) => setCard((x) => ({ ...x, ...o }));

  const digits = card.num.replace(/\D/g, '');
  const ok = digits.length >= 15 && card.exp.length === 5 && card.cvv.length >= 3;
  const shownNum = (digits + '••••••••••••••••').slice(0, 16).replace(/(.{4})/g, '$1 ').trim();

  const scan = () => {
    setCard({ num: '4111 1111 1111 1234', exp: '09/29', cvv: '', zip: '94110' });
    toast('Card scanned', 'Add your CVV to finish', 'photo_camera');
  };

  const save = () => {
    if (!ok) return;
    const b = savedBrand(digits);
    const label = b + ' •••• ' + digits.slice(-4);
    useWallet.getState().addCard({ t: label, s: 'Personal · Expires ' + card.exp });
    setCard(EMPTY);
    closeSheet();
    toast('Card added', label + ' is now your default', 'credit_card');
  };

  return (
    <>
      <SheetHeader icon="credit_card" tone="surface" title="Add a card" sub="Debit or credit · Visa, Mastercard, Amex" />
      <SheetBody>
        <SheetIn delay={80}>
          <View style={{ borderRadius: 24, boxShadow: '0px 20px 40px rgba(0,0,0,0.3)' }}>
            <View
              style={{
                height: 196,
                borderRadius: 24,
                padding: 20,
                backgroundColor: '#0E0E0E',
                justifyContent: 'space-between',
                overflow: 'hidden',
              }}>
              <View style={{ position: 'absolute', right: -60, top: -80, width: 200, height: 200, borderRadius: 100, backgroundColor: c.accent }} />
              <View
                style={{
                  position: 'absolute',
                  left: -40,
                  bottom: -90,
                  width: 180,
                  height: 180,
                  borderRadius: 90,
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.12)',
                }}
              />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>
                  <T w="d8" s={18} lh={1} ls={-0.03} color="#FFFFFF">
                    Milliy
                  </T>
                  <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: c.accent, marginBottom: 2 }} />
                </View>
                <T w="d8" s={14} ls={0.1} color={c.accentInk}>
                  {previewBrand(digits)}
                </T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <LinearGradient colors={['#D9C690', '#A88E52']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 40, height: 30, borderRadius: 6 }} />
                <Icon name="contactless" size={22} color="#FFFFFF" style={{ opacity: 0.7 }} />
              </View>
              <T w="b6" s={20} ls={0.14} tnum color="#FFFFFF" numberOfLines={1}>
                {shownNum}
              </T>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T w="b6" s={12} ls={0.1} upper color="#FFFFFF" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {fullName(user)}
                </T>
                <T w="b6" s={12} ls={0.1} color="#FFFFFF" tnum>
                  {card.exp || 'MM/YY'}
                </T>
              </View>
            </View>
          </View>
        </SheetIn>

        <SheetIn delay={130}>
          <Press
            onPress={scan}
            scale={0.98}
            accessibilityRole="button"
            accessibilityLabel="Scan card with camera"
            style={{
              height: 48,
              borderRadius: 16,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: c.lineStrong,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}>
            <Icon name="photo_camera" size={20} />
            <T w="b6" s={14.5}>
              Scan card with camera
            </T>
          </Press>
        </SheetIn>

        <SheetIn delay={180}>
          <ListGroup>
            <Field
              label="Card number"
              value={card.num}
              onChangeText={(t) => set({ num: fmtCardNumber(t) })}
              placeholder="1234 5678 9012 3456"
              keyboardType="number-pad"
              textContentType="creditCardNumber"
              autoComplete="cc-number"
              size={16.5}
              numeric
            />
            <View style={{ flexDirection: 'row', gap: 1 }}>
              <Field
                label="Expiry"
                value={card.exp}
                onChangeText={(t) => set({ exp: fmtExpiry(t) })}
                placeholder="MM/YY"
                keyboardType="number-pad"
                autoComplete="cc-exp"
                size={16.5}
                numeric
                style={{ flex: 1 }}
              />
              <Field
                label="CVV"
                value={card.cvv}
                onChangeText={(t) => set({ cvv: t.replace(/\D/g, '').slice(0, 4) })}
                placeholder="123"
                keyboardType="number-pad"
                autoComplete="cc-csc"
                size={16.5}
                numeric
                style={{ flex: 1 }}
              />
              <Field
                label="ZIP"
                value={card.zip}
                onChangeText={(t) => set({ zip: t.replace(/\D/g, '').slice(0, 5) })}
                placeholder="94110"
                keyboardType="number-pad"
                textContentType="postalCode"
                autoComplete="postal-code"
                size={16.5}
                numeric
                style={{ flex: 1 }}
              />
            </View>
          </ListGroup>
        </SheetIn>

        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: 4 }}>
          <Icon name="lock" size={17} fill color={c.ok} />
          <T w="b5" s={12.5} lh={1.45} className="text-text-3" style={{ flex: 1 }}>
            Encrypted end-to-end. A temporary $1 hold verifies your card.
          </T>
        </View>
      </SheetBody>
      <SheetFooter>
        <Button title="Save card" icon="lock" onPress={save} dim={!ok} height={58} radius={18} fontSize={16.5} />
      </SheetFooter>
    </>
  );
}
