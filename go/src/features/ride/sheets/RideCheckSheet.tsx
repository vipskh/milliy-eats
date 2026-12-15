import { useEffect, useState } from 'react';
import { Linking, Vibration, View } from 'react-native';

import { PulseRing } from '@/components/motion';
import { SheetBody, SheetIn } from '@/components/sheet/Sheet';
import { Icon, type IconName } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { taxi } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RideSheetHeader, useSheetEndPad } from './SheetParts';

/** What RideCheck noticed, in the app's words (the server's kinds: taxi-server src/ridecheck.js). */
const NOTICED: Record<'stop' | 'long' | 'signal', [IconName, string, string]> = {
  stop: ['stop_circle', 'Your car has been stopped for a while', 'It has not moved for over 5 minutes and you are not at your destination yet.'],
  long: ['schedule', 'This trip is taking much longer than expected', 'It has run more than twice its estimated time.'],
  signal: ['signal_cellular_alt', 'We lost contact with your driver', 'The driver’s phone has not sent its location for a few minutes.'],
};

/**
 * RideCheck (the server asks during a trip): what it noticed, "I'm OK" (nothing more is asked for 10 minutes) and "I need help" — the
 * Safety toolkit's emergency card: 112 is called and the trusted contacts get the live link. No answer in 5 minutes reaches our safety
 * team. Opened by store/ride.ts when the booking carries the question.
 */
export default function RideCheckSheet() {
  const { c } = useTheme();
  const endPad = useSheetEndPad();
  const ask = useRide((s) => s.booking?.ridecheck);
  const id = useRide((s) => s.booking?.id);
  const [busy, setBusy] = useState(false);
  const kind = ask?.kind ?? 'stop';
  const [icon, title, line] = NOTICED[kind] ?? NOTICED.stop;
  // the server pushes the question every 10 s until it is answered; while the sheet is open the phone vibrates at the same pace itself
  useEffect(() => {
    const buzz = () => Vibration.vibrate([0, 400, 200, 400]);
    buzz();
    const h = setInterval(buzz, 10000);
    return () => {
      clearInterval(h);
      Vibration.cancel();
    };
  }, []);

  const ok = async () => {
    if (!id || busy) return closeSheet();
    setBusy(true);
    try {
      await taxi.rideCheck(id, 'ok');
      toast('Glad you’re OK', 'We’ll keep an eye on your trip', 'verified_user');
    } catch {
      toast('Could not send', 'Check your connection', 'error');
    } finally {
      setBusy(false);
      closeSheet();
    }
  };
  const help = () => {
    if (id)
      taxi
        .rideCheck(id, 'help')
        .then((r) => {
          if (r.sos?.sent) toast('Your contacts were told', r.sos.sent + ' SMS · live link of your trip', 'group');
        })
        .catch(() => {});
    void Linking.openURL('tel:112');
    closeSheet();
  };

  return (
    <>
      <RideSheetHeader icon="sensors" title="Is everything OK?" sub="RideCheck noticed something unusual on your trip" />
      <SheetBody style={{ paddingBottom: endPad, gap: 12 }}>
        <SheetIn delay={60}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: c.surface2 }}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} size={22} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <T w="b7" s={15}>
                {title}
              </T>
              <T w="b5" s={12.5} lh={1.4} className="text-text-3">
                {line}
              </T>
            </View>
          </View>
        </SheetIn>

        <SheetIn delay={110}>
          <Button title="Yes, I’m OK" icon="check_circle" variant="accent" disabled={busy} onPress={() => void ok()} />
        </SheetIn>

        <SheetIn delay={160}>
          <Press
            onPress={help}
            scale={0.98}
            haptic="medium"
            accessibilityRole="button"
            accessibilityLabel="I need help. Call 112"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 24, backgroundColor: c.err, overflow: 'hidden' }}>
            <View style={{ width: 52, height: 52 }}>
              <PulseRing duration={2000} style={{ left: 0, top: 0, width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.3)' }} />
              <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="emergency" size={26} fill color="#FFFFFF" />
              </View>
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <T w="d8" s={18} color="#FFFFFF">
                I need help
              </T>
              <T w="b5" s={12.5} lh={1.4} color="rgba(255,255,255,0.9)">
                Call 112 · your trusted contacts get the live link of your trip
              </T>
            </View>
            <Icon name="chevron_right" size={22} color="#FFFFFF" />
          </Press>
        </SheetIn>

        <SheetIn delay={210}>
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
            <Icon name="info" size={16} color={c.text3} />
            <T w="b5" s={12} lh={1.45} className="text-text-3" style={{ flex: 1 }}>
              If you don’t answer within 5 minutes, our safety team is told about your trip.
            </T>
          </View>
        </SheetIn>
      </SheetBody>
    </>
  );
}
