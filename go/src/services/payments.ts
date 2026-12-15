import type { PayTest } from '@/data/payments';

/**
 * Payments seam for Eats checkout.
 *
 * - `mock`   — reproduces Stripe test-card behaviour offline (4242 ok · 0002 declines · 3155 3-D Secure).
 *              This is what `useEats.startPay` simulates today.
 * - `stripe` — production path: card details are collected on-device with the Stripe React Native SDK
 *              (`@stripe/stripe-react-native` PaymentSheet / CardField) so raw card numbers never reach Milliy.
 *              The Milliy API creates the PaymentIntent in `POST /v1/eats/orders` → 201 paid, 202
 *              `requires_action` (the SDK runs 3-D Secure with the returned `clientSecret`, then
 *              `POST /v1/eats/orders/:id/confirm-3ds`), 402 declined.
 */
export type OrderPayment =
  | { status: 'succeeded'; orderId: string; amount: number }
  | { status: 'requires_action'; orderId: string; clientSecret?: string; amount: number }
  | { status: 'failed'; code: string; message: string };

export type OrderRequest = {
  mode: 'delivery' | 'pickup';
  priority: boolean;
  tip: number;
  useMilliyCash: boolean;
  paymentMethodId: string;
  dropoff: 'door' | 'hand' | 'out';
  note?: string;
  utensils?: boolean;
};

export interface PaymentsProvider {
  placeOrder(req: OrderRequest, method: { test?: PayTest }, amount: number): Promise<OrderPayment>;
  confirm3ds(orderId: string, approved: boolean): Promise<OrderPayment>;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const mock: PaymentsProvider = {
  async placeOrder(_req, method, amount) {
    await wait(800);
    if (method.test === 'decline')
      return { status: 'failed', code: 'card_declined', message: 'Your card was declined (card_declined). No money was taken — choose another payment method.' };
    if (method.test === '3ds') return { status: 'requires_action', orderId: 'mock', amount };
    return { status: 'succeeded', orderId: 'mock', amount };
  },
  async confirm3ds(orderId, approved) {
    await wait(300);
    return approved
      ? { status: 'succeeded', orderId, amount: 0 }
      : { status: 'failed', code: 'authentication_required', message: 'Authentication failed (authentication_required). Your card was not charged.' };
  },
};

export const payments = (): PaymentsProvider => mock;
