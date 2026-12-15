import { useEffect, useState } from 'react';

import { useT } from '@/lib/i18n';
import { useDrive } from '@/store/drive';

/**
 * Seconds of the subscription left now: what the server said, less the time gone since on performance.now() (a clock that changing the
 * phone's date or time does not move). The server decides anyway: going online is refused without a running subscription.
 */
export function useSubLeft() {
  const sub = useDrive((s) => s.sub);
  const at = useDrive((s) => s.subAt);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);
  if (!sub) return null;
  return Math.max(0, Math.floor(sub.seconds_left - (performance.now() - at) / 1000));
}

/** "5 kun 3 soat", "3 soat 20 daq", "12 daq". */
export function useLeftText() {
  const t = useT();
  return (s: number) => {
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + ' ' + t('daysShort') + ' ' + h + ' ' + t('hoursShort');
    if (h > 0) return h + ' ' + t('hoursShort') + ' ' + m + ' ' + t('minsShort');
    return Math.max(1, m) + ' ' + t('minsShort');
  };
}
