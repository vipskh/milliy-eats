import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { HeroCard } from '@/components/ui/misc';
import { T } from '@/components/ui/text';
import { EmptyCard } from '@/features/eats/ui';
import { money } from '@/lib/format';
import { useT, type I18nKey } from '@/lib/i18n';
import { taxi, TaxiError, type EatsWallet } from '@/services/taxi';
import { useEats } from '@/store/eats';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const KIND_ICON: Record<EatsWallet['entries'][number]['kind'], IconName> = {
  topup: 'add_card',
  commission: 'receipt_long',
  commission_reversal: 'undo',
  adjustment: 'tune',
};

/** dd.mm hh:mm */
const when = (at: number) => {
  const d = new Date(at * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * The restaurant's wallet (Milliy's Wallet screen, features/account/WalletBody.tsx): the balance card, then the ledger as a list
 * group — top-ups in, the commission of each delivered order out. Milliy tops it up (the admin), so there is no "Add funds" here.
 */
export default function RestWalletScreen() {
  const { c } = useTheme();
  const t = useT();
  const restId = Number(useLocalSearchParams<{ rid: string }>().rid);
  const rest = useEats((s) => s.rests.find((r) => r.id === restId));
  const [w, setW] = useState<EatsWallet | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setW(await taxi.eatsWallet(restId));
    } catch (e) {
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    }
  }, [restId, t]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const balance = w?.balance ?? rest?.wallet_balance ?? 0;
  const pct = w?.commission_pct ?? rest?.commission_pct ?? 0;

  return (
    <Screen
      header={<ScreenHeader title={t('wWallet')} />}
      scrollProps={{
        refreshControl: (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        ),
      }}>
      <HeroCard style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 56, opacity: 0.75 }}>
          <Icon name="account_balance_wallet" size={18} color={c.invInk} />
          <T w="b7" s={12} ls={0.1} upper color={c.invInk} numberOfLines={1}>
            {rest?.name ?? t('wBalance')}
          </T>
        </View>
        <T w="d8" s={42} lh={1} ls={-0.04} color={balance < 0 ? c.err : c.invInk} tnum numberOfLines={1} adjustsFontSizeToFit>
          {money(balance)}
        </T>
        <T w="b5" s={13.5} lh={1.4} color={c.invInk} style={{ opacity: 0.75 }}>
          {t('wCommission') + ' ' + pct + '% · ' + t('wLede')}
        </T>
      </HeroCard>

      {balance < 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.errSoft }}>
          <Icon name="error" size={21} fill color={c.err} />
          <T w="b6" s={13.5} lh={1.4} color={c.err} style={{ flex: 1 }}>
            {t('wNegative')}
          </T>
        </View>
      ) : null}

      <SectionLabel>{t('wLines')}</SectionLabel>
      {w && w.entries.length === 0 ? <EmptyCard icon="receipt_long" title={t('wNone')} sub={t('wNoneSub')} /> : null}
      {w && w.entries.length ? (
        <ListGroup>
          {w.entries.map((e) => (
            <ListRow
              key={e.id}
              icon={KIND_ICON[e.kind]}
              tileBg={e.amount > 0 ? c.accent : undefined}
              tileFg={e.amount > 0 ? c.accentInk : undefined}
              title={t(('wk_' + e.kind) as I18nKey)}
              sub={[e.number, e.note && e.note !== e.number ? e.note : '', when(e.created_at)].filter(Boolean).join(' · ')}
              trailing={
                <T w="b7" s={14.5} color={e.amount > 0 ? c.ok : c.text1} tnum>
                  {(e.amount > 0 ? '+' : '−') + money(Math.abs(e.amount))}
                </T>
              }
            />
          ))}
        </ListGroup>
      ) : null}
    </Screen>
  );
}
