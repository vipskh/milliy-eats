/**
 * Yandex gives the time only as text in the phone's language: "24 мин", "1 ч 5 мин", "< 1 мин", "2 h 3 min", "1 soat 5 daqiqa".
 * (A letter after the unit is checked by hand: \b does not work with Cyrillic.) null when nothing can be read.
 */
export function seconds(text: string | undefined): number | null {
  if (!text) return null;
  const unit = (re: RegExp) => {
    const m = text.match(re);
    return m ? Number(m[1]) : 0;
  };
  const d = unit(/(\d+)\s*(?:дн|д|day|kun)(?![a-zа-яё])/i);
  const h = unit(/(\d+)\s*(?:час|ч|hr|h|soat)(?![a-zа-яё])/i);
  const m = unit(/(\d+)\s*(?:мин|м|min|daq(?:iqa)?)(?![a-zа-яё])/i);
  const s = d * 86400 + h * 3600 + m * 60;
  if (s > 0) return s;
  // "< 1 мин": under a minute
  return /<\s*1\s*(?:мин|м|min|daq)/i.test(text) ? 60 : null;
}
