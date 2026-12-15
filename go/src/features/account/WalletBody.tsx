import { LAYM_ON } from '@/lib/features';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { LaymMark } from '@/components/ui/LaymMark';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { AddTile, HeroCard, PayTile } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { grouped, money } from '@/lib/format';
import { loadWallet } from '@/services/sync';
import { taxiOn } from '@/services/taxi';
import { closeSheet, openSheet, toast } from '@/store/ui';
import { useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Milliy's Wallet: the balance card with Add funds, the payment methods, vouchers (Laym in the taxi). Shown by the Wallet screen and by
 * the wallet sheet (the laym on the home screen opens it); `inSheet` closes the sheet before going to another screen.
 */
export function WalletBody({ inSheet }: { inSheet?: boolean }) {
  const router = useRouter();
  const { c } = useTheme();
  const pays = useWallet((s) => s.pays);
  const pay = useWallet((s) => s.pay);
  const promo = useWallet((s) => s.promo);
  const promoCount = useWallet((s) => s.promos.length);
  const milliyCash = useWallet((s) => s.milliyCash);
  const laym = useWallet((s) => s.laym);
  const laymPct = useWallet((s) => s.laymPct);
  const passOn = useWallet((s) => s.passUntil * 1000 > Date.now());
  const go = (href: '/promotions' | '/profile/business' | '/pass') => {
    if (inSheet) closeSheet();
    router.push(href);
  };

  useEffect(() => {
    if (taxiOn) void loadWallet();
  }, []);

  const addFunds = () => {
    if (taxiOn) {
      toast('Hamyonni to‘ldirish', 'Ofisda yoki administrator orqali to‘ldiring', 'account_balance_wallet');
      return;
    }
    useWallet.getState().topUp(25);
    toast('Milliy Cash topped up', '$25.00 added from Visa •••• 4242', 'account_balance_wallet');
  };
  const gift = () => {
    useWallet.getState().topUp(15);
    toast('Gift card redeemed', '$15.00 added to Milliy Cash', 'redeem');
  };

  return (
    <View style={{ gap: 14 }}>
      {/* the taxi wallet holds laym only (trips by card are paid on Click's page): the card shows it (not while Lime is off) */}
      {taxiOn && LAYM_ON ? (
        <HeroCard style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 56 }}>
            <LaymMark size={20} />
            <T w="b7" s={12} ls={0.1} upper color={c.invInk} style={{ opacity: 0.75 }}>
              Lime
            </T>
          </View>
          <T w="d8" s={46} lh={1} ls={-0.04} color={c.invInk} tnum>
            {grouped(laym)}
          </T>
          <T w="b5" s={13.5} color={c.invInk} style={{ opacity: 0.75 }}>
            {passOn ? laymPct + '% Lime from every order' : 'Only Milliy Pass members collect Lime'}
          </T>
          {passOn ? null : (
            <Press
              onPress={() => go('/pass')}
              accessibilityRole="button"
              accessibilityLabel="Milliy Pass"
              style={{ alignSelf: 'flex-start', height: 42, paddingHorizontal: 16, borderRadius: 21, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="workspace_premium" size={19} />
              <T w="b7" s={14}>
                Milliy Pass
              </T>
            </Press>
          )}
        </HeroCard>
      ) : (
      <HeroCard style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 56, opacity: 0.75 }}>
          <Icon name="account_balance_wallet" size={18} color={c.invInk} />
          <T w="b7" s={12} ls={0.1} upper color={c.invInk}>
            {taxiOn ? 'Hamyon' : 'Milliy Cash'}
          </T>
        </View>
        <T w="d8" s={46} lh={1} ls={-0.04} color={c.invInk} tnum>
          {money(milliyCash)}
        </T>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Press
            onPress={addFunds}
            accessibilityRole="button"
            accessibilityLabel="Add funds"
            style={{ height: 42, paddingHorizontal: 16, borderRadius: 21, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="add" size={19} />
            <T w="b7" s={14}>
              Add funds
            </T>
          </Press>
          {taxiOn ? null : <Press
            onPress={gift}
            accessibilityRole="button"
            accessibilityLabel="Gift card"
            style={{
              height: 42,
              paddingHorizontal: 16,
              borderRadius: 21,
              borderWidth: 1,
              borderColor: 'rgba(127,127,127,0.4)',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
            }}>
            <Icon name="redeem" size={19} color={c.invInk} />
            <T w="b7" s={14} color={c.invInk}>
              Gift card
            </T>
          </Press>}
        </View>
      </HeroCard>
      )}

      <SectionLabel>Payment methods</SectionLabel>
      <ListGroup>
        {pays.map((p) => (
          <ListRow
            key={p.id}
            leading={<PayTile method={p} />}
            title={p.t}
            sub={p.id === 'kcash' && !taxiOn ? `${money(milliyCash)} available` : p.s}
            trailing={{ radio: p.id === pay }}
            onPress={() => {
              useWallet.getState().setPay(p.id);
              toast('Default updated', p.t, 'check_circle');
            }}
          />
        ))}
        {taxiOn ? null : (
          <ListRow
            leading={
              <AddTile>
                <Icon name="add" size={18} />
              </AddTile>
            }
            title="Add payment method"
            sub="Card, PayPal or Venmo"
            trailing="none"
            onPress={() => openSheet('addCard')}
          />
        )}
      </ListGroup>

      {taxiOn ? null : (
      <>
      <SectionLabel>Vouchers & profiles</SectionLabel>
      <ListGroup>
        {(
          <ListRow
            icon="sell"
            tileBg={c.accent}
            tileFg={c.accentInk}
            title="Promotions"
            sub={promo ? `${promo} applies to your next ride` : `${promoCount} active`}
            onPress={() => go('/promotions')}
          />
        )}
        <ListRow icon="work" title="Business profile" sub="Expense work rides and meals" onPress={() => go('/profile/business')} />
      </ListGroup>
      </>
      )}
    </View>
  );
}
