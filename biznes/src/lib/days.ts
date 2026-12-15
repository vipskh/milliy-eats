/** Days as the server keeps them (yyyy-mm-dd, Tashkent time) and how they are shown. */
import type { Lang } from './i18n';

export const ymd = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

const LOCALE: Record<Lang, string> = { uz: 'uz-UZ', ru: 'ru-RU', en: 'en-GB' };
const MONTHS_UZ = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

/** "14 iyun" for a yyyy-mm-dd day. */
export function fmtDay(key: string, lang: Lang) {
  const [y, m, d] = key.split('-').map(Number);
  if (lang === 'uz') return d + ' ' + MONTHS_UZ[m - 1];
  return new Date(y, m - 1, d).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'long' });
}

/** "14 iyun" for one day, "14 – 16 iyun" for several. */
export const fmtRange = (from: string, to: string, lang: Lang) => (from === to ? fmtDay(from, lang) : fmtDay(from, lang) + ' – ' + fmtDay(to, lang));

/** A moment (unix seconds) as a day: "14 iyun". */
export const fmtUnix = (t: number, lang: Lang) => fmtDay(ymd(new Date(t * 1000)), lang);

/** "Iyun 2027" for the calendar header. */
export function fmtMonth(y: number, mo: number, lang: Lang) {
  if (lang === 'uz') return MONTHS_UZ[mo][0].toUpperCase() + MONTHS_UZ[mo].slice(1) + ' ' + y;
  const s = new Date(y, mo, 1).toLocaleDateString(LOCALE[lang], { month: 'long', year: 'numeric' });
  return s[0].toUpperCase() + s.slice(1);
}

export const WEEKDAYS: Record<Lang, string[]> = {
  uz: ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'],
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
};
