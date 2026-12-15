import * as WebBrowser from 'expo-web-browser';

import { money } from '@/lib/format';
import { taxi, TaxiError } from '@/services/taxi';
import { toast } from '@/store/ui';
import { useWallet } from '@/store/wallet';

/**
 * Pays a finished trip by card on Click's page (the wallet holds laym only, no so'm). True once Click has the money: the server hears
 * of it from Click a moment after the page is closed, so the status is asked a few times.
 */
export async function payTrip(bookingId: number): Promise<boolean> {
  try {
    const p = await taxi.payTrip(bookingId);
    await WebBrowser.openBrowserAsync(p.url);
    for (let i = 0; i < 6; i++) {
      const st = (await taxi.payment(p.id)).status;
      if (st === 'paid') {
        useWallet.setState({ unpaid: null });
        toast('Paid', money(p.amount) + ' · Click', 'check_circle');
        return true;
      }
      if (st === 'cancelled') break;
      await new Promise((r) => setTimeout(r, 1500));
    }
    toast('Not paid yet', 'Pay for the trip to order again', 'error');
  } catch (e) {
    if (e instanceof TaxiError && e.code === 'paid') {
      useWallet.setState({ unpaid: null });
      return true;
    }
    toast('Payment failed', e instanceof Error ? e.message : '', 'error');
  }
  return false;
}
