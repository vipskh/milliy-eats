import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { kBlink } from '@/components/motion';
import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Checkbox } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { ListGroup, ListRow } from '@/components/ui/list';
import { Initials, MiniRouteMap } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { CONTACTS } from '@/data/misc';
import { carLabel, DRIVER } from '@/data/vehicles';
import { ini } from '@/lib/format';
import { taxi, taxiOn } from '@/services/taxi';
import { useAccount } from '@/store/account';
import { useApp } from '@/store/app';
import { useRide } from '@/store/ride';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetLabel } from './SheetParts';

const SHARE_LINK = 'milliy.example/t/' + DRIVER.plate;

/** Share trip status: live preview card, contact picker, copy link / send. */
export default function ShareSheet() {
  const { c } = useTheme();
  const first = useApp((s) => s.user.first);
  const veh = useRide((s) => s.veh);
  const share = useRide((s) => s.share);
  // the taxi: the passenger's own trusted contacts (Account → Trusted contacts), not the prototype's; the driver only once one has
  // taken the order (before that DRIVER holds the last trip's or the demo's)
  const trusted = useAccount((s) => s.trusted);
  const assigned = useRide((s) => !taxiOn || !!s.booking?.driver);
  const list = taxiOn ? trusted.map((t) => ({ n: t.n, s: t.p })) : CONTACTS;
  const chosen = share.filter((i) => i < list.length);
  const n = chosen.length;

  /** The link of the trip in hand (the taxi server makes one that anyone can open, no sign-in). */
  const link = async () => {
    const id = useRide.getState().booking?.id;
    if (!id) throw new Error('no trip');
    return (await taxi.share(id)).url;
  };
  const copyLink = async () => {
    try {
      const url = await link();
      await Clipboard.setStringAsync(url);
      toast('Link copied', url, 'link');
    } catch {
      toast('Couldn’t share', 'Check the connection and try again', 'error');
    }
  };

  /** The taxi: the server texts the live link to the chosen trusted contacts (only numbers of the passenger's own list). */
  const sendSms = async () => {
    const id = useRide.getState().booking?.id;
    try {
      if (!id) throw new Error('no trip');
      const r = await taxi.shareSms(id, chosen.map((i) => trusted[i].p));
      if (r.recent) return toast('Already sent', 'Try again in 2 minutes', 'schedule');
      if (!r.sent) throw new Error('not sent');
      closeSheet();
      toast('Trip shared', r.sent + ' SMS · live link of your trip', 'ios_share');
    } catch {
      toast('Couldn’t share', 'Check the connection and try again', 'error');
    }
  };

  const send = () => {
    if (!n) return;
    if (taxiOn) {
      void sendSms();
      return;
    }
    closeSheet();
    toast('Trip shared', n + ' contact' + (n > 1 ? 's' : '') + ' can follow your ride', 'ios_share');
  };

  return (
    <>
      <RideSheetHeader icon="share_location" tone="surface" title="Share trip status" sub="They’ll see your route, car and ETA live" />
      <SheetBody>
        <SheetIn delay={80}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 22, backgroundColor: c.surface2 }}>
            {/* the taxi: the driver's picture (maps are Yandex MapKit only, never the drawn one) */}
            {!taxiOn ? (
              <MiniRouteMap size={76} radius={16} rider ends={false} />
            ) : assigned ? (
              <Initials text={DRIVER.ini} size={76} fontSize={24} uri={DRIVER.photo} />
            ) : (
              <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: c.surface3, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="directions_car" size={30} />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Animated.View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor: c.ok,
                    animationName: kBlink,
                    animationDuration: 1200,
                    animationIterationCount: 'infinite',
                  }}
                />
                <T w="b7" s={11} ls={0.08} upper color={c.ok}>
                  Live preview
                </T>
              </View>
              <T w="b7" s={15} numberOfLines={1}>
                {assigned ? first + ' is riding with ' + DRIVER.first : 'Finding your driver'}
              </T>
              {assigned ? (
                <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
                  {carLabel(veh) + ' · ' + DRIVER.plate}
                </T>
              ) : null}
            </View>
          </View>
        </SheetIn>

        {(
          <>
        <SheetLabel
          right={
            <T w="b6" s={12} className="text-text-3">
              {n + ' selected'}
            </T>
          }>
          Contacts
        </SheetLabel>

        <SheetIn delay={140}>
          <ListGroup>
            {list.length === 0 ? (
              // no trusted contacts yet: Account → Trusted contacts, where they are added
              <ListRow
                leading={<Icon name="person_add" size={22} />}
                title="Add a contact"
                sub="Name and phone number"
                minHeight={62}
                onPress={() => {
                  closeSheet();
                  router.push('/profile/contacts' as never);
                }}
              />
            ) : null}
            {list.map((x, i) => (
              <ListRow
                key={x.n + i}
                leading={<Initials text={ini(x.n)} size={42} fontSize={14} />}
                title={x.n}
                sub={x.s}
                minHeight={62}
                trailing={<Checkbox on={share.includes(i)} />}
                onPress={() => useRide.getState().toggleShare(i)}
              />
            ))}
          </ListGroup>
        </SheetIn>
          </>
        )}
      </SheetBody>
      <SheetFooter row>
        <Press
          onPress={() => {
            if (taxiOn) {
              void copyLink();
              return;
            }
            Clipboard.setStringAsync('https://' + SHARE_LINK).catch(() => {});
            toast('Link copied', SHARE_LINK, 'link');
          }}
          scale={0.97}
          accessibilityRole="button"
          accessibilityLabel="Copy link"
          style={{ height: 58, paddingHorizontal: 18, borderRadius: 18, backgroundColor: c.surface2, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="link" size={20} />
          <T w="b7" s={15}>
            Copy link
          </T>
        </Press>
        <View style={{ flex: 1 }}>
          <Press
            onPress={send}
            scale={0.98}
            haptic={n ? 'medium' : 'none'}
            accessibilityRole="button"
            accessibilityState={{ disabled: !n }}
            accessibilityLabel={n ? 'Share with ' + n : 'Select contacts'}
            style={{
              height: 58,
              borderRadius: 18,
              backgroundColor: c.inv,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              opacity: n ? 1 : 0.4,
            }}>
            <Icon name="send" size={19} color={c.invInk} />
            <T w="b7" s={16} color={c.invInk} numberOfLines={1}>
              {n ? 'Share with ' + n : 'Select contacts'}
            </T>
          </Press>
        </View>
      </SheetFooter>
    </>
  );
}
