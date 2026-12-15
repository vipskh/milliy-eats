import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/ui/controls';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, SectionLabel } from '@/components/ui/list';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { Field } from '@/features/account/ui';
import { grouped } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError, type EatsOffer } from '@/services/taxi';
import { useEats } from '@/store/eats';
import { toast } from '@/store/ui';

const digits = (s: string) => s.replace(/\D/g, '');
const DAYS = [7, 14, 30, 0] as const;

/**
 * A new deal of the restaurant (Eats' deals: a percent or a sum off, or free delivery), from what order sum, with a promo code or
 * without one (then it applies by itself and shows on the restaurant's card), and for how long.
 */
export default function OfferEditScreen() {
  const router = useRouter();
  const t = useT();
  const { rid } = useLocalSearchParams<{ rid: string }>();
  const restId = Number(rid);
  const [kind, setKind] = useState<EatsOffer['kind']>('percent');
  const [value, setValue] = useState('');
  const [min, setMin] = useState('');
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [days, setDays] = useState<(typeof DAYS)[number]>(14);
  const [busy, setBusy] = useState(false);

  const v = Number(digits(value) || '0');
  const ok = kind === 'free_delivery' || (kind === 'percent' ? v >= 1 && v <= 90 : v > 0);
  const codeOk = !code || /^[A-Za-z0-9_-]{3,30}$/.test(code);

  const save = async () => {
    if (!ok || !codeOk || busy) return;
    setBusy(true);
    try {
      await taxi.eatsAddOffer(restId, {
        kind,
        value: kind === 'free_delivery' ? 0 : v,
        min_order: Number(digits(min) || '0'),
        code: code.trim().toUpperCase() || undefined,
        title: title.trim() || undefined,
        ends_at: days ? Math.floor(Date.now() / 1000) + days * 86400 : null,
      });
      await useEats.getState().loadOffers(restId);
      toast(t('oAdded'), title.trim() || undefined, 'sell');
      router.back();
    } catch (e) {
      toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      keyboard
      header={<ScreenHeader title={t('oNewDeal')} />}
      footer={
        <BottomBar>
          <Button
            title={t('save')}
            onPress={save}
            radius={16}
            fontSize={16.5}
            disabled={busy}
            dim={!ok || !codeOk}
          />
        </BottomBar>
      }
    >
      <SectionLabel>{t('oKind')}</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Chip label={t('oPercent')} on={kind === 'percent'} onPress={() => setKind('percent')} />
        <Chip label={t('oAmount')} on={kind === 'amount'} onPress={() => setKind('amount')} />
        <Chip label={t('oFree')} on={kind === 'free_delivery'} onPress={() => setKind('free_delivery')} />
      </View>

      <ListGroup>
        {kind === 'free_delivery' ? null : (
          <Field
            label={kind === 'percent' ? t('oValuePct') : t('oValueSum')}
            value={kind === 'percent' ? value : grouped(value)}
            onChangeText={(x) => setValue(digits(x).slice(0, kind === 'percent' ? 2 : 8))}
            placeholder={kind === 'percent' ? '15' : '10 000'}
            keyboardType="number-pad"
          />
        )}
        <Field
          label={t('oMin')}
          value={grouped(min)}
          onChangeText={(x) => setMin(digits(x).slice(0, 8))}
          placeholder="0"
          keyboardType="number-pad"
        />
        <Field
          label={t('oTitle')}
          value={title}
          onChangeText={setTitle}
          placeholder={kind === 'free_delivery' ? t('oFree') : '15% chegirma'}
          maxLength={80}
        />
      </ListGroup>

      <SectionLabel>{t('oCode')}</SectionLabel>
      <ListGroup>
        <Field
          label={t('oCodeLbl')}
          value={code}
          onChangeText={(x) =>
            setCode(
              x
                .replace(/[^A-Za-z0-9_-]/g, '')
                .slice(0, 30)
                .toUpperCase(),
            )
          }
          placeholder="OSH15"
          autoCapitalize="characters"
        />
      </ListGroup>
      <T w="b5" s={12.5} lh={1.4} className="text-text-3" style={{ paddingHorizontal: 4 }}>
        {t('oCodeSub')}
      </T>

      <SectionLabel>{t('oEnds')}</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {DAYS.map((d) => (
          <Chip
            key={d}
            label={d ? t('oDays', { n: d }) : t('oNoEnd')}
            on={days === d}
            onPress={() => setDays(d)}
          />
        ))}
      </View>
    </Screen>
  );
}
