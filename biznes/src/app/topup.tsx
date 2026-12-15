import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/ui/controls';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup } from '@/components/ui/list';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { Field } from '@/features/account/ui';
import { grouped, money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useOwner } from '@/store/owner';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const AMOUNTS = [100000, 300000, 500000, 1000000];

/** Top up the wallet: an amount, then the Click page opens; back in the app the payment is checked and the wallet reloaded. */
export default function TopUpScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const biz = useApp((s) => s.biz);
  const price = useOwner((s) => (biz === 'studio' ? s.me?.studio_sub_price : s.me?.sub_price) ?? 0);
  const [amount, setAmount] = useState(String(price || AMOUNTS[1]));
  const [busy, setBusy] = useState(false);
  const n = Number(amount.replace(/\D/g, '')) || 0;
  const ok = n >= 1000;

  const pay = async () => {
    if (!ok || busy) return;
    setBusy(true);
    try {
      const p = await taxi.topup(n);
      await WebBrowser.openBrowserAsync(p.url);
      // the browser is closed: did the money arrive? (Click calls the server; it can take a moment)
      let st = (await taxi.topupStatus(p.id)).status;
      for (let i = 0; i < 3 && st !== 'paid' && st !== 'cancelled'; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        st = (await taxi.topupStatus(p.id)).status;
      }
      await Promise.all([useOwner.getState().load(), useOwner.getState().loadWallet()]);
      if (st === 'paid') {
        toast(t('paidT'), money(n), 'account_balance_wallet');
        router.back();
      } else toast(t('notPaid'), undefined, 'info');
    } catch (e) {
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      keyboard
      header={<ScreenHeader title={t('topUpTitle')} />}
      footer={
        <BottomBar>
          <Button title={t('payClick')} onPress={pay} radius={16} fontSize={16.5} disabled={busy} dim={!ok} />
        </BottomBar>
      }>
      <ListGroup>
        <Field label={t('fPrice')} value={grouped(amount)} onChangeText={(v) => setAmount(v.replace(/\D/g, '').slice(0, 9))} keyboardType="number-pad" size={22} />
      </ListGroup>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {AMOUNTS.map((a) => (
          <Chip key={a} label={money(a)} on={n === a} onPress={() => setAmount(String(a))} />
        ))}
      </View>
      <T w="b5" s={13} lh={1.4} color={c.text3} style={{ paddingHorizontal: 4 }}>
        {t('topUpSub')}
      </T>
    </Screen>
  );
}
