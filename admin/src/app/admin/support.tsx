import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Press } from '@/components/ui/press';
import { agoShort, supportApi, type SupportChatRow } from '@/features/admin/support';
import { StatusPill } from '@/features/admin/ui';
import { adminLive } from '@/services/adminApi';

import { FadeUp } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { T } from '@/components/ui/text';
import { AButton, AdminStackScreen, AdminTitle } from '@/features/admin/ui';
import { useAdmin } from '@/store/admin';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy Admin · Support queue — with the server Milliy Assistant's chats handed to a person; in Milliy's demo the tickets. */
export default function AdminSupportScreen() {
  return adminLive ? <LiveSupport /> : <DemoSupport />;
}

/** The chats waiting for an operator first, then those being answered; a tap opens the chat. Asked again every 15 s and on focus. */
function LiveSupport() {
  const router = useRouter();
  const { c } = useTheme();
  const [chats, setChats] = useState<SupportChatRow[] | null>(null);
  const load = useCallback(async () => {
    try {
      setChats((await supportApi.chats()).chats);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Yuklanmadi', undefined, 'error');
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
      const t = setInterval(() => void load(), 15000);
      return () => clearInterval(t);
    }, [load]),
  );
  const waiting = chats?.filter((x) => x.status === 'waiting').length ?? 0;
  return (
    <AdminStackScreen>
      <AdminTitle title="Support" lede={chats ? (waiting ? waiting + ' ta suhbat operatorni kutmoqda' : 'Hamma suhbatlarga javob berilgan') : 'Yuklanmoqda…'} />
      {chats?.map((x, i) => (
        <FadeUp key={x.id} duration={380} delay={Math.min(i, 8) * 30}>
          <Press
            onPress={() => router.push({ pathname: '/admin/support-chat', params: { id: String(x.id) } } as never)}
            scale={0.98}
            haptic="select"
            accessibilityRole="button"
            accessibilityLabel={(x.name || x.phone) + ', ' + x.topic}
            style={{ gap: 6, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: x.status === 'waiting' ? c.warn : c.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T w="b7" s={14.5} style={{ flex: 1 }} numberOfLines={1}>
                {x.name || '+' + x.phone}
              </T>
              <StatusPill label={x.status === 'waiting' ? 'Kutmoqda' : 'Javob berilgan'} color={x.status === 'waiting' ? c.warn : c.ok} />
              <T w="b5" s={12} className="text-text-3">
                {agoShort(x.updated_at)}
              </T>
            </View>
            {x.topic ? (
              <T w="b6" s={13} numberOfLines={2}>
                {x.topic}
              </T>
            ) : null}
            {x.last ? (
              <T w="b5" s={12.5} className="text-text-3" numberOfLines={2}>
                {x.last}
              </T>
            ) : null}
          </Press>
        </FadeUp>
      ))}
      {chats && chats.length === 0 ? (
        <View style={{ paddingVertical: 40, paddingHorizontal: 20, alignItems: 'center', gap: 8 }}>
          <Icon name="task_alt" size={44} color={c.ok} />
          <T w="d8" s={20} center>
            Navbat bo‘sh
          </T>
          <T w="b5" s={13.5} center className="text-text-3">
            Operator kutayotgan suhbat yo‘q
          </T>
        </View>
      ) : null}
    </AdminStackScreen>
  );
}

function DemoSupport() {
  const { c } = useTheme();
  const tickets = useAdmin((s) => s.tickets);

  const resolve = (i: number) => {
    const t = tickets[i];
    useAdmin.getState().resolveTicket(i);
    toast('Ticket resolved', t.t, 'task_alt');
  };

  return (
    <AdminStackScreen>
      <AdminTitle title="Support queue" lede="Oldest high-priority tickets first." />
      {tickets.map((t, i) => {
        const pc = t.pri === 'High' ? c.err : t.pri === 'Medium' ? c.warn : c.text3;
        return (
          <FadeUp key={t.t} duration={420}>
            <View style={{ gap: 10, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.line }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={t.icon} size={21} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T w="b7" s={14.5}>
                    {t.t}
                  </T>
                  <T w="b5" s={12.5} className="text-text-3">
                    {t.who + ' · ' + t.time}
                  </T>
                </View>
                <T w="b7" s={11.5} color={pc}>
                  {t.pri}
                </T>
              </View>
              <AButton label="Mark resolved" tone="surface" onPress={() => resolve(i)} height={40} radius={12} size={13.5} haptic="success" />
            </View>
          </FadeUp>
        );
      })}
      {tickets.length === 0 ? (
        <View style={{ paddingVertical: 40, paddingHorizontal: 20, alignItems: 'center', gap: 8 }}>
          <Icon name="task_alt" size={44} color={c.ok} />
          <T w="d8" s={20} center>
            Queue cleared
          </T>
          <T w="b5" s={13.5} center className="text-text-3">
            Nice work — no open tickets
          </T>
        </View>
      ) : null}
    </AdminStackScreen>
  );
}
