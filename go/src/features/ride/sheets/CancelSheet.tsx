import { useState } from 'react';
import { View } from 'react-native';

import { PulseRing } from '@/components/motion';
import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { CANCEL_REASONS } from '@/data/misc';
import { DRIVER } from '@/data/vehicles';
import { money } from '@/lib/format';
import { CANCEL_FEE } from '@/lib/pricing';
import { taxiOn } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { useRideQuote } from '../useRideLayout';
import { RideSheetHandle, SheetCTA, SheetLabel } from './SheetParts';

/** Cancel ride: fee notice, reason chips, keep / cancel. */
export default function CancelSheet() {
  const { c } = useTheme();
  const arrived = useRide((s) => s.arrived);
  const drvT = useRide((s) => s.drvT);
  const { v } = useRideQuote();
  const [reason, setReason] = useState('');
  const etaMin = Math.max(1, Math.ceil((1 - drvT) * v.eta));
  // the taxi server decides: free for the first minutes after the driver accepted, the fee once he has arrived or that time is over
  const feeNow = useRide((s) => (taxiOn ? (s.booking?.cancel_fee_now ?? 0) : CANCEL_FEE));
  const amount = useRide((s) => (taxiOn ? (s.booking?.cancel_fee_amount ?? CANCEL_FEE) : CANCEL_FEE));
  const freeMin = useRide((s) => Math.max(1, Math.round((s.booking?.cancel_free_s ?? 120) / 60)));
  const fee = taxiOn && feeNow === 0 ? 'Free' : money(feeNow);

  const msg = taxiOn && feeNow === 0
    ? `Cancelling is free for now. A ${money(amount)} fee applies once ${DRIVER.first} arrives or after ${freeMin} min.`
    : arrived
    ? `${DRIVER.first} is already waiting for you. A ${fee} cancellation fee will apply.`
    : `${DRIVER.first} is ${etaMin} min away. Cancel now and a ${fee} fee may apply, since your driver is already on the way.`;

  const doCancel = () => {
    closeSheet();
    useRide.getState().cancelRide();
    toast('Ride canceled', 'We’ve let ' + DRIVER.first + ' know', 'close');
  };

  return (
    <>
      <RideSheetHandle />
      <SheetBody>
        <SheetIn delay={60} style={{ alignItems: 'center', gap: 12, paddingTop: 14 }}>
          <View style={{ width: 76, height: 76 }}>
            <PulseRing duration={2400} style={{ left: 0, top: 0, width: 76, height: 76, borderRadius: 38, backgroundColor: c.errSoft }} />
            <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: c.errSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="no_crash" size={36} fill color={c.err} />
            </View>
          </View>
          <T w="d8" s={26} lh={1.08} ls={-0.025} center>
            Cancel your ride?
          </T>
          <T w="b5" s={14.5} lh={1.5} className="text-text-2" center style={{ maxWidth: 300 }}>
            {msg}
          </T>
        </SheetIn>

        {(
        <SheetIn delay={120}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, backgroundColor: c.surface2 }}>
            <Icon name="receipt_long" size={21} />
            <View style={{ flex: 1, gap: 2 }}>
              <T w="b7" s={14.5}>
                Cancellation fee
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                {'Goes to ' + DRIVER.first + ' for his time'}
              </T>
            </View>
            <T w="d8" s={18}>
              {fee}
            </T>
          </View>
        </SheetIn>
        )}

        <SheetLabel>Why are you cancelling?</SheetLabel>

        <SheetIn delay={180} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CANCEL_REASONS.map((l) => (
            <Chip key={l} label={l} on={reason === l} onPress={() => setReason(l)} height={40} />
          ))}
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Keep my ride" onPress={closeSheet} />
        <Press
          onPress={doCancel}
          scale={0.98}
          haptic="medium"
          accessibilityRole="button"
          accessibilityLabel="Cancel ride"
          style={{ height: 52, borderRadius: 16, backgroundColor: c.errSoft, alignItems: 'center', justifyContent: 'center' }}>
          <T w="b7" s={15.5} color={c.err}>
            Cancel ride
          </T>
        </Press>
      </SheetFooter>
    </>
  );
}
