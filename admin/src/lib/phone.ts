import { config } from '@/services/config';

/** Phone number conventions of the build: Uzbekistan (+998, 9 national digits) with the taxi server, the US demo otherwise. */
const taxi = !!config.taxiUrl;

/** "901234567" → "90 123 45 67" (as far as the digits go). */
function uz(d: string) {
  const parts: string[] = [];
  let i = 0;
  for (const n of [2, 3, 2, 2]) {
    if (i >= d.length) break;
    parts.push(d.slice(i, i + n));
    i += n;
  }
  return parts.join(' ');
}
const us = (d: string) =>
  d.length > 6 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d.length > 3 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : d;

export const PHONE = taxi
  ? { cc: '+998', region: 'UZ', len: 9, placeholder: '90 123 45 67', hint: 'Faqat O‘zbekiston raqamlari', good: 'Tayyor — kod olish uchun Davom etishni bosing', fmt: uz, countryName: 'Uzbekistan' }
  : { cc: '+1', region: 'US', len: 10, placeholder: '(415) 555-0132', hint: 'US numbers only in this prototype', good: 'Looks good — tap Continue for your code', fmt: us, countryName: 'United States' };

/** Raw input → the national digits (drops a country code that autofill may add). */
export function nationalDigits(text: string) {
  let d = text.replace(/\D/g, '');
  const cc = PHONE.cc.slice(1);
  if (d.length > PHONE.len && d.startsWith(cc)) d = d.slice(cc.length);
  return d.slice(0, PHONE.len);
}
