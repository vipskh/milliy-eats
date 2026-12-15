import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { T } from '@/components/ui/text';
import { restaurantMenu, type RestMenu } from '@/features/admin/live';
import { AdminSection, AdminStackScreen, AdminTitle, StatusPill } from '@/features/admin/ui';
import { money } from '@/lib/format';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Milliy Admin · a restaurant's menu as the customers get it: by section, each dish with its photo, price and whether it is on. Read only. */
export default function AdminRestaurantMenuScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { c } = useTheme();
  const [menu, setMenu] = useState<RestMenu | null>(null);

  useEffect(() => {
    restaurantMenu(Number(id))
      .then(setMenu)
      .catch((e) => toast('Could not load the menu', e instanceof Error ? e.message : '', 'error'));
  }, [id]);

  // the sections in their order, then the dishes with no section
  const groups = menu
    ? [
        ...menu.sections.map((s) => ({ title: s.title, items: menu.items.filter((i) => i.section_id === s.id) })),
        { title: 'Other', items: menu.items.filter((i) => !menu.sections.some((s) => s.id === i.section_id)) },
      ].filter((g) => g.items.length)
    : [];

  return (
    <AdminStackScreen>
      <AdminTitle title="Menu" lede={(name ? name + ' · ' : '') + (menu ? menu.items.length + ' dishes, ' + menu.items.filter((i) => !i.is_available).length + ' switched off' : 'Loading…')} />
      {groups.map((g) => (
        <View key={g.title}>
          <AdminSection>{g.title + ' · ' + g.items.length}</AdminSection>
          {g.items.map((i) => (
            <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.line, opacity: i.is_available ? 1 : 0.55 }}>
              <Image source={i.image ? { uri: i.image } : null} contentFit="cover" transition={200} style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: c.surface2 }} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b6" s={14.5} numberOfLines={1}>
                  {i.name}
                </T>
                {i.description ? (
                  <T w="b5" s={12.5} className="text-text-3" numberOfLines={2}>
                    {i.description}
                  </T>
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <T w="b7" s={14}>
                  {money(i.price)}
                </T>
                {i.is_available ? null : <StatusPill label="Off" color={c.text3} />}
              </View>
            </View>
          ))}
        </View>
      ))}
      {menu && !groups.length ? (
        <T w="b5" s={14} className="text-text-3">
          The menu is empty
        </T>
      ) : null}
    </AdminStackScreen>
  );
}
