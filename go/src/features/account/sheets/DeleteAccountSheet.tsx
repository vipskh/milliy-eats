import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { PulseRing } from '@/components/motion';
import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { signOutAndExit } from '@/features/account/ui';
import { RideSheetHandle, SheetCTA } from '@/features/ride/sheets/SheetParts';
import { setToken, TaxiError, taxiCall } from '@/services/taxi';
import { closeSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Delete account (taxi server): built like "Cancel ride" (the same handle, pulse ring, title, text and two buttons). The server removes the
 * name, phone, addresses and favourites and keeps the orders; an open order or trip has to be finished or cancelled first (it says so).
 */
export default function DeleteAccountSheet() {
  const { c } = useTheme();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const doDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await taxiCall('DELETE', '/v1/me');
      await setToken(null);
      closeSheet();
      signOutAndExit(router);
    } catch (e) {
      setBusy(false);
      toast('Could not delete the account', e instanceof TaxiError ? e.message : 'Check the connection', 'error');
    }
  };

  return (
    <>
      <RideSheetHandle />
      <SheetBody>
        <SheetIn delay={60} style={{ alignItems: 'center', gap: 12, paddingTop: 14 }}>
          <View style={{ width: 76, height: 76 }}>
            <PulseRing duration={2400} style={{ left: 0, top: 0, width: 76, height: 76, borderRadius: 38, backgroundColor: c.errSoft }} />
            <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: c.errSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="delete" size={36} fill color={c.err} />
            </View>
          </View>
          <T w="d8" s={26} lh={1.08} ls={-0.025} center>
            Delete your account?
          </T>
          <T w="b5" s={14.5} lh={1.5} className="text-text-2" center style={{ maxWidth: 300 }}>
            Your name, phone number, addresses and favourites are deleted. Your past orders stay in the records without your name. This cannot be undone.
          </T>
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Keep my account" onPress={closeSheet} />
        <Press
          onPress={() => void doDelete()}
          scale={0.98}
          haptic="medium"
          accessibilityRole="button"
          accessibilityLabel="Delete account"
          style={{ height: 52, borderRadius: 16, backgroundColor: c.errSoft, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
          <T w="b7" s={15.5} color={c.err}>
            Delete account
          </T>
        </Press>
      </SheetFooter>
    </>
  );
}
