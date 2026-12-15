import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { T } from '@/components/ui/text';
import { agoShort, staffApi, type AuditRow } from '@/features/admin/support';
import { AdminStackScreen, AdminTitle } from '@/features/admin/ui';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** What each action means, in the admin's words. */
const ACTION: Record<string, string> = {
  login: 'kirdi',
  search: 'mijoz qidirdi',
  view_user: 'mijoz kartasini ochdi',
  view_ride: 'safar chekini ochdi',
  view_order: 'Eats buyurtmasini ochdi',
  reply: 'javob yozdi',
  close: 'suhbatni yopdi',
  admin_post: 'o‘zgartirdi',
  admin_put: 'o‘zgartirdi',
  admin_delete: 'o‘chirdi',
};

/** Milliy Admin · Audit: the last 200 things the staff did — who looked at which passenger, ride or order, who answered, who changed what. */
export default function AdminAuditScreen() {
  const { c } = useTheme();
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  useEffect(() => {
    staffApi
      .audit()
      .then((r) => setRows(r.audit))
      .catch((e) => toast(e instanceof Error ? e.message : 'Yuklanmadi', undefined, 'error'));
  }, []);
  return (
    <AdminStackScreen>
      <AdminTitle title="Audit" lede="Xodimlar nimani ko‘rgani va nima qilgani (oxirgi 200 ta)." />
      {rows?.map((r) => (
        <View key={r.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T w="b6" s={14}>
              {r.name + ' ' + (ACTION[r.action] ?? r.action)}
            </T>
            {r.target ? (
              <T w="b5" s={12.5} className="text-text-3">
                {r.target}
              </T>
            ) : null}
          </View>
          <T w="b5" s={12} className="text-text-3">
            {agoShort(r.at)}
          </T>
        </View>
      ))}
      {rows && rows.length === 0 ? (
        <T w="b5" s={14} className="text-text-3" center>
          Hali hech narsa yozilmagan
        </T>
      ) : null}
    </AdminStackScreen>
  );
}
