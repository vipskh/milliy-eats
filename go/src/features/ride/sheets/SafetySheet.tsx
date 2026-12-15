import { router } from 'expo-router';
import { Linking, View } from 'react-native';

import { PulseRing } from '@/components/motion';
import { SheetBody, SheetIn } from '@/components/sheet/Sheet';
import { Icon, type IconName } from '@/components/ui/icon';
import { ListGroup, ListRow } from '@/components/ui/list';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { PICKUP } from '@/data/places';
import { carLabel, DRIVER, vOf } from '@/data/vehicles';
import { taxi, taxiOn } from '@/services/taxi';
import { useAccount } from '@/store/account';
import { useRide } from '@/store/ride';
import { closeSheet, openSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, SheetLabel, useSheetEndPad } from './SheetParts';

/** Safety toolkit: emergency assistance, live car details, safety tools. */
export default function SafetySheet() {
  const { c } = useTheme();
  const veh = useRide((s) => s.veh);
  // the car and plate only once a driver has taken the order: while it is still looking, DRIVER and CARS hold the demo's or the last
  // trip's driver, and a wrong plate told to 112 is worse than none
  const assigned = useRide((s) => !taxiOn || !!s.booking?.driver);
  const trusted = useAccount((s) => s.trusted);
  const rideCheckOn = useAccount((s) => s.prefs.ridecheck);
  const endPad = useSheetEndPad();

  const rows: { icon: IconName; l: string; s: string; go: () => void }[] = [
    { icon: 'ios_share', l: 'Share my trip', s: taxiOn ? 'Send a live link of your trip' : 'Send live location to trusted contacts', go: () => openSheet('share') },
    taxiOn
      ? {
          icon: 'group' as IconName,
          l: 'Trusted contacts',
          s: trusted.length + ' contacts · SMS if you press Emergency',
          // as Milliy's: a toast with their names (the list is kept in Account → Safety)
          go: () => toast('Trusted contacts', trusted.map((t) => t.n).join(', ') || 'None added yet', 'group'),
        }
      : {
          icon: 'group' as IconName,
          l: 'Trusted contacts',
          s: `${trusted.length} contact${trusted.length === 1 ? '' : 's'} · auto-share at night`,
          go: () => toast('Trusted contacts', trusted.map((t) => t.n).join(', ') || 'None added yet', 'group'),
        },
    {
      icon: 'report',
      l: 'Report a safety issue',
      s: 'Tell us about anything that felt wrong',
      go: () => {
        if (taxiOn) {
          closeSheet();
          router.push('/report' as never);
          return;
        }
        toast('Report started', 'A safety agent will reply within minutes', 'report');
      },
    },
    {
      icon: 'sensors',
      l: 'RideCheck',
      // real in the taxi (taxi-server src/ridecheck.js): on or off in Settings
      s: !taxiOn ? 'We check in if your trip stops unexpectedly' : rideCheckOn ? 'On · we ask if your car stops or the trip runs long' : 'Off · turn it on in Settings',
      go: () => {
        if (!taxiOn) return toast('RideCheck is on', 'We’ll alert you if anything looks off', 'sensors');
        closeSheet();
        router.push('/settings');
      },
    },
  ];

  const shown = rows;

  // the taxi: 112 is called, and the trusted contacts get an SMS with the live link of the trip
  const emergency = () => {
    const id = useRide.getState().booking?.id;
    if (id)
      taxi
        .sos(id)
        .then((r) => {
          if (r.sent) toast('Your contacts were told', r.sent + ' SMS · live link of your trip', 'group');
        })
        .catch(() => {});
    void Linking.openURL('tel:112');
  };
  return (
    <>
      <RideSheetHeader icon="shield" title="Safety toolkit" sub="Tools to help you feel safe on every trip" />
      <SheetBody style={{ paddingBottom: endPad }}>
        <SheetIn delay={80}>
          <Press
            onPress={() => (taxiOn ? emergency() : toast('Prototype only', 'No emergency call was placed', 'emergency'))}
            scale={0.98}
            haptic="medium"
            accessibilityRole="button"
            accessibilityLabel={taxiOn ? 'Emergency assistance. Call 112' : 'Emergency assistance. Call 911'}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 24, backgroundColor: c.err, overflow: 'hidden' }}>
            <View style={{ width: 52, height: 52 }}>
              <PulseRing duration={2000} style={{ left: 0, top: 0, width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.3)' }} />
              <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="emergency" size={26} fill color="#FFFFFF" />
              </View>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <T w="d8" s={18} color="#FFFFFF">
                Emergency assistance
              </T>
              <T w="b5" s={12.5} lh={1.4} color="rgba(255,255,255,0.9)">
                {!taxiOn ? 'Call 911 · your live location and car details are shared' : assigned ? 'Call 112 · tell them the car and plate shown below' : 'Call 112 · a driver has not taken your order yet'}
              </T>
            </View>
            <Icon name="chevron_right" size={22} color="#FFFFFF" />
          </Press>
        </SheetIn>

        <SheetIn delay={140}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, padding: 14, borderRadius: 22, backgroundColor: c.surface2 }}>
            <View style={{ width: '50%', paddingRight: 4, gap: 2 }}>
              <T w="b5" s={11.5} className="text-text-3">
                Your car
              </T>
              <T w="b7" s={14} numberOfLines={1}>
                {assigned ? carLabel(veh) : vOf(veh).name}
              </T>
            </View>
            <View style={{ width: '50%', paddingLeft: 4, gap: 2 }}>
              <T w="b5" s={11.5} className="text-text-3">
                Plate
              </T>
              <T w="d8" s={15} ls={0.06}>
                {assigned ? DRIVER.plate : '—'}
              </T>
            </View>
            <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="my_location" size={16} color={c.ok} />
              <T w="b5" s={12.5} className="text-text-2" numberOfLines={1} style={{ flex: 1 }}>
                {!taxiOn ? 'Near ' + PICKUP.short + ', San Francisco' : assigned ? 'Near ' + PICKUP.short : 'Haydovchi hali topilmadi'}
              </T>
            </View>
          </View>
        </SheetIn>

        <SheetLabel>Tools</SheetLabel>

        <SheetIn delay={200}>
          <ListGroup>
            {shown.map((r) => (
              <ListRow key={r.l} icon={r.icon} tileSize={40} title={r.l} sub={r.s} minHeight={62} onPress={r.go} />
            ))}
          </ListGroup>
        </SheetIn>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 4 }}>
          <Icon name="support_agent" size={17} color={c.text3} />
          <T w="b5" s={12.5} className="text-text-3">
            Milliy safety team is available 24/7
          </T>
        </View>
      </SheetBody>
    </>
  );
}
