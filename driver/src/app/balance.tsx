import { useEffect } from 'react';
import { View } from 'react-native';

import { Screen, ScreenHeader } from '@/components/ui/layout';
import { T } from '@/components/ui/text';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useDrive } from '@/store/drive';
import { useTheme } from '@/theme/ThemeProvider';

const when = (t: number) => new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The driver's balance: what the service owes him or he owes it (commission, wallet trips, payments at the office), and the list of changes. */
export default function BalanceScreen() {
  const { c } = useTheme();
  const t = useT();
  const b = useDrive((s) => s.balance);

  useEffect(() => {
    void useDrive.getState().loadBalance();
  }, []);

  const label = (kind: string) => (kind === 'trip' ? t('ledgerTrip') : kind === 'payout' ? t('ledgerPayout') : t('ledgerTopup'));

  return (
    <Screen header={<ScreenHeader title={t('balance')} />} contentStyle={{ gap: 14 }}>
      <View style={{ padding: 20, borderRadius: 24, backgroundColor: b && !b.can_work ? c.errSoft : c.surface2, gap: 8 }}>
        <T w="b7" s={12} className="text-text-3" upper ls={0.08}>
          {t('balanceSub')}
        </T>
        <T w="d8" s={38} lh={1.05} ls={-0.03} tnum color={b && b.balance < 0 ? c.err : undefined}>
          {money(b?.balance ?? 0)}
        </T>
        {b ? (
          <T w="b5" s={13} lh={1.45} className="text-text-2">
            {b.can_work ? t('minBalanceNote', { min: String(b.min_balance) }) : t('lowBalanceWarn')}
          </T>
        ) : null}
      </View>

      {b && b.entries.length === 0 ? (
        <T w="b5" s={14} className="text-text-3" center style={{ paddingTop: 20 }}>
          {t('noEntries')}
        </T>
      ) : null}
      {b?.entries.map((e) => (
        <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T w="b6" s={15} numberOfLines={1}>
              {label(e.kind)}
              {e.booking_id ? ' · T' + (1000 + e.booking_id) : ''}
            </T>
            <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
              {when(e.created_at) + (e.note ? ' · ' + e.note : '')}
            </T>
          </View>
          <T w="d8" s={16} tnum color={e.amount < 0 ? c.err : c.ok}>
            {(e.amount > 0 ? '+ ' : '− ') + money(Math.abs(e.amount))}
          </T>
        </View>
      ))}
    </Screen>
  );
}
