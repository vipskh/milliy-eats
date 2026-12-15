import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Icon, type IconName } from '@/components/ui/icon';
import { Initials, ProgressBar } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { PICKUP } from '@/data/places';
import { carLabel, DRIVER } from '@/data/vehicles';
import { fmtT, mi, mmss, money } from '@/lib/format';
import { taxiOn } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { openSheet, toast } from '@/store/ui';
import { selectedPay, useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';
import { ActionTile, CountTile, PhaseTitle, ShadowArt } from '../parts';
import { useSheetScroll } from '../sheetScroll';
import { useNowMinutes, usePhaseContent, useRideQuote } from '../useRideLayout';

const openChat = (router: ReturnType<typeof useRouter>) => {
  useRide.getState().markChatRead();
  router.push('/chat');
};
const openCall = (router: ReturnType<typeof useRouter>) => {
  if (taxiOn) {
    const phone = useRide.getState().booking?.driver?.phone;
    if (phone) void Linking.openURL('tel:+' + phone);
    return;
  }
  useRide.getState().startCall();
  router.push('/call');
};

/** Three equal action tiles. */
function ActionGrid({ items }: { items: { l: string; icon: IconName; color?: string; go: () => void }[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {items.map((a) => (
        <View key={a.l} style={{ flex: 1, minWidth: 0 }}>
          <ActionTile
            icon={<Icon name={a.icon} size={24} color={a.color} />}
            label={a.l}
            color={a.color}
            onPress={a.go}
          />
        </View>
      ))}
    </View>
  );
}

/** Round 44/50pt surface button (message / call). */
function RoundAction({
  icon,
  label,
  size,
  fill,
  onPress,
}: {
  icon: IconName;
  label: string;
  size: number;
  fill?: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  return (
    <Press
      onPress={onPress}
      scale={0.92}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c.surface2,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={icon} size={size >= 50 ? 22 : 20} fill={fill} />
    </Press>
  );
}

/** Ride sheet · arriving: ETA, driver + car, PIN, message / call, Safety · Share · Cancel. */
export function ArrivingPhase() {
  const sheetScroll = useSheetScroll();
  const router = useRouter();
  const { c } = useTheme();
  const veh = useRide((s) => s.veh);
  const drvT = useRide((s) => s.drvT);
  const arrived = useRide((s) => s.arrived);
  const unreadServer = useRide((s) => s.booking?.chat_unread ?? 0);
  const chatReadLocal = useRide((s) => s.chatRead);
  const driverMsgsLocal = useRide((s) => s.msgs.filter((m) => !m.me).length);
  const chatRead = taxiOn ? unreadServer === 0 : chatReadLocal;
  const driverMsgs = taxiOn ? unreadServer : driverMsgsLocal;
  const { v } = useRideQuote();
  const now = useNowMinutes();
  const etaMin = Math.max(1, Math.ceil((1 - drvT) * v.eta));
  // the driver is there: the free waiting counts down, then the paid waiting counts up (the server charges it the same way)
  const arrivedAt = useRide((s) => s.booking?.arrived_at ?? null);
  const wait = useRide((s) => s.booking?.wait ?? null);
  const [, tick] = useState(0);
  const clockOn = taxiOn && arrived && arrivedAt != null && wait != null;
  useEffect(() => {
    if (!clockOn) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [clockOn]);
  const waited = clockOn ? Math.max(0, Math.floor(Date.now() / 1000) - (arrivedAt as number)) : 0;
  const freeLeft = clockOn ? (wait as { free_s: number }).free_s - waited : 0;
  const paidS = clockOn ? Math.max(0, -freeLeft) : 0;
  const paidSum = clockOn ? Math.round(((wait as { per_min: number }).per_min * paidS) / 60 / 100) * 100 : 0;
  const clock = (sec: number) => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');

  return (
    // one scroll, as home: the sheet takes the height of what is in it (useRideLayout), so no empty band is left below (the taxi has
    // no PIN row); on a small screen (over 70%) it scrolls
    <ScrollView
      {...sheetScroll}
      style={{ flex: 1 }}
      showsVerticalScrollIndicator={false}
      onContentSizeChange={(w, h) => {
        sheetScroll.onContentSizeChange(w, h);
        if (Math.abs(usePhaseContent.getState().arriving - h) > 1) usePhaseContent.getState().set('arriving', Math.round(h));
      }}>
      <FadeUp style={{ gap: 10, paddingHorizontal: 20, paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <PhaseTitle
            style={{ flex: 1 }}
            lh={1.15}
            title={arrived ? DRIVER.first + ' has arrived' : 'Meet at the pickup point'}
            sub={
              clockOn
                ? freeLeft > 0
                  ? 'Free waiting · then ' + money((wait as { per_min: number }).per_min) + ' a minute'
                  : 'Paid waiting · ' + money(paidSum)
                : arrived
                  ? `Waiting at ${PICKUP.short} · 2 min free wait`
                  : 'Arriving in ' + etaMin + ' min · ' + fmtT(now + etaMin)
            }
          />
          {clockOn ? (
            <CountTile big={clock(freeLeft > 0 ? freeLeft : paidS)} small={freeLeft > 0 ? 'free' : 'paid'} warn={freeLeft <= 0} />
          ) : (
            <CountTile big={arrived ? 'Now' : String(etaMin)} small={arrived ? 'here' : 'min'} />
          )}
        </View>
        <ProgressBar pct={Math.round(drvT * 100)} />
      </FadeUp>
        <FadeUp delay={60} style={{ gap: 10, paddingHorizontal: 20, paddingBottom: 16 }}>
          <Press
            onPress={() => router.push('/driver')}
            scale={0.99}
            accessibilityRole="button"
            accessibilityLabel={`Driver ${DRIVER.name}, ${carLabel(veh)}, plate ${DRIVER.plate}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingBottom: 2 }}
          >
            <View style={{ width: 60, height: 60 }}>
              <Initials text={DRIVER.ini} size={60} fontSize={19} uri={DRIVER.photo} />
              <View
                style={{
                  position: 'absolute',
                  bottom: -8,
                  left: 0,
                  right: 0,
                  alignItems: 'center',
                }}
              >
                <View
                  style={{
                    height: 20,
                    paddingHorizontal: 6,
                    borderRadius: 10,
                    backgroundColor: c.bg,
                    borderWidth: 1,
                    borderColor: c.lineStrong,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 2,
                  }}
                >
                  <Icon name="star" size={12} fill />
                  <T w="b7" s={11}>
                    {DRIVER.rating}
                  </T>
                </View>
              </View>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <T w="b7" s={16} numberOfLines={1}>
                {DRIVER.first}
              </T>
              <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
                {carLabel(veh)}
              </T>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Press
                onPress={() => {
                  useRide.getState().setVSel(veh);
                  openSheet('vehicle');
                }}
                scale={0.95}
                accessibilityRole="button"
                accessibilityLabel="Vehicle details"
                style={{
                  width: 88,
                  height: 46,
                  marginTop: -6,
                  marginBottom: -2,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ShadowArt xml={v.art} width={88} height={42} />
              </Press>
              <View
                style={{
                  paddingVertical: 5,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  backgroundColor: c.surface2,
                }}
              >
                <T w="d8" s={17} ls={0.06}>
                  {DRIVER.plate}
                </T>
              </View>
              <T w="b5" s={12} className="text-text-3">
                {DRIVER.trips}
              </T>
            </View>
          </Press>

          {DRIVER.pin ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingVertical: 10,
              paddingHorizontal: 12,
              borderRadius: 14,
              backgroundColor: c.accentSoft,
            }}
          >
            <Icon name="verified_user" size={22} fill color={c.accentText} />
            <T w="b5" s={13} lh={1.35} style={{ flex: 1 }}>
              {DRIVER.pinText}
            </T>
            <View
              style={{ flexDirection: 'row', gap: 4 }}
              accessible
              accessibilityLabel={`PIN ${DRIVER.pin.split('').join(' ')}`}
            >
              {DRIVER.pin.split('').map((n, i) => (
                <View
                  key={i}
                  style={{
                    width: 26,
                    height: 32,
                    borderRadius: 7,
                    backgroundColor: c.bg,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <T w="d8" s={17}>
                    {n}
                  </T>
                </View>
              ))}
            </View>
          </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Press
                onPress={() => openChat(router)}
                scale={0.98}
                accessibilityRole="button"
                accessibilityLabel={`Message ${DRIVER.first}`}
                style={{
                  height: 50,
                  borderRadius: 25,
                  backgroundColor: c.surface2,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingHorizontal: 18,
                }}
              >
                <Icon name="chat_bubble" size={20} />
                <T w="b5" s={14.5} className="text-text-3" numberOfLines={1} style={{ flex: 1 }}>
                  {'Message ' + DRIVER.first}
                </T>
                {!chatRead ? (
                  <View
                    style={{
                      minWidth: 20,
                      height: 20,
                      borderRadius: 10,
                      paddingHorizontal: 5,
                      backgroundColor: c.accent,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <T w="b7" s={11} color={c.accentInk}>
                      {String(driverMsgs)}
                    </T>
                  </View>
                ) : null}
              </Press>
            </View>
            <RoundAction icon="call" label="Call driver" size={50} fill onPress={() => openCall(router)} />
          </View>

          <ActionGrid
            items={[
              { l: 'Safety', icon: 'shield', go: () => openSheet('safety') },
              { l: 'Share trip', icon: 'ios_share', go: () => openSheet('share') },
              { l: 'Cancel', icon: 'close', color: c.err, go: () => openSheet('cancel') },
            ]}
          />
        </FadeUp>
    </ScrollView>
  );
}

/** Ride sheet · trip: progress to the destination, driver, actions and the fare / split row. */
export function TripPhase() {
  const sheetScroll = useSheetScroll();
  const router = useRouter();
  const { c } = useTheme();
  const veh = useRide((s) => s.veh);
  const tripT = useRide((s) => s.tripT);
  const pay = useWallet(selectedPay);
  const { v, d, total, minutes } = useRideQuote();
  const now = useNowMinutes();
  const remMin = Math.max(1, Math.ceil((1 - tripT) * minutes));
  // no destination: the trip is counted by the taximeter, so there is no road left to show
  const meter = useRide((s) => s.booking?.meter);
  const noDest = useRide((s) => !!s.booking && s.booking.to === null);
  const metered = taxiOn && noDest && !!meter;

  return (
    <View style={{ flex: 1 }}>
      {/* the arrival time and the progress stay in view; the rest scrolls when a small screen needs it */}
      <FadeUp style={{ gap: 10, paddingHorizontal: 20, paddingBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <PhaseTitle
            style={{ flex: 1 }}
            lh={1.15}
            title={metered ? 'Taximeter running' : 'Heading to ' + d.name}
            sub={metered && meter ? mi(meter.distance_m / 1000) + ' driven · ' + mmss(meter.wait_s) + ' waiting' : 'Arriving at ' + fmtT(now + remMin) + ' · ' + mi(d.km * (1 - tripT)) + ' left'}
          />
          <CountTile big={metered && meter ? (meter.distance_m / 1000).toFixed(1) : String(remMin)} small={metered ? 'km' : 'min'} />
        </View>
        <ProgressBar pct={Math.round(tripT * 100)} />
      </FadeUp>
      <ScrollView {...sheetScroll} style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <FadeUp delay={60} style={{ gap: 10, paddingHorizontal: 20, paddingBottom: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Initials text={DRIVER.ini} size={46} fontSize={15} uri={DRIVER.photo} />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <T w="b7" s={15} numberOfLines={1}>
                {DRIVER.first + ' · ' + DRIVER.plate}
              </T>
              <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
                {carLabel(veh)}
              </T>
            </View>
            <RoundAction icon="chat_bubble" label="Message" size={44} onPress={() => openChat(router)} />
            <RoundAction icon="call" label="Call" size={44} fill onPress={() => openCall(router)} />
          </View>

          <ActionGrid
            items={[
              { l: 'Safety', icon: 'shield', go: () => openSheet('safety') },
              { l: 'Share status', icon: 'ios_share', go: () => openSheet('share') },
              {
                l: 'Add stop',
                icon: 'add_location_alt',
                go: () =>
                  toast('Stop requested', DRIVER.first + ' will confirm the change', 'add_location_alt'),
              },
            ]}
          />

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: c.line,
            }}
          >
            <Icon name={pay.icon} size={22} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b6" s={14.5} numberOfLines={1}>
                {pay.t}
              </T>
              <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                {money(total) + ' · ' + v.name}
              </T>
            </View>
            {/* splitting the fare with a friend waits for card payments (both pay by card, the friend accepts first) */}
            {taxiOn ? null : (
            <Press
              onPress={() =>
                toast('Split request sent', 'Leo Chen will get a request for ' + money(total / 2), 'group')
              }
              scale={0.95}
              accessibilityRole="button"
              accessibilityLabel="Split fare"
              style={{
                height: 34,
                paddingHorizontal: 12,
                borderRadius: 17,
                backgroundColor: c.surface2,
                justifyContent: 'center',
              }}
            >
              <T w="b6" s={13}>
                Split fare
              </T>
            </Press>
            )}
          </View>
        </FadeUp>
      </ScrollView>
    </View>
  );
}
