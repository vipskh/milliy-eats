import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { KV } from '@/components/ui/list';
import { Screen, ScreenHeader, useBottomPad } from '@/components/ui/layout';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { DashedRule, RouteStops } from '@/features/trip/parts';
import { fareLines, useTrip, withTip } from '@/features/trip/trip';
import { mi, money } from '@/lib/format';
import { taxiOn } from '@/services/taxi';
import { useApp } from '@/store/app';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Trip receipt. `?tip=` previews a tip chosen on the rating screen before it is submitted. */
export default function ReceiptScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const { id, tip } = useLocalSearchParams<{ id: string; tip?: string }>();
  const base = useTrip(id, 'last');
  const t = tip !== undefined && !Number.isNaN(Number(tip)) ? withTip(base, Number(tip)) : base;
  const first = useApp((s) => s.user.first);
  const email = useApp((s) => s.user.email);
  const total = money(t.price);
  const bottom = useBottomPad(34);

  return (
    <Screen
      bg="surface2"
      header={<ScreenHeader title="Receipt" titleSize={18} backVariant="bg" style={{ paddingBottom: 10 }} />}
      contentStyle={{ paddingTop: 6, paddingHorizontal: 16, paddingBottom: bottom, gap: 12 }}>
      <View style={{ paddingVertical: 22, paddingHorizontal: 20, borderRadius: 22, backgroundColor: c.bg, gap: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} accessibilityLabel="Milliy">
            <T w="d8" s={22} ls={-0.03}>
              Milliy
            </T>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent, marginTop: 8 }} />
          </View>
          <T w="b5" s={13} className="text-text-3">
            {t.date}
          </T>
        </View>
        <T w="b5" s={15} className="text-text-2">
          {'Thanks for riding, ' + first}
        </T>
        <T w="d8" s={44} lh={1} ls={-0.03}>
          {total}
        </T>
        <View style={{ gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line }}>
          {fareLines(t).map((r) => (
            <KV key={r.l} l={r.l} v={r.v} />
          ))}
          <View style={{ gap: 10 }}>
            <DashedRule />
            <KV l="Total" v={total} bold />
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.surface2 }}>
          <Icon name="credit_card" size={22} />
          <T w="b6" s={14.5} style={{ flex: 1 }} numberOfLines={1}>
            {t.pay}
          </T>
          <T w="b6" s={14.5}>
            {total}
          </T>
        </View>
      </View>
      <View style={{ padding: 20, borderRadius: 22, backgroundColor: c.bg, gap: 16 }}>
        <RouteStops from={t.from} fromSub={t.time} to={t.dest} toSub={t.endTime} />
        <T w="b5" s={13.5} className="text-text-2">
          {`${t.veh} · ${mi(t.km || 0)} · ${t.dur} min · Driver ${t.driver}`}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {/* the taxi sends no e-mail: Milliy's demo only */}
        {taxiOn ? null : <ReceiptAction icon="mail" label="Email receipt" onPress={() => toast('Receipt emailed', 'Sent to ' + email, 'mail')} />}
        <ReceiptAction icon="support" label="Get help" onPress={() => router.push('/help')} />
      </View>
    </Screen>
  );
}

function ReceiptAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Press
        onPress={onPress}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ height: 52, borderRadius: 14, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Icon name={icon} size={20} />
        <T w="b7" s={15} numberOfLines={1}>
          {label}
        </T>
      </Press>
    </View>
  );
}
