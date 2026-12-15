import { Tabs } from 'expo-router';
import { useEffect } from 'react';

import { GlassTabBar, type TabItem } from '@/components/GlassTabBar';
import { AdminTabBar } from '@/features/eats/AdminTabBar';
import { useT } from '@/lib/i18n';
import { useApp } from '@/store/app';
import { useEats } from '@/store/eats';
import { useOwner } from '@/store/owner';
import { useTheme } from '@/theme/ThemeProvider';

export default function TabsLayout() {
  const { c } = useTheme();
  const t = useT();
  const biz = useApp((s) => s.biz);
  useEffect(() => {
    void useOwner.getState().load();
    void useOwner.getState().loadBookings();
    if (biz === 'restaurant') void useEats.getState().load();
  }, [biz]);
  // a restaurant: the admin console's five tabs and its glass bar (Overview · Orders · Menu · Manage · Account); no subscription tab
  const rest = biz === 'restaurant';
  const items: TabItem[] =
    rest
      ? [
          { name: 'index', label: t('tabOverview'), icon: 'monitoring' },
          { name: 'orders', label: t('tabOrders'), icon: 'receipt_long' },
          { name: 'halls', label: t('tabMenu'), icon: 'restaurant_menu' },
          { name: 'manage', label: t('tabManage'), icon: 'tune' },
          { name: 'account', label: t('tabAccount'), icon: 'person' },
        ]
      : [
          { name: 'index', label: t('tabBookings'), icon: 'event' },
          {
            name: 'halls',
            label: biz === 'studio' ? t('tabStudios') : t('tabHalls'),
            icon: biz === 'studio' ? 'photo_camera' : 'storefront',
          },
          { name: 'wallet', label: t('tabSub'), icon: 'workspace_premium' },
          { name: 'account', label: t('tabAccount'), icon: 'person' },
        ];
  return (
    <Tabs
      tabBar={(props) => (rest ? <AdminTabBar props={props} items={items} /> : <GlassTabBar props={props} items={items} />)}
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        sceneStyle: { backgroundColor: c.bg },
        lazy: true,
      }}
    >
      {items.map((it) => (
        <Tabs.Screen key={it.name} name={it.name} options={{ title: it.label }} />
      ))}
    </Tabs>
  );
}
