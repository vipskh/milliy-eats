import type { IconName } from '@/components/ui/icon-glyphs';
import type { InboxItem } from '@/data/misc';
import type { Upcoming } from '@/data/trips';
import { fmtT, money } from '@/lib/format';
import { useAccount } from '@/store/account';
import { useRide } from '@/store/ride';
import { useWallet } from '@/store/wallet';
import { taxi, taxiOn, type Scheduled } from './taxi';

/**
 * What the passenger keeps on the phone is kept on the taxi server too (saved places, trusted contacts, preferences), and what the server
 * keeps for the passenger (the inbox, the rides booked for later) is read from it. `syncFromServer` is called when the app starts.
 */
let applying = false;
let ready = false;
let started = false;

const ICONS: Record<string, IconName> = { receipt: 'receipt_long', lost: 'backpack', ride: 'directions_car', info: 'sell' };

const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60));
  if (m < 60) return Math.max(1, m) + 'm';
  if (m < 1440) return Math.round(m / 60) + 'h';
  if (m < 2880) return 'Yesterday';
  return new Date(t * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

export async function loadInbox() {
  try {
    const { items } = await taxi.inbox();
    const rows: InboxItem[] = items.map((x) => ({ sid: x.id, icon: ICONS[x.kind] ?? 'sell', t: x.title, s: x.body, time: ago(x.created_at), unread: !x.read_at }));
    useAccount.getState().setInbox(rows);
  } catch {
    // the list stays as it was
  }
}

const upcomingOf = (r: Scheduled): Upcoming => {
  const d = new Date(r.at * 1000);
  return {
    id: 's' + r.id,
    dest: r.to?.text || 'Destination',
    when: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + fmtT(d.getHours() * 60 + d.getMinutes()),
    veh: r.car,
    price: money(r.estimate_fare ?? 0),
  };
};

/** The rides booked for later, as the Activity tab lists them. */
export async function loadUpcoming() {
  try {
    const { scheduled } = await taxi.scheduled();
    useRide.setState({ upcoming: scheduled.filter((r) => r.status === 'PENDING').map(upcomingOf) });
  } catch {
    // the list stays as it was
  }
}

/** The wallet balance from the server. */
export async function loadWallet() {
  try {
    const w = await taxi.wallet();
    useWallet.getState().setBalance(w.balance);
    useWallet.getState().setLaym(w.laym ?? 0);
    useWallet.setState({ unpaid: w.unpaid ?? null, passUntil: w.pass_until ?? 0 });
  } catch {
    // the balance stays as it was
  }
}

const timers: Record<string, ReturnType<typeof setTimeout>> = {};
function push(key: string, value: unknown) {
  if (!taxiOn || !ready || applying) return;
  if (timers[key]) clearTimeout(timers[key]);
  timers[key] = setTimeout(() => void taxi.dataPut(key, value).catch(() => {}), 1200);
}

export async function syncFromServer() {
  if (!taxiOn) return;
  void loadInbox();
  void loadUpcoming();
  void loadWallet();
  try {
    const { data } = await taxi.dataGet();
    applying = true;
    const a = useAccount.getState();
    if (Array.isArray(data.contacts?.value)) a.setTrusted(data.contacts.value);
    if (data.prefs?.value) a.setPrefsAll(data.prefs.value);
    if (Array.isArray(data.places?.value)) a.setSaved(data.places.value);
  } catch {
    // offline: the phone's own copy stands
  } finally {
    applying = false;
    ready = true;
  }
  if (!started) {
    started = true;
    useAccount.subscribe((s, p) => {
      if (s.trusted !== p.trusted) push('contacts', s.trusted);
      if (s.prefs !== p.prefs || s.rp !== p.rp || s.biz !== p.biz) push('prefs', { prefs: s.prefs, rp: s.rp, biz: s.biz });
      if (s.savedPlaces !== p.savedPlaces) push('places', s.savedPlaces);
    });
  }
}
