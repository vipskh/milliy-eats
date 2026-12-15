import type { IconName } from '@/components/ui/icon-glyphs';

/** Outcome a (Stripe test) card produces at checkout. */
export type PayTest = 'ok' | 'decline' | '3ds';

export type PayMethod = {
  id: string;
  /** Its own tile (else the brand's by id). */
  brand?: PayMark;
  t: string;
  s: string;
  icon: IconName;
  test?: PayTest;
};

export const PAYS: PayMethod[] = [
  { id: 'apple', t: 'Apple Pay', s: 'Confirm with Face ID', icon: 'phone_iphone', test: 'ok' },
  { id: 'visa', t: 'Visa •••• 4242', s: 'Personal · Expires 08/28', icon: 'credit_card', test: 'ok' },
  { id: 'mc', t: 'Mastercard •••• 8810', s: 'Business · Expires 02/27', icon: 'credit_card', test: 'ok' },
  { id: 'kcash', t: 'Milliy Cash', s: '$24.50 available', icon: 'account_balance_wallet', test: 'ok' },
  { id: 'cash', t: 'Cash', s: 'Pay your driver directly', icon: 'payments', test: 'ok' },
];

export const MILLIY_CASH = 24.5;

export type Promo = {
  code: string;
  t: string;
  s: string;
  pct?: number;
  cap?: number;
  off?: number;
};

export const PROMOS: Promo[] = [
  { code: 'FALL20', t: '20% off your next 3 rides', s: 'Up to $8 off each · Ends Oct 31', pct: 0.2, cap: 8 },
  { code: 'AIRPORT5', t: '$5 off airport rides', s: 'SFO and OAK trips · Ends Nov 15', off: 5 },
];

/** The code that `Apply` accepts in the prototype. */
export const BONUS_PROMO: Promo = {
  code: 'MILLIY10',
  t: '10% off your next ride',
  s: 'Up to $10 off · Ends Dec 31',
  pct: 0.1,
  cap: 10,
};

/** Brand tile for a payment method: [mark, background, foreground]. `accent`/`ok` resolve to theme colours. */
export type PayMark = { mark: string; bg: string; fg: string };

const MARKS: Record<string, PayMark> = {
  visa: { mark: 'VISA', bg: '#1A1F71', fg: '#FFFFFF' },
  mc: { mark: 'MC', bg: '#1C1C1C', fg: '#FFB000' },
  apple: { mark: 'PAY', bg: '#000000', fg: '#FFFFFF' },
  gpay: { mark: 'GPAY', bg: '#1F1F1F', fg: '#FFFFFF' },
  kcash: { mark: 'MILLIY', bg: 'accent', fg: 'accentInk' },
  cash: { mark: 'CASH', bg: 'ok', fg: '#FFFFFF' },
  later: { mark: 'PAY 4', bg: 'accent', fg: 'accentInk' },
};

export const payMark = (p: PayMethod): PayMark =>
  p.brand ?? MARKS[p.id] ?? {
    mark: p.t.split(' ')[0].slice(0, 4).toUpperCase(),
    bg: p.t.startsWith('Visa') ? '#1A1F71' : '#333333',
    fg: '#FFFFFF',
  };

/** Stripe test cards offered in the "Add payment method" sheet. */
export const TEST_CARDS = [
  { n: '4242', l: 'succeeds', tone: 'ok' as const, full: '4242 4242 4242 4242' },
  { n: '0002', l: 'declines', tone: 'err' as const, full: '4000 0000 0000 0002' },
  { n: '3155', l: '3D Secure', tone: 'warn' as const, full: '4000 0025 0000 3155' },
];

export type CardBrand = 'VISA' | 'MC' | 'AMEX' | 'DISC' | 'CARD';

export const cardBrand = (digits: string): CardBrand =>
  /^4/.test(digits) ? 'VISA' : /^5[1-5]|^2[2-7]/.test(digits) ? 'MC' : /^3[47]/.test(digits) ? 'AMEX' : /^6/.test(digits) ? 'DISC' : 'CARD';

export const BRAND_COLORS: Record<CardBrand, [string, string]> = {
  VISA: ['#1A1F71', '#FFFFFF'],
  MC: ['#1C1C1C', '#FFB000'],
  AMEX: ['#2E77BC', '#FFFFFF'],
  DISC: ['#F76F20', '#FFFFFF'],
  CARD: ['surface3', 'text3'],
};

export const BRAND_NAMES: Record<CardBrand, string> = { VISA: 'Visa', MC: 'Mastercard', AMEX: 'Amex', DISC: 'Discover', CARD: 'Card' };

export const luhn = (n: string) => {
  let s = 0,
    alt = false;
  for (let i = n.length - 1; i >= 0; i--) {
    let d = +n[i];
    if (alt) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    s += d;
    alt = !alt;
  }
  return s % 10 === 0;
};

/** "4242424242424242" → "4242 4242 4242 4242" (max 16 digits). */
export const fmtCardNumber = (raw: string) =>
  raw
    .replace(/\D/g, '')
    .slice(0, 16)
    .replace(/(.{4})(?=.)/g, '$1 ');

/** "1229" → "12/29" */
export const fmtExpiry = (raw: string) => {
  let v = raw.replace(/\D/g, '').slice(0, 4);
  if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2);
  return v;
};
