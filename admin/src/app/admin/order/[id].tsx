import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { T } from '@/components/ui/text';
import { InfoRows, type InfoRow } from '@/features/admin/InfoRows';
import { eatsOrder, type EatsOrder } from '@/features/admin/live';
import { AButton, AdminEyebrow, AdminSection, AdminStackScreen, StatusPill } from '@/features/admin/ui';
import { money } from '@/lib/format';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const p2 = (n: number) => String(n).padStart(2, '0');
const when = (s: number) => {
  const d = new Date(s * 1000);
  return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
};
const STATUS: Record<string, [string, 'ok' | 'err' | 'warn']> = {
  DELIVERED: ['Delivered', 'ok'],
  CANCELLED: ['Cancelled', 'err'],
  PLACED: ['New', 'warn'],
  ACCEPTED: ['Cooking', 'warn'],
  READY: ['Ready', 'warn'],
  ASSIGNED: ['Courier', 'warn'],
  PICKED: ['On the way', 'warn'],
};

/** Milliy Admin · one Eats order (opened from a restaurant's card): the dishes with their options, the sums, where it goes, the customer. */
export default function AdminOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { c } = useTheme();
  const [o, setO] = useState<EatsOrder | null>(null);

  useEffect(() => {
    eatsOrder(Number(id))
      .then(setO)
      .catch((e) => toast('Could not load the order', e instanceof Error ? e.message : '', 'error'));
  }, [id]);

  if (!o) {
    return (
      <AdminStackScreen>
        <T w="b6" s={15} className="text-text-3">
          Loading…
        </T>
      </AdminStackScreen>
    );
  }
  const r = o.order;
  const [label, tone] = STATUS[r.status] ?? [r.status, 'warn'];
  const sums: InfoRow[] = [
    ['Dishes', money(r.subtotal)],
    ['Delivery', money(r.delivery_fee)],
    ...(r.service_fee ? ([['Service', money(r.service_fee)]] as InfoRow[]) : []),
    ...(r.discount ? ([['Discount', '− ' + money(r.discount)]] as InfoRow[]) : []),
    ...(r.tip ? ([['Tip', money(r.tip)]] as InfoRow[]) : []),
    ['Total', money(r.total)],
  ];
  const where: InfoRow[] = [
    ['Customer', '+' + r.phone, () => void Linking.openURL('tel:+' + r.phone.replace(/\D/g, ''))],
    ['Address', r.address || '—'],
    ...(r.address_details ? ([['Details', r.address_details]] as InfoRow[]) : []),
    ...(r.note ? ([['Note', r.note]] as InfoRow[]) : []),
    ['Utensils', r.utensils ? 'Yes' : 'No'],
    ['Placed', when(r.created_at)],
  ];

  return (
    <AdminStackScreen>
      <View style={{ gap: 4 }}>
        <AdminEyebrow />
        <T w="d8" s={24} lh={1.05} ls={-0.02}>
          {r.number}
        </T>
        <T w="b5" s={13} className="text-text-3">
          {r.restaurant}
        </T>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <StatusPill label={label} color={c[tone]} height={26} />
      </View>

      <AdminSection>{'Dishes · ' + o.items.reduce((a, i) => a + i.qty, 0)}</AdminSection>
      {o.items.map((i, n) => (
        <View key={n} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <T w="b7" s={14} style={{ width: 28 }}>
            {i.qty + '×'}
          </T>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T w="b6" s={14.5}>
              {i.name}
            </T>
            {i.options || i.note ? (
              <T w="b5" s={12.5} className="text-text-3">
                {[i.options, i.note].filter(Boolean).join(' · ')}
              </T>
            ) : null}
          </View>
          <T w="b6" s={14}>
            {money(i.unit_price * i.qty)}
          </T>
        </View>
      ))}

      <InfoRows title="Money" rows={sums} />
      <InfoRows title="Delivery" rows={where} />
      <AButton label="Call the customer" icon="call" tone="surface" onPress={() => void Linking.openURL('tel:+' + r.phone.replace(/\D/g, ''))} style={{ marginTop: 8 }} />
    </AdminStackScreen>
  );
}
