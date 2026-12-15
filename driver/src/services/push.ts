import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { tr } from '@/lib/i18n';
import { taxi, taxiOn } from '@/services/taxi';
import { useApp } from '@/store/app';

/**
 * Push notifications from the taxi server (Firebase Cloud Messaging): a new order, an application approved or turned down. After
 * signing in the app asks the phone for permission and gives the server this phone's FCM token for the driver app ("driver");
 * signing out takes it back. The server sends on the Android channel "default", made here.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

let sent: string | null = null;

/** A new order's message (the server's categoryId 'offer') has two buttons: accept and decline. */
export const OFFER_CATEGORY = 'offer';
export const ACCEPT = 'accept';
export const DECLINE = 'decline';

/** A passenger left something in the car (the server's categoryId 'lost'): "found" / "not found" right on the message. */
export const LOST_CATEGORY = 'lost';
export const FOUND = 'found';
export const NOT_FOUND = 'not_found';

/** The buttons of a new order's and a lost item's messages, in the driver's language (made again when it changes). */
export async function setOfferButtons() {
  if (Platform.OS === 'web') return;
  const lang = useApp.getState().lang;
  await Notifications.setNotificationCategoryAsync(OFFER_CATEGORY, [
    { identifier: ACCEPT, buttonTitle: tr(lang, 'accept'), options: { opensAppToForeground: true } },
    { identifier: DECLINE, buttonTitle: tr(lang, 'decline'), options: { opensAppToForeground: true, isDestructive: true } },
  ]).catch(() => {});
  // answered from the message without opening the app; a message closed unanswered leaves the card on home
  await Notifications.setNotificationCategoryAsync(LOST_CATEGORY, [
    { identifier: FOUND, buttonTitle: tr(lang, 'lostFound'), options: { opensAppToForeground: false } },
    { identifier: NOT_FOUND, buttonTitle: tr(lang, 'lostNotFound'), options: { opensAppToForeground: false } },
  ]).catch(() => {});
}

/** Asks for permission (once; Android 13+ shows the dialog) and registers this phone with the server. Quiet when it cannot. */
export async function registerPush() {
  if (!taxiOn || Platform.OS === 'web') return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Milliy', importance: Notifications.AndroidImportance.MAX, sound: 'default', vibrationPattern: [0, 250, 250, 250] });
    }
    await setOfferButtons();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const { data } = await Notifications.getDevicePushTokenAsync();
    const token = String(data);
    if (!token || token === sent) return;
    await taxi.pushToken(token, 'driver');
    sent = token;
  } catch {
    // no Google services on the phone, or offline: the app works without pushes, the next sign-in tries again
  }
}

/** Signing out: this phone stops getting the driver's messages (while the session still lets the server hear it). */
export async function dropPush() {
  if (!sent) return;
  const token = sent;
  sent = null;
  await taxi.pushTokenDrop(token).catch(() => {});
}

/** A push that came while the app is open (no tap needed); `fn` gets its data. Returns the unsubscribe. */
export function onPushReceived(fn: (data: Record<string, string>) => void) {
  const sub = Notifications.addNotificationReceivedListener((n) => fn((n.request.content.data ?? {}) as Record<string, string>));
  return () => sub.remove();
}

/**
 * Pressing a notification (or one of its buttons) opens the app; `fn` gets its data (type, booking_id) and the button ('accept',
 * 'decline', or the default press). The press that started the app is taken too, once and only while fresh (an offer lasts seconds).
 * Returns the unsubscribe.
 */
export function onPushOpened(fn: (data: Record<string, string>, action: string) => void) {
  const seen = new Set<string>();
  const take = (r: Notifications.NotificationResponse) => {
    const key = r.notification.request.identifier + ':' + r.actionIdentifier;
    if (seen.has(key)) return;
    seen.add(key);
    if (r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) void Notifications.dismissNotificationAsync(r.notification.request.identifier).catch(() => {});
    fn((r.notification.request.content.data ?? {}) as Record<string, string>, r.actionIdentifier);
  };
  const sub = Notifications.addNotificationResponseReceivedListener(take);
  void Notifications.getLastNotificationResponseAsync()
    .then((r) => {
      if (!r) return;
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      if (Date.now() - r.notification.date < 60_000) take(r);
    })
    .catch(() => {});
  return () => sub.remove();
}
