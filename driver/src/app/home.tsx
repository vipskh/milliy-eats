import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useBottomPad, useTopPad } from '@/components/ui/layout';
import { DriveMap } from '@/features/map/DriveMap';
import { IdlePanel, OfferPanel, PickupPanel, SummaryPanel, TripPanel, WaitingPanel } from '@/features/drive/panels';
import { useT } from '@/lib/i18n';
import { useApp } from '@/store/app';
import { pollEvery } from '@/services/live';
import { useDrive, watchGps } from '@/store/drive';
import { useLost } from '@/store/lost';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** The driver's one screen: the map, and a panel that is whatever the phase asks for. */
export default function Home() {
  const { c } = useTheme();
  const router = useRouter();
  const t = useT();
  const top = useTopPad(6);
  const bottom = useBottomPad(16);
  const phase = useDrive((s) => s.phase);
  const gpsDenied = useDrive((s) => s.gpsDenied);
  // an order offered during the trip (order chaining)
  const offer = useDrive((s) => s.offer);
  const [panelH, setPanelH] = useState(340);
  const [cancelling, setCancelling] = useState(false);

  // sign-in state, GPS, and the one-second loop (test GPS, polling the server, telling it where the phone is)
  useEffect(() => {
    void useDrive.getState().init();
    let stop = () => {};
    let off = false;
    void watchGps().then((s) => {
      if (off) s();
      else stop = s;
    });
    // waiting for orders the server is asked every 6 s (a push about a new order asks at once); with an offer or an order, every 3 s
    let polledAt = Date.now();
    const iv = setInterval(() => {
      const d = useDrive.getState();
      d.fakeStep();
      d.sendPos();
      d.autoArrive();
      // with the live socket up every offer and step comes over it at once (numbered notes: missed ones come on reconnect), so the
      // asking is only a safety net every 2 minutes; without it, every 6 s waiting and 3 s with an order, as before
      if (Date.now() - polledAt >= (d.phase === 'online' ? pollEvery(6000, 120000) : pollEvery(3000, 120000))) {
        polledAt = Date.now();
        void d.poll();
      }
    }, 1000);
    return () => {
      off = true;
      stop();
      clearInterval(iv);
    };
  }, []);

  useEffect(() => {
    if (phase !== 'pickup' && phase !== 'waiting') setCancelling(false);
  }, [phase]);

  const name = useApp((s) => s.user.first);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <DriveMap pad={panelH} />
      <View style={{ position: 'absolute', top, left: 16, right: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Press
            onPress={() => router.push('/profile')}
            accessibilityRole="button"
            accessibilityLabel={t('profile')}
            scale={0.92}
            style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: c.bg, boxShadow: c.shadow, alignItems: 'center', justifyContent: 'center' }}>
            <T w="d8" s={18}>
              {(name || '•').slice(0, 1).toUpperCase()}
            </T>
          </Press>
          {/* the wordmark, as on the rider's home screen */}
          <View style={{ height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: c.bg, boxShadow: c.shadow, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <T w="d8" s={18} ls={-0.03}>
              Milliy
            </T>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.accent, marginTop: 6 }} />
          </View>
          <IconButton
            icon={phase === 'pickup' || phase === 'waiting' || phase === 'trip' ? 'shield' : 'account_balance_wallet'}
            label={phase === 'pickup' || phase === 'waiting' || phase === 'trip' ? t('sos') : t('earnings')}
            variant="bg"
            iconSize={22}
            onPress={() => router.push(phase === 'pickup' || phase === 'waiting' || phase === 'trip' ? '/safety' : '/earnings')}
          />
        </View>
        {/* a passenger of one of the driver's rides left something: asked until answered (only while no order is in hand) */}
        {phase === 'offline' || phase === 'online' ? <LostCard /> : null}
        {gpsDenied ? (
          <View style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: c.errSoft }}>
            <T w="b6" s={12.5} color={c.err} numberOfLines={2}>
              {t('gpsDenied')}
            </T>
          </View>
        ) : null}
      </View>

      <View
        onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingTop: 10,
          paddingHorizontal: 20,
          paddingBottom: bottom + 8,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          backgroundColor: c.bg,
          boxShadow: '0 -4px 24px rgba(0,0,0,0.14)',
          gap: 12,
        }}>
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.lineStrong }} />
        {cancelling ? (
          <CancelReasons onClose={() => setCancelling(false)} />
        ) : phase === 'offer' || (phase === 'trip' && offer) ? (
          <OfferPanel />
        ) : phase === 'pickup' ? (
          <PickupPanel onCancel={() => setCancelling(true)} />
        ) : phase === 'waiting' ? (
          <WaitingPanel onCancel={() => setCancelling(true)} />
        ) : phase === 'trip' ? (
          <TripPanel />
        ) : phase === 'summary' ? (
          <SummaryPanel />
        ) : (
          <IdlePanel />
        )}
      </View>
    </View>
  );
}

/** "Why are you cancelling?": the driver's reasons from the server, then the order goes back to searching for someone else. */
function CancelReasons({ onClose }: { onClose: () => void }) {
  const { c } = useTheme();
  const t = useT();
  const lang = useApp((s) => s.lang);
  const reasons = useDrive((s) => s.reasons);
  const busy = useDrive((s) => s.busy);
  return (
    <View style={{ gap: 10 }}>
      <T w="d8" s={22} lh={1.1}>
        {t('cancelWhy')}
      </T>
      {reasons.map((r) => (
        <Press
          key={r.id}
          disabled={busy}
          onPress={() => {
            void useDrive.getState().cancel(r.id);
          }}
          scale={0.98}
          accessibilityRole="button"
          accessibilityLabel={r[lang] || r.uz}>
          <View style={{ minHeight: 52, paddingHorizontal: 16, borderRadius: 14, backgroundColor: c.surface2, justifyContent: 'center' }}>
            <T w="b6" s={15}>
              {r[lang] || r.uz}
            </T>
          </View>
        </Press>
      ))}
      <Press onPress={onClose} scale={0.98} accessibilityRole="button" accessibilityLabel={t('keep')}>
        <View style={{ height: 52, borderRadius: 14, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
          <T w="b7" s={15.5} color={c.invInk}>
            {t('keep')}
          </T>
        </View>
      </Press>
    </View>
  );
}

/**
 * "A passenger may have left something": the newest lost item of the driver's rides, with "Found it" / "Not found". Found: the card
 * stays with the passenger's name, "Call" (to bring it back) and "Returned it", which closes it.
 */
function LostCard() {
  const { c } = useTheme();
  const t = useT();
  const item = useLost((s) => s.items[0]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void useLost.getState().load();
  }, []);
  if (!item) return null;
  const answer = async (a: 'found' | 'not_found' | 'returned') => {
    if (busy) return;
    setBusy(true);
    try {
      await useLost.getState().answer(item.id, a);
      toast(a === 'returned' ? t('lostReturnedThanks') : t('lostThanks'), undefined, 'check_circle');
    } catch (e) {
      toast(e instanceof Error ? e.message : t('networkErr'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ padding: 14, borderRadius: 20, backgroundColor: c.bg, boxShadow: c.shadow, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="backpack" size={20} color={c.accentInk} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T w="b7" s={14} numberOfLines={1}>
            {item.found ? t('lostReturnTitle') : t('lostTitle')}
          </T>
          <T w="b5" s={12.5} className="text-text-2" numberOfLines={2}>
            {item.text + ' · ' + item.number + (item.found && item.passenger?.name ? ' · ' + item.passenger.name : '')}
          </T>
        </View>
      </View>
      {item.found ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Press
            onPress={() => {
              if (item.passenger?.phone) void Linking.openURL('tel:+' + item.passenger.phone.replace(/\D/g, ''));
            }}
            disabled={!item.passenger?.phone}
            scale={0.97}
            haptic="select"
            accessibilityRole="button"
            accessibilityLabel={t('lostCall')}
            style={{ flex: 1, height: 42, borderRadius: 14, backgroundColor: c.surface2, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="call" size={18} fill />
            <T w="b7" s={14}>
              {t('lostCall')}
            </T>
          </Press>
          <Press
            onPress={() => void answer('returned')}
            disabled={busy}
            scale={0.97}
            haptic="medium"
            accessibilityRole="button"
            accessibilityLabel={t('lostReturned')}
            style={{ flex: 1, height: 42, borderRadius: 14, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
            <T w="b7" s={14} color={c.invInk}>
              {t('lostReturned')}
            </T>
          </Press>
        </View>
      ) : (
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Press
          onPress={() => void answer('not_found')}
          disabled={busy}
          scale={0.97}
          haptic="select"
          accessibilityRole="button"
          accessibilityLabel={t('lostNotFound')}
          style={{ flex: 1, height: 42, borderRadius: 14, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <T w="b7" s={14}>
            {t('lostNotFound')}
          </T>
        </Press>
        <Press
          onPress={() => void answer('found')}
          disabled={busy}
          scale={0.97}
          haptic="medium"
          accessibilityRole="button"
          accessibilityLabel={t('lostFound')}
          style={{ flex: 1, height: 42, borderRadius: 14, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
          <T w="b7" s={14} color={c.invInk}>
            {t('lostFound')}
          </T>
        </Press>
      </View>
      )}
    </View>
  );
}
