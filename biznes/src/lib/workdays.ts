/** A restaurant's working days as the server keeps them (taxi-server src/eats.js): a bit a day, Monday 1 ... Sunday 64; 127 every day. */
export const ALL_DAYS = 127;

/** "Du–Ju, Sh" from the bits and the short day names (lib/days.ts WEEKDAYS, Monday first): three days in a row or more as a range; null for every day. */
export function daysLine(bits: number, names: string[]) {
  if (bits === ALL_DAYS) return null;
  const on = names.map((_, i) => ((bits >> i) & 1) === 1);
  const parts: string[] = [];
  for (let i = 0; i < 7; i++) {
    if (!on[i]) continue;
    let j = i;
    while (j + 1 < 7 && on[j + 1]) j++;
    parts.push(j - i >= 2 ? names[i] + '–' + names[j] : j > i ? names[i] + ', ' + names[j] : names[i]);
    i = j;
  }
  return parts.join(', ');
}

/** The days' full names, Monday first (the short ones are lib/days.ts WEEKDAYS). */
export const DAY_NAMES: Record<'uz' | 'ru' | 'en', string[]> = {
  uz: ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'],
  ru: ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'],
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
};
