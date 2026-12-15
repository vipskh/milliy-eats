import { useEffect } from 'react';
import { View } from 'react-native';

import { Screen, ScreenHeader } from '@/components/ui/layout';
import { T } from '@/components/ui/text';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useDrive } from '@/store/drive';
import { useTheme } from '@/theme/ThemeProvider';
import type { Totals } from '@/services/taxi';

const km = (m: number) => (m / 1000).toFixed(1) + ' km';

function Block({ title, tt }: { title: string; tt?: Totals }) {
  const { c } = useTheme();
  const t = useT();
  const z: Totals = tt ?? { trips: 0, fare: 0, commission: 0, net: 0, distance_m: 0 };
  return (
    <View style={{ padding: 18, borderRadius: 22, backgroundColor: c.surface2, gap: 12 }}>
      <T w="b7" s={12} className="text-text-3" upper ls={0.08}>
        {title}
      </T>
      <T w="d8" s={34} lh={1.05} ls={-0.03} tnum>
        {money(z.net)}
      </T>
      <T w="b5" s={13} className="text-text-3">
        {t('netEarned')}
      </T>
      <View style={{ height: 1, backgroundColor: c.line }} />
      <Line label={t('trips')} value={String(z.trips)} />
      <Line label={t('cash')} value={money(z.fare)} />
      {/* drivers on subscriptions pay no commission: the line only when one was taken */}
      {z.commission > 0 ? <Line label={t('commission')} value={'− ' + money(z.commission)} /> : null}
      <Line label={t('distance')} value={km(z.distance_m)} />
    </View>
  );
}
function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <T w="b5" s={14.5} className="text-text-2">
        {label}
      </T>
      <T w="b7" s={14.5} tnum>
        {value}
      </T>
    </View>
  );
}

/** Earnings: today and the last seven days, with the service's commission taken off. */
export default function Earnings() {
  const t = useT();
  const earn = useDrive((s) => s.earnings);
  useEffect(() => {
    void useDrive.getState().loadEarnings();
  }, []);
  return (
    <Screen header={<ScreenHeader title={t('earnings')} />}>
      <Block title={t('today')} tt={earn?.today} />
      <Block title={t('last7')} tt={earn?.week} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
        <T w="b5" s={14.5} className="text-text-2">
          {t('acceptancePct')}
        </T>
        <T w="b7" s={14.5}>
          {earn?.acceptance_pct == null ? '—' : earn.acceptance_pct + '%'}
        </T>
      </View>
    </Screen>
  );
}
