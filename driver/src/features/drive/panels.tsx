import { useRouter, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';

import { Chip } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useT } from '@/lib/i18n';
import { money } from '@/lib/format';
import { taxi, TaxiError, taxiOn, type KindsView } from '@/services/taxi';
import { openNavigation, useDrive } from '@/store/drive';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { useLeftText, useSubLeft } from '@/lib/sub';

const km = (m: number | null | undefined) => (m == null ? '—' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km');
const mmss = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
const haversine = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(h));
};

/** A second-by-second clock for the countdowns and timers. */
function useNow(ms = 500) {
  const [n, setN] = useState(Date.now());
  useEffect(() => {
    const iv = setInterval(() => setN(Date.now()), ms);
    return () => clearInterval(iv);
  }, [ms]);
  return n;
}

function Row({ icon, label, value, color }: { icon: IconName; label: string; value?: string; color?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Icon name={icon} size={20} color={color ?? c.text2} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="b6" s={15} numberOfLines={2}>
          {label}
        </T>
      </View>
      {value ? (
        <T w="b7" s={14} className="text-text-2">
          {value}
        </T>
      ) : null}
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0, paddingVertical: 12, paddingHorizontal: 10, borderRadius: 16, backgroundColor: c.surface2, gap: 2 }}>
      <T w="d8" s={18} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </T>
      <T w="b5" s={11.5} className="text-text-3" numberOfLines={1}>
        {label}
      </T>
    </View>
  );
}

function Tile({ icon, label, go }: { icon: IconName; label: string; go: () => void }) {
  const { c } = useTheme();
  return (
    <Press onPress={go} scale={0.96} accessibilityRole="button" accessibilityLabel={label} style={{ flex: 1, minWidth: 0 }}>
      <View style={{ paddingVertical: 12, borderRadius: 16, backgroundColor: c.surface2, alignItems: 'center', gap: 6 }}>
        <Icon name={icon} size={22} />
        <T w="b6" s={12.5} numberOfLines={1}>
          {label}
        </T>
      </View>
    </Press>
  );
}

function Title({ title, sub, right }: { title?: string; sub?: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        {title ? (
          <T w="d8" s={24} lh={1.1} ls={-0.02}>
            {title}
          </T>
        ) : null}
        {sub ? (
          <T w="b5" s={14} lh={1.35} className="text-text-3" numberOfLines={2}>
            {sub}
          </T>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** Waiting for orders, or not working: today's figures and the button that starts or ends the shift. */
export function IdlePanel() {
  const { c } = useTheme();
  const t = useT();
  const router = useRouter();
  const phase = useDrive((s) => s.phase);
  const me = useDrive((s) => s.me);
  const earn = useDrive((s) => s.earnings);
  const busy = useDrive((s) => s.busy);
  const online = phase === 'online';
  const d = me?.driver;
  const bal = useDrive((s) => s.balance);
  const sub = useDrive((s) => s.sub);
  const subLeft = useSubLeft();
  const leftText = useLeftText();
  const subEnded = !!sub?.on && d?.verified && !d.blocked && (subLeft ?? 0) <= 0;
  const warn = d?.blocked ? t('blocked') : d && !d.verified ? t('notVerified') : subEnded ? t('subEnded') : bal && !bal.can_work ? t('lowBalanceWarn') : null;
  return (
    <View style={{ gap: 14 }}>
      {/* no big "Siz oflayndasiz" / "Buyurtma kutilmoqda" title (the user's choice): the line under it and the status pill say it */}
      <Title
        sub={warn ? (d?.blocked || subEnded || (bal && !bal.can_work && d?.verified) ? undefined : t('notVerifiedSub')) : online ? t('onlineSub') : t('offlineSub')}
        right={
          <View style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: online ? c.accentSoft : c.surface2, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: online ? c.ok : c.text3 }} />
            <T w="b7" s={12.5}>
              {online ? t('online') : t('offline')}
            </T>
          </View>
        }
      />
      {warn ? (
        <Press
          onPress={() => (d && !d.verified && !d.blocked ? router.push('/apply' as Href) : undefined)}
          scale={0.98}
          accessibilityRole="button"
          accessibilityLabel={warn}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: c.errSoft }}>
          <Icon name="warning" size={20} color={c.err} />
          <T w="b6" s={13.5} color={c.err} style={{ flex: 1 }}>
            {warn}
          </T>
        </Press>
      ) : null}
      {sub?.on && d?.verified && !d.blocked ? (
        <Press onPress={() => router.push('/subscription' as Href)} scale={0.98} accessibilityRole="button" accessibilityLabel={t('subscription')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: subEnded ? c.errSoft : c.surface2 }}>
          <Icon name="workspace_premium" size={20} color={subEnded ? c.err : c.text1} />
          <T w="b6" s={13.5} color={subEnded ? c.err : undefined} style={{ flex: 1 }}>
            {subEnded ? t('subEndedSub') : t('subscription') + ': ' + leftText(subLeft ?? 0)}
          </T>
          <Icon name="chevron_right" size={20} color={c.text3} />
        </Press>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Stat value={money(earn?.today.net ?? 0)} label={t('todayEarned')} />
        <Stat value={String(earn?.today.trips ?? 0)} label={t('tripsToday')} />
        <Stat value={earn?.acceptance_pct == null ? '—' : earn.acceptance_pct + '%'} label={t('acceptance')} />
      </View>
      <Button
        title={online ? t('goOffline') : t('goOnline')}
        variant={online ? 'secondary' : 'accent'}
        icon="bolt"
        disabled={busy}
        onPress={() => (online ? useDrive.getState().goOffline() : useDrive.getState().goOnline())}
      />
      <KindChips />
    </View>
  );
}

/**
 * The kinds he is approved for, as Milliy's chips under the online button (Yandex Pro's tariffs): a tap takes orders in that kind or stops
 * them for a while (a taxi only now, no couriers). Shown when he has more than one; the last one on cannot go off (go offline instead).
 */
function KindChips() {
  const t = useT();
  const d = useDrive((s) => s.me?.driver);
  const [kinds, setKinds] = useState<NonNullable<KindsView['kinds']>>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!taxiOn || !d?.verified) return;
    void taxi
      .kinds()
      .then((v) => setKinds(v.kinds))
      .catch(() => {});
  }, [d?.verified]);
  const approved = kinds.filter((k) => k.status === 'approved');
  if (approved.length < 2) return null;
  const name = (k: string) => (k === 'taxi' ? t('kindTaxi') : k === 'delivery' ? t('kindDelivery') : t('kindCargo'));
  const flip = async (k: (typeof approved)[number]) => {
    if (busy) return;
    setBusy(true);
    try {
      setKinds((await taxi.kindToggle(k.kind, !k.on)).kinds);
    } catch (e) {
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'info');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {approved.map((k) => (
        <Chip key={k.kind} label={name(k.kind)} on={!!k.on} icon={k.on ? 'check' : undefined} onPress={() => void flip(k)} />
      ))}
    </View>
  );
}

/** An order is offered: the driver has `offer_seconds` to take it or leave it. */
const OPT_KEY: Record<string, 'oPets' | 'oOwnDoor' | 'oFindHelp' | 'oTextOnly' | 'oHearOnly' | 'oWheelchair'> = { pets: 'oPets', own_door: 'oOwnDoor', find_help: 'oFindHelp', text_only: 'oTextOnly', hear_only: 'oHearOnly', wheelchair: 'oWheelchair' };

export function OfferPanel() {
  const { c } = useTheme();
  const t = useT();
  const o = useDrive((s) => s.offer);
  const offerAt = useDrive((s) => s.offerAt);
  const total = useDrive((s) => s.offerSeconds);
  const busy = useDrive((s) => s.busy);
  const now = useNow(250);
  if (!o) return null;
  const left = Math.max(0, Math.ceil((o.offer_seconds_left ?? total) - (now - offerAt) / 1000));
  const pct = Math.min(1, Math.max(0, left / total));
  return (
    <View style={{ gap: 14 }}>
      <Title
        title={t('newOrder')}
        sub={o.car.name}
        right={
          <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 4, borderColor: left <= 5 ? c.err : c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <T w="d8" s={19} tnum color={left <= 5 ? c.err : undefined}>
              {left}
            </T>
          </View>
        }
      />
      <View style={{ height: 4, borderRadius: 2, backgroundColor: c.surface3, overflow: 'hidden' }}>
        <View style={{ height: 4, width: `${pct * 100}%`, backgroundColor: left <= 5 ? c.err : c.accent }} />
      </View>
      <View style={{ gap: 10 }}>
        <Row icon="location_on" label={o.from.text || '—'} value={km(o.pickup_distance_m)} color={c.ok} />
        {o.via ? <Row icon="add_location_alt" label={t('stopLabel') + ': ' + (o.via.text || '')} /> : null}
        <Row icon="flag" label={o.to?.text || t('noDestination')} value={o.estimate.distance_m ? km(o.estimate.distance_m) : undefined} />
        {o.options?.length ? <Row icon="info" label={o.options.map((x) => t(OPT_KEY[x] ?? 'oPets')).join(' · ')} /> : null}
        {o.comment ? <Row icon="chat_bubble" label={o.comment} /> : null}
        {o.other ? <Row icon="person_add" label={t('forSomeone') + ': ' + o.other.name} /> : null}
        {o.parcel ? <Row icon="package_2" label={[t('dBadge'), o.parcel.size ? t(('dSize_' + o.parcel.size) as 'dSize_small') : '', o.parcel.note].filter(Boolean).join(' · ')} /> : null}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
        <Icon name="payments" size={22} />
        <T w="b6" s={14} style={{ flex: 1 }}>
          {o.payment === 'WALLET' ? t('payWallet') : t('estFare') + ' · ' + t('cash')}
        </T>
        <T w="d8" s={20} tnum>
          {money(o.payment === 'WALLET' ? 0 : (o.to_pay ?? o.estimate.fare ?? 0))}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button title={t('decline')} variant="secondary" disabled={busy} onPress={() => useDrive.getState().decline()} />
        </View>
        <View style={{ flex: 1.4 }}>
          <Button title={t('accept')} variant="accent" disabled={busy} onPress={() => useDrive.getState().accept()} />
        </View>
      </View>
    </View>
  );
}

function PassengerBar({ onCancel }: { onCancel: () => void }) {
  const { c } = useTheme();
  const t = useT();
  const router = useRouter();
  const a = useDrive((s) => s.active);
  if (!a) return null;
  // a ride ordered for someone else: the driver calls that person
  const phone = a.other?.phone ?? a.passenger.phone;
  const callName = a.other?.name ?? a.passenger.name;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Press
        onPress={() => phone && Linking.openURL('tel:+' + phone)}
        scale={0.95}
        accessibilityRole="button"
        accessibilityLabel={t('callPassenger')}
        style={{ height: 46, flex: 1, borderRadius: 23, backgroundColor: c.surface2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Icon name="call" size={20} fill />
        <T w="b6" s={14} numberOfLines={1}>
          {callName || t('callPassenger')}
        </T>
      </Press>
      <Press onPress={() => router.push('/chat')} scale={0.95} accessibilityRole="button" accessibilityLabel={t('chat')} style={{ height: 46, paddingHorizontal: 16, borderRadius: 23, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="chat_bubble" size={20} fill />
        {a.chat_unread > 0 ? (
          <View style={{ position: 'absolute', top: 4, right: 6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <T w="b7" s={11} color={c.accentInk}>
              {String(a.chat_unread)}
            </T>
          </View>
        ) : null}
      </Press>
      <Press onPress={onCancel} scale={0.95} accessibilityRole="button" accessibilityLabel={t('cancelTrip')} style={{ height: 46, paddingHorizontal: 16, borderRadius: 23, backgroundColor: c.errSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="close" size={20} color={c.err} />
      </Press>
    </View>
  );
}

/** Driving to the passenger. */
export function PickupPanel({ onCancel }: { onCancel: () => void }) {
  const { c } = useTheme();
  const t = useT();
  const a = useDrive((s) => s.active);
  const pos = useDrive((s) => s.pos);
  const busy = useDrive((s) => s.busy);
  if (!a) return null;
  return (
    <View style={{ gap: 14 }}>
      <Title title={a.parcel ? t('goPickupParcel') : t('goPickup')} sub={a.from.text} />
      {a.via ? <Row icon="add_location_alt" label={t('stopLabel') + ': ' + (a.via.text || '')} /> : null}
      <Row icon="flag" label={a.to?.text || t('noDestination')} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button title={t('navigate')} variant="secondary" icon="near_me" onPress={() => openNavigation(a.from.lat, a.from.lng)} />
        </View>
        <View style={{ flex: 1.2 }}>
          <Button title={t('imHere')} variant="accent" disabled={busy} onPress={() => useDrive.getState().arrived()} />
        </View>
      </View>
      <PassengerBar onCancel={onCancel} />
    </View>
  );
}

/** At the pickup, the passenger is coming out. */
export function WaitingPanel({ onCancel }: { onCancel: () => void }) {
  const t = useT();
  const { c } = useTheme();
  const a = useDrive((s) => s.active);
  const busy = useDrive((s) => s.busy);
  const now = useNow(1000);
  if (!a) return null;
  const waited = a.arrived_at ? Math.max(0, Math.floor(now / 1000 - a.arrived_at)) : 0;
  // the free minutes count down; after them the paid waiting counts up with what it adds to the fare (as the passenger sees it)
  const w = a.wait;
  const freeLeft = w ? w.free_s - waited : 0;
  const paidS = w ? Math.max(0, -freeLeft) : 0;
  const paidSum = w ? Math.round((w.per_min * paidS) / 60 / 100) * 100 : 0;
  const sub = !w ? (a.parcel ? t('waitingParcelSub') : t('waitingSub')) : freeLeft > 0 ? t('freeWait') + ' · ' + t('thenPerMin').replace('{x}', money(w.per_min)) : t('paidWait') + ' · +' + money(paidSum);
  const clock = !w ? mmss(waited) : mmss(freeLeft > 0 ? freeLeft : paidS);
  return (
    <View style={{ gap: 14 }}>
      <Title title={a.parcel ? t('waitingParcel') : t('waitingTitle')} sub={sub} right={<T w="d8" s={26} tnum color={w && freeLeft <= 0 ? c.err : undefined}>{clock}</T>} />
      <Row icon="location_on" label={a.from.text} />
      <Button title={a.parcel ? t('startDelivery') : t('startTrip')} variant="accent" disabled={busy} onPress={() => useDrive.getState().startTrip()} />
      <PassengerBar onCancel={onCancel} />
    </View>
  );
}

/** The taximeter: what the passenger will pay is counted from the phone's GPS on the server. */
export function TripPanel() {
  const { c } = useTheme();
  const t = useT();
  const a = useDrive((s) => s.active);
  const next = useDrive((s) => s.next);
  const busy = useDrive((s) => s.busy);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const id = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(id);
  }, [sure]);
  if (!a) return null;
  return (
    <View style={{ gap: 14 }}>
      {/* no running price here: it distracted the driver; the fare is shown when the trip is over (SummaryPanel) */}
      {a.payment === 'WALLET' ? <Row icon="account_balance_wallet" label={t('paidWallet')} color={c.ok} /> : a.promo?.code ? <Row icon="sell" label={a.promo.code + ' · −' + money(a.promo.discount) + ' · ' + t('collect') + ': ' + money(a.to_pay ?? 0)} /> : null}
      {/* with a destination the price was fixed when the order was made (as Yandex Go's): its price and the road, not a taximeter;
          without one the taximeter counts (its km and the minutes standing) */}
      {a.to && a.estimate.fare != null && a.meter.mode !== 'meter' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat value={money(a.estimate.fare)} label={t('fixedPrice')} />
          <Stat value={a.estimate.distance_m ? km(a.estimate.distance_m) : '—'} label={t('distance')} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat value={km(a.meter.distance_m)} label={t('distance')} />
          <Stat value={mmss(a.meter.wait_s)} label={t('waitTime')} />
        </View>
      )}
      {a.via ? <Row icon="add_location_alt" label={t('stopLabel') + ': ' + (a.via.text || '')} /> : null}
      <Row icon="flag" label={a.to?.text || t('noDestination')} color={c.text1} />
      {next ? <Row icon="queue" label={t('nextOrder') + ': ' + (next.from.text || '—')} value={next.pickup_distance_m ? km(next.pickup_distance_m) : undefined} color={c.ok} /> : null}
      {a.parcel?.recipient ? (
        <View style={{ gap: 10 }}>
          <Row icon="package_2" label={t('dRecipient') + ': ' + a.parcel.recipient.name} />
          {a.parcel.recipient.phone ? (
            <Button title={t('dCallRecipient')} variant="secondary" icon="call" onPress={() => Linking.openURL('tel:+' + a.parcel?.recipient?.phone)} />
          ) : null}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {a.to ? (
          <View style={{ flex: 1 }}>
            {/* with a stop, the navigator goes through it first: Google Maps takes the stop as a waypoint */}
            <Button title={t('navigate')} variant="secondary" icon="near_me" onPress={() => a.to && openNavigation(a.to.lat, a.to.lng, a.via ?? undefined)} />
          </View>
        ) : null}
        <View style={{ flex: 1.3 }}>
          <Button
            title={(a.parcel ? t('finishDelivery') : t('finishTrip')) + (sure ? ' ✓' : '')}
            variant={sure ? 'danger' : 'accent'}
            disabled={busy}
            onPress={() => (sure ? useDrive.getState().finish() : setSure(true))}
          />
        </View>
      </View>
    </View>
  );
}

/** The trip is over: how much cash to take, what the service keeps, and a star rating for the passenger. */
export function SummaryPanel() {
  const { c } = useTheme();
  const t = useT();
  const s = useDrive((st) => st.summary);
  const [stars, setStars] = useState(0);
  if (!s) return null;
  const fare = s.fare ?? 0;
  const commission = s.commission ?? 0;
  const wallet = s.payment === 'WALLET';
  const discount = s.promo?.discount ?? 0;
  // in cash: the fare less the promo discount (the service makes the discount up to him); nothing when the wallet paid
  const cash = wallet ? 0 : (s.to_pay ?? fare);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <T w="b6" s={13.5} className="text-text-3">
          {t('collect')}
        </T>
        <T w="d8" s={42} lh={1.05} ls={-0.03} tnum>
          {money(cash)}
        </T>
        {wallet ? (
          <T w="b5" s={12.5} className="text-text-3" center>
            {t('walletNote')}
          </T>
        ) : null}
      </View>
      <View style={{ gap: 8, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
        <SumLine label={t('fare')} value={money(fare)} />
        {discount > 0 ? <SumLine label={t('discountLbl')} value={'− ' + money(discount)} /> : null}
        {(s.tip ?? 0) > 0 ? <SumLine label={t('tipLbl')} value={'+ ' + money(s.tip ?? 0)} /> : null}
        {commission > 0 ? <SumLine label={t('commission')} value={'− ' + money(commission)} /> : null}
        <SumLine label={t('yourNet')} value={money(fare - commission)} bold />
        <SumLine label={t('distance')} value={km(s.meter.distance_m)} />
      </View>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <T w="b6" s={13.5} className="text-text-3">
          {t('ratePassenger')}
        </T>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Press
              key={n}
              onPress={() => {
                setStars(n);
                useDrive.getState().rateSummary(n);
              }}
              scale={0.9}
              accessibilityRole="button"
              accessibilityLabel={n + ' star'}>
              <Icon name="star" size={34} fill={n <= stars} color={n <= stars ? c.warn : c.text3} />
            </Press>
          ))}
        </View>
      </View>
      <Button title={t('done')} variant="accent" onPress={() => useDrive.getState().closeSummary()} />
    </View>
  );
}

function SumLine({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
      <T w={bold ? 'b7' : 'b5'} s={14.5} className={bold ? undefined : 'text-text-2'}>
        {label}
      </T>
      <T w={bold ? 'd8' : 'b6'} s={bold ? 17 : 14.5} tnum>
        {value}
      </T>
    </View>
  );
}
