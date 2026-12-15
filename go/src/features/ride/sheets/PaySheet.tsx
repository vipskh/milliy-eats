import { LAYM_ON } from '@/lib/features';
import { taxiOn } from '@/services/taxi';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Radio, Toggle } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { ListGroup, ListRow } from '@/components/ui/list';
import { AddTile, PayTile } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { LaymMark } from '@/components/ui/LaymMark';
import { grouped, money } from '@/lib/format';
import { closeSheet, openSheet, toast } from '@/store/ui';
import { paysByCard, useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetCTA, SheetLabel } from './SheetParts';

/** Pay with: Milliy Cash toggle, payment methods (radio), add method, business-profile nudge. */
export default function PaySheet() {
  const router = useRouter();
  const { c } = useTheme();
  const pays = useWallet((s) => s.pays);
  const pay = useWallet((s) => s.pay);
  const useCash = useWallet((s) => s.useCash);
  const milliyCash = useWallet((s) => s.milliyCash);
  const laym = useWallet((s) => s.laym);
  const useLaym = useWallet((s) => s.useLaym);
  const laymPct = useWallet((s) => s.laymPct);
  const card = useWallet(paysByCard);

  return (
    <>
      <RideSheetHeader icon="account_balance_wallet" tone="surface" title="Pay with" sub="Choose how to pay for this trip" />
      <SheetBody>
        {taxiOn && LAYM_ON ? (
          <SheetIn delay={90}>
            <Press
              onPress={() => {
                if (!card) return toast('Bonus', 'Pay by card to use it', 'lock');
                useWallet.getState().toggleLaym();
                if (useWallet.getState().useLaym && laym <= 0) toast('No bonus yet', 'Only Milliy Pass members collect Lime', 'redeem');
              }}
              scale={0.98}
              haptic="select"
              accessibilityRole="switch"
              accessibilityState={{ checked: card && useLaym, disabled: !card }}
              accessibilityLabel="Bonus"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: c.inv }}>
              <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                <LaymMark size={30} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T w="b7" s={15} color={c.invInk}>
                  Bonus
                </T>
                <T w="b5" s={12.5} color={c.invInk} style={{ opacity: 0.7 }}>
                  {card ? grouped(laym) + ' Lime' : 'Pay by card to use it'}
                </T>
              </View>
              {/* paying cash, the bonus is locked: a card (or the wallet) below opens it */}
              {card ? <Toggle on={useLaym} /> : <Icon name="lock" size={22} color={c.invInk} />}
            </Press>
          </SheetIn>
        ) : (
        <SheetIn delay={90}>
          <Press
            onPress={() => useWallet.getState().toggleCash()}
            scale={0.98}
            haptic="select"
            accessibilityRole="switch"
            accessibilityState={{ checked: useCash }}
            accessibilityLabel="Apply Milliy Cash"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: c.inv }}>
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="toll" size={21} fill color={c.accentInk} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T w="b7" s={15} color={c.invInk}>
                Apply Milliy Cash
              </T>
              <T w="b5" s={12.5} color={c.invInk} style={{ opacity: 0.7 }}>
                {money(milliyCash) + ' available · used first'}
              </T>
            </View>
            <Toggle on={useCash} />
          </Press>
        </SheetIn>
        )}

        <SheetLabel>Payment methods</SheetLabel>

        <SheetIn delay={150}>
          <ListGroup>
            {pays.map((p) => (
              <ListRow
                key={p.id}
                leading={<PayTile method={p} width={48} height={34} radius={9} />}
                title={p.t}
                sub={p.s}
                minHeight={62}
                trailing={<Radio on={p.id === pay} size={24} />}
                onPress={() => {
                  useWallet.getState().setPay(p.id);
                  closeSheet();
                }}
              />
            ))}
            {taxiOn ? null : (
            <ListRow
              leading={
                <AddTile width={48} height={34} radius={9}>
                  <Icon name="add" size={19} />
                </AddTile>
              }
              title="Add payment method"
              sub="Card, PayPal or Venmo"
              minHeight={62}
              onPress={() => openSheet('addCard')}
            />
            )}
          </ListGroup>
        </SheetIn>

        {taxiOn ? null : (
        <SheetIn delay={210}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.surface2 }}>
            <Icon name="work" size={20} color={c.text3} />
            <T w="b5" s={13} className="text-text-2" style={{ flex: 1 }}>
              Riding for work? Switch to your business profile.
            </T>
            <Press
              onPress={() => {
                closeSheet();
                router.push('/profile/business');
              }}
              scale={0.95}
              accessibilityRole="button"
              accessibilityLabel="Switch to business profile"
              style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: c.bg, justifyContent: 'center' }}>
              <T w="b6" s={12.5}>
                Switch
              </T>
            </Press>
          </View>
        </SheetIn>
        )}
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Done" onPress={closeSheet} />
      </SheetFooter>
    </>
  );
}
