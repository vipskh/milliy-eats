import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useT } from '@/lib/i18n';
import { ALL_DAYS, DAY_NAMES } from '@/lib/workdays';
import { taxi, TaxiError } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useEats } from '@/store/eats';
import { toast } from '@/store/ui';

const hhmm = (m: number) => String(Math.floor((m % 1440) / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

/**
 * The restaurant's working days (Manage → Working days), as Milliy Go's Settings rows (Milliy's ListGroup of ListRows with a switch): a
 * day a row, its hours under it (the same every day, set in the restaurant's details) or "Day off". All seven may be on.
 */
export default function RestDaysScreen() {
  const router = useRouter();
  const t = useT();
  const lang = useApp((s) => s.lang);
  const { rid } = useLocalSearchParams<{ rid: string }>();
  const rest = useEats((s) => s.rests.find((r) => r.id === Number(rid)));
  const [bits, setBits] = useState(rest?.work_days ?? ALL_DAYS);
  const [busy, setBusy] = useState(false);
  if (!rest) return null;

  const hours = rest.opens_min === 0 && rest.closes_min === 1440 ? '24/7' : hhmm(rest.opens_min) + ' – ' + hhmm(rest.closes_min);
  // at least one day: a restaurant that never works is paused instead
  const flip = (i: number) => (bits ^ (1 << i) ? setBits(bits ^ (1 << i)) : toast(t('wdOneDay'), undefined, 'info'));

  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await taxi.eatsSaveRest(rest.id, { work_days: bits });
      await useEats.getState().load();
      toast(t('saved'), undefined, 'check_circle');
      router.back();
    } catch (e) {
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      header={<ScreenHeader title={t('wdTitle')} />}
      footer={
        <BottomBar>
          <Button title={t('save')} variant="accent" disabled={busy || bits === (rest.work_days ?? ALL_DAYS)} onPress={() => void save()} />
        </BottomBar>
      }>
      <SectionLabel>{rest.name}</SectionLabel>
      <ListGroup>
        {DAY_NAMES[lang].map((d, i) => {
          const on = ((bits >> i) & 1) === 1;
          return <ListRow key={d} icon={on ? 'event_available' : 'event_busy'} title={d} sub={on ? hours : t('wdOff')} trailing={{ toggle: on }} onPress={() => flip(i)} />;
        })}
      </ListGroup>
      <T w="b5" s={13} lh={1.45} className="text-text-3" style={{ marginTop: 12 }}>
        {t('wdNote')}
      </T>
    </Screen>
  );
}
