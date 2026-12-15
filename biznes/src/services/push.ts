import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { tr } from '@/lib/i18n';
import { taxi, TaxiError, taxiOn } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useOwner } from '@/store/owner';
import { toast } from '@/store/ui';

/**
 * Push notifications from the taxi server (Firebase Cloud Messaging) for Milliy Biznes: a new booking of a hall or a studio. After
 * signing in the app asks the phone for permission and gives the server this phone's FCM token for the owner app ("biznes"); signing
 * out takes it back. A new booking comes as data only (the server's `categoryId: 'booking'`), so it is drawn here with two buttons,
 * "Tasdiqlash" and "Rad etish": pressing one opens the app and answers the booking at once; pressing the message itself opens the
 * bookings. The server sends on the Android channel "default", made here.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export const BOOKING_CATEGORY = 'booking';
const CONFIRM = 'confirm';
const REJECT = 'reject';

let sent: string | null = null;

/** The buttons of a booking message, in the owner's language (made again when he changes it). */
export async function setBookingButtons() {
  if (Platform.OS === 'web') return;
  const lang = useApp.getState().lang;
  await Notifications.setNotificationCategoryAsync(BOOKING_CATEGORY, [
    { identifier: CONFIRM, buttonTitle: tr(lang, 'confirm'), options: { opensAppToForeground: true } },
    { identifier: REJECT, buttonTitle: tr(lang, 'reject'), options: { opensAppToForeground: true, isDestructive: true } },
  ]).catch(() => {});
}

/** Asks for permission (once; Android 13+ shows the dialog) and registers this phone with the server. Quiet when it cannot. */
export async function registerPush() {
  if (!taxiOn || Platform.OS === 'web') return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Milliy Biznes', importance: Notifications.AndroidImportance.MAX, sound: 'default', vibrationPattern: [0, 250, 250, 250] });
    }
    await setBookingButtons();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const { data } = await Notifications.getDevicePushTokenAsync();
    const token = String(data);
    if (!token || token === sent) return;
    await taxi.pushToken(token, 'biznes');
    sent = token;
  } catch {
    // no Google services on the phone, or offline: the app works without pushes, the next sign-in tries again
  }
}

/** Signing out: this phone stops getting the owner's messages (while the session still lets the server hear it). */
export async function dropPush() {
  if (!sent) return;
  const token = sent;
  sent = null;
  await taxi.pushTokenDrop(token).catch(() => {});
}

/** The booking a message is about (its data: type "booking", id). */
const bookingOf = (r: Notifications.NotificationResponse) => {
  const d = (r.notification.request.content.data ?? {}) as Record<string, unknown>;
  const id = Number(d.id);
  return d.type === 'booking' && Number.isFinite(id) ? id : null;
};

const handled = new Set<string>();

/**
 * A message pressed (or one of its buttons): "Tasdiqlash" / "Rad etish" answer the booking straight away and say so; the message itself
 * opens the bookings (`open`). Each press is handled once (the app may hear it both live and as the last one on start).
 */
async function onResponse(r: Notifications.NotificationResponse, open: () => void, openSupport?: () => void) {
  const key = r.notification.request.identifier + ':' + r.actionIdentifier;
  if (handled.has(key)) return;
  handled.add(key);
  // an operator's answer in the support chat: the chat opens
  if ((r.notification.request.content.data as { type?: string } | null)?.type === 'support') return openSupport?.();
  const id = bookingOf(r);
  if (id == null) return;
  const lang = useApp.getState().lang;
  if (r.actionIdentifier === CONFIRM || r.actionIdentifier === REJECT) {
    void Notifications.dismissNotificationAsync(r.notification.request.identifier).catch(() => {});
    const status = r.actionIdentifier === CONFIRM ? 'confirmed' : 'rejected';
    try {
      await taxi.answer(id, status);
      toast(tr(lang, status === 'confirmed' ? 'confirmedT' : 'rejectedT'), undefined, status === 'confirmed' ? 'check_circle' : 'cancel');
    } catch (e) {
      // already answered, expired, or offline: the bookings screen shows where it stands
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : tr(lang, 'networkErr'), undefined, 'error');
    }
  }
  void useOwner.getState().loadBookings();
  open();
}

/** Listens for presses while the app runs, and takes the one that started it. Returns the unsubscribe. */
export function onPushResponse(open: () => void, openSupport?: () => void) {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => void onResponse(r, open, openSupport));
  // the press that opened the app: once (cleared after), and only a fresh one (not an old message seen again after a restart)
  void Notifications.getLastNotificationResponseAsync()
    .then((r) => {
      if (!r) return;
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      if (Date.now() - r.notification.date < 5 * 60_000) void onResponse(r, open, openSupport);
    })
    .catch(() => {});
  return () => sub.remove();
}

/** A push that came while the app is open: the bookings are asked again (the message shows as a banner too). Returns the unsubscribe. */
export function onPushReceived(fn: (data: { type?: string }) => void) {
  const sub = Notifications.addNotificationReceivedListener((n) => fn((n.request.content.data ?? {}) as { type?: string }));
  return () => sub.remove();
}
