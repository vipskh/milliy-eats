import { useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AdminSection, StatusPill } from '@/features/admin/ui';
import type { SubInfo } from '@/features/admin/live';
import { money } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';

const p2 = (n: number) => String(n).padStart(2, '0');
const day = (s: number) => {
  const d = new Date(s * 1000);
  return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + d.getFullYear();
};
const when = (s: number) => {
  const d = new Date(s * 1000);
  return day(s) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
};
const PLAN: Record<string, string> = { day: 'Kunlik', week: 'Haftalik', month: 'Oylik' };
const PAY: Record<string, [string, 'ok' | 'warn' | 'err']> = {
  paid: ['To‘langan', 'ok'],
  prepared: ['Kutilmoqda', 'warn'],
  cancelled: ['Bekor qilingan', 'err'],
};

/** What the subscription's state means for the one who has it, in one line. */
export function subState(sub: SubInfo, who: 'driver' | 'restaurant'): { label: string; tone: 'ok' | 'warn' | 'err' | 'text3'; note: string } {
  if (who === 'restaurant' && !sub.owner) return { label: 'Obuna kerak emas', tone: 'text3', note: 'Egasi yo‘q: restoranni admin qo‘shgan' };
  if (!sub.required) return { label: 'Obuna o‘chirilgan', tone: 'text3', note: 'Sozlamalarda obuna talab qilinmaydi' };
  if (sub.active) {
    const left = Math.ceil((sub.until - Date.now() / 1000) / 86400);
    return { label: 'Faol · ' + day(sub.until) + ' gacha', tone: left <= 2 ? 'warn' : 'ok', note: left + ' kun qoldi' };
  }
  return {
    label: sub.until ? 'Tugagan · ' + day(sub.until) : 'Obuna olinmagan',
    tone: 'err',
    note: who === 'restaurant' ? 'Mijozlar restoranni ko‘rmaydi, buyurtma kelmaydi' : 'Haydovchiga buyurtma tushmaydi',
  };
}

/**
 * The subscription (instead of a commission): its state and, tapped, every Click payment for it — plan, sum, when, paid or not. The same
 * block on the driver's card (drivers.sub_until) and the restaurant's (its owner's users.eats_sub_until, one for all his restaurants).
 */
export function SubBlock({ sub, who }: { sub: SubInfo; who: 'driver' | 'restaurant' }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const st = subState(sub, who);
  const paid = sub.payments.filter((p) => p.status === 'paid');
  const total = paid.reduce((a, p) => a + p.amount, 0);
  const canOpen = sub.payments.length > 0;
  return (
    <>
      <AdminSection>Obuna</AdminSection>
      <Press
        onPress={() => setOpen((o) => !o)}
        disabled={!canOpen}
        scale={0.98}
        haptic="select"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={'Obuna: ' + st.label}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, borderBottomWidth: 1, borderBottomColor: c.line }}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <StatusPill label={st.label} color={c[st.tone]} height={26} />
          <T w="b5" s={12.5} className="text-text-3" numberOfLines={2}>
            {st.note +
              (who === 'restaurant' && sub.owner ? ' · egasining hamma restoranlariga bitta obuna' : '') +
              (sub.trial_used ? ' · sinov muddati ishlatilgan' : '')}
          </T>
        </View>
        {canOpen ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <T w="b6" s={12.5} className="text-text-3">
              {paid.length + ' to‘lov'}
            </T>
            <Icon name={open ? 'expand_less' : 'expand_more'} size={20} color={c.text3} />
          </View>
        ) : (
          <T w="b5" s={12.5} className="text-text-3">
            To‘lov yo‘q
          </T>
        )}
      </Press>
      {open ? (
        <View>
          {sub.payments.map((p) => {
            const [label, tone] = PAY[p.status] ?? [p.status, 'warn'];
            return (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: 1, borderBottomColor: c.line }}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T w="b6" s={14}>
                    {(PLAN[p.plan] ?? p.plan) + ' · ' + money(p.amount)}
                  </T>
                  <T w="b5" s={12} className="text-text-3">
                    {when(p.status === 'paid' ? p.updated_at : p.created_at) + ' · Click #' + p.id}
                  </T>
                </View>
                <T w="b6" s={12} color={c[tone]}>
                  {label}
                </T>
              </View>
            );
          })}
          <T w="b6" s={12.5} className="text-text-3" style={{ paddingVertical: 10 }}>
            {'Jami to‘langan: ' + money(total)}
          </T>
        </View>
      ) : null}
    </>
  );
}
