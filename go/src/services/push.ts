import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { taxi, taxiOn } from '@/services/taxi';

/**
 * Push notifications from the taxi server (Firebase Cloud Messaging): the driver is found, has arrived, the trip's receipt, a hall's
 * answer. After signing in the app asks the phone for permission and gives the server this phone's FCM token for the passenger app
 * ("taxi"); signing out takes it back. The server sends on the Android channel "default", made here.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let sent: string | null = null;

/** Asks for permission (once; Android 13+ shows the dialog) and registers this phone with the server. Quiet when it cannot. */
export async function registerPush() {
  if (!taxiOn || Platform.OS === 'web') return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Milliy', importance: Notifications.AndroidImportance.MAX, sound: 'default', vibrationPattern: [0, 250, 250, 250] });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const { data } = await Notifications.getDevicePushTokenAsync();
    const token = String(data);
    if (!token || token === sent) return;
    await taxi.pushToken(token, 'taxi');
    sent = token;
  } catch {
    // no Google services on the phone, or offline: the app works without pushes, the next sign-in tries again
  }
}

/** Signing out: this phone stops getting the person's messages (while the session still lets the server hear it). */
export async function dropPush() {
  if (!sent) return;
  const token = sent;
  sent = null;
  await taxi.pushTokenDrop(token).catch(() => {});
}

/** Pressing a notification opens the app; `fn` gets its data (booking_id, type). Returns the unsubscribe. */
export function onPushOpened(fn: (data: Record<string, string>) => void) {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => fn((r.notification.request.content.data ?? {}) as Record<string, string>));
  return () => sub.remove();
}
