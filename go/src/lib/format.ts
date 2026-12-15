import { config } from '@/services/config';
import { PHONE } from './phone';

const TAXI = !!config.taxiUrl;

/** Formatting helpers ported from the design prototype. */

/** Kilometres → "3.6 mi" (US build). */
export const mi = (km: number) => (TAXI ? km.toFixed(1) + ' km' : (Math.round(km * 0.621371 * 10) / 10).toFixed(1) + ' mi');

/** 12.5 → "$12.50" */
export const money = (n: number) =>
  // no price yet (the taxi server's quote has not come): a placeholder, never a guessed sum
  !Number.isFinite(n) ? '…' : TAXI ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so‘m' : '$' + (Math.round(n * 100) / 100).toFixed(2);

/** 20000000 -> "20 000 000" (spaces between the thousands). */
export const grouped = (n: number | string) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Initials from a full name: "Daniel Okafor" → "DO". */
export const ini = (n: string) =>
  n
    .split(' ')
    .filter(Boolean)
    .map((x) => x[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Minutes-since-midnight → "13:09" (the taxi, Uzbekistan's 24-hour clock) or "7:42 PM" (Milliy's offline demo). Wraps around midnight. */
export const fmtT = (m: number) => {
  m = ((Math.round(m) % 1440) + 1440) % 1440;
  let h = Math.floor(m / 60);
  const mm = m % 60;
  if (TAXI) return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return h + ':' + String(mm).padStart(2, '0') + ' ' + ap;
};

/** "7:42 PM" or "19:42" → minutes since midnight. */
export const parseT = (s: string) => {
  const [hm, ap] = s.split(' ');
  let [h, m] = hm.split(':').map(Number);
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return h * 60 + m;
};

/** Current local time in minutes since midnight. */
export const nowMinutes = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/** "Good morning / afternoon / evening". */
export const greeting = (first: string) => {
  const h = new Date().getHours();
  const part = h < 5 ? 'evening' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  return `Good ${part}, ${first}`;
};

/** mm:ss for call timers. */
export const mmss = (n: number) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');

/** "(415) 555-0132" from raw digits. */
export const phoneFmt = (d: string) => PHONE.fmt(d);

/** Title-case each word: "500 folsom st" → "500 Folsom St". */
export const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Compact counts: 2140 → "2.1k". */
export const compact = (n: number) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));
