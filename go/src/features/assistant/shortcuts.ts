import type { useRouter } from 'expo-router';

import type { IconName } from '@/components/ui/icon-glyphs';
import { RESTS } from '@/data/eats';
import type { AssistantShortcut, ShortcutScreen } from '@/services/assistant';
import { useEats } from '@/store/eats';
import { useRide } from '@/store/ride';
import { openSheet } from '@/store/ui';

export const SHORTCUT_ICON: Record<ShortcutScreen, IconName> = {
  book_ride: 'directions_car',
  activity: 'receipt_long',
  trip: 'route',
  receipt: 'receipt',
  wallet: 'account_balance_wallet',
  promotions: 'sell',
  milliy_pass: 'workspace_premium',
  saved_places: 'star',
  eats: 'restaurant',
  restaurant: 'storefront',
  order: 'delivery_dining',
  courier: 'package_2',
  help: 'support',
  lost_item: 'backpack',
  settings: 'settings',
  inbox: 'mail',
};

/**
 * Open the screen a shortcut points at. Ids come from the server's data; when the app (in mock mode)
 * doesn't have that record, fall back to the list screen instead of opening an empty page.
 */
export function openShortcut(router: ReturnType<typeof useRouter>, s: AssistantShortcut) {
  const hasTrip = !!s.id && useRide.getState().trips.some((t) => t.id === s.id);
  switch (s.screen) {
    case 'book_ride':
      router.navigate('/(tabs)');
      return openSheet('search');
    case 'activity':
      return router.navigate('/(tabs)/activity');
    case 'trip':
      return hasTrip ? router.push({ pathname: '/trip/[id]', params: { id: s.id! } }) : router.navigate('/(tabs)/activity');
    case 'receipt':
      return hasTrip ? router.push({ pathname: '/receipt/[id]', params: { id: s.id! } }) : router.navigate('/(tabs)/activity');
    case 'lost_item':
      return router.push(hasTrip ? { pathname: '/lost-item', params: { id: s.id! } } : '/lost-item');
    case 'wallet':
      return router.push('/wallet');
    case 'promotions':
      return router.push('/promotions');
    case 'milliy_pass':
      return router.push('/pass');
    case 'saved_places':
      return router.push('/places');
    case 'eats':
      return router.navigate('/(tabs)/eats');
    case 'restaurant':
      return s.id && RESTS.some((r) => r.id === s.id) ? router.push({ pathname: '/restaurant/[id]', params: { id: s.id } }) : router.navigate('/(tabs)/eats');
    case 'order': {
      const known = !!s.id && useEats.getState().eOrders.some((o) => o.no === s.id);
      return known ? router.push({ pathname: '/order/[no]', params: { no: s.id! } }) : router.navigate('/(tabs)/activity');
    }
    case 'courier':
      return router.push('/courier');
    case 'help':
      return router.push('/help');
    case 'settings':
      return router.push('/settings');
    case 'inbox':
      return router.push('/inbox');
  }
}
