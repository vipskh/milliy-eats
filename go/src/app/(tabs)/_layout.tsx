import { Tabs } from 'expo-router';

import { GlassTabBar, type TabItem } from '@/components/GlassTabBar';
import { useRide } from '@/store/ride';
import { useTheme } from '@/theme/ThemeProvider';

const ITEMS: TabItem[] = [
  { name: 'index', label: 'Home', icon: 'home' },
  { name: 'services', label: 'Services', icon: 'apps' },
  { name: 'eats', label: 'Eats', icon: 'restaurant' },
  { name: 'activity', label: 'Activity', icon: 'receipt_long' },
  { name: 'account', label: 'Account', icon: 'person' },
];

export default function TabsLayout() {
  const { c } = useTheme();
  const ph = useRide((s) => s.ph);
  return (
    <Tabs
      tabBar={(props) => {
        const onRide = props.state.routes[props.state.index]?.name === 'index';
        return <GlassTabBar props={props} items={ITEMS} hidden={onRide && ph !== 'home'} />;
      }}
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        sceneStyle: { backgroundColor: c.bg },
        lazy: true,
      }}>
      {ITEMS.map((it) => (
        <Tabs.Screen key={it.name} name={it.name} options={{ title: it.label }} />
      ))}
    </Tabs>
  );
}
