import { Tabs } from 'expo-router';

import { AdminTabBar, type AdminTabItem } from '@/features/admin/AdminTabBar';
import { useAdmin, type AdminTab } from '@/store/admin';
import { useTheme } from '@/theme/ThemeProvider';

const ITEMS: (AdminTabItem & { name: AdminTab })[] = [
  { name: 'index', label: 'Overview', icon: 'monitoring' },
  { name: 'trips', label: 'Trips', icon: 'route' },
  { name: 'orders', label: 'Orders', icon: 'receipt_long' },
  { name: 'drivers', label: 'Drivers', icon: 'badge' },
  { name: 'manage', label: 'Manage', icon: 'tune' },
];

/** Milliy Admin tabs: Overview · Trips · Orders · Drivers · Manage, with the admin glass bar. */
export default function AdminTabsLayout() {
  const { c } = useTheme();
  return (
    <Tabs
      tabBar={(props) => <AdminTabBar props={props} items={ITEMS} />}
      screenListeners={({ route }) => ({
        focus: () => {
          const tab = ITEMS.find((it) => it.name === route.name)?.name;
          if (tab) useAdmin.getState().setAtab(tab);
        },
      })}
      screenOptions={{ headerShown: false, animation: 'fade', sceneStyle: { backgroundColor: c.bg } }}>
      {ITEMS.map((it) => (
        <Tabs.Screen key={it.name} name={it.name} options={{ title: it.label }} />
      ))}
    </Tabs>
  );
}
