import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { CAR_COLORS, CAR_MAKES, carYears, plateOk, plateText } from '@/data/cars';
import { Field } from '@/features/account/ui';
import { nextStep } from '@/features/apply/flow';
import { useT } from '@/lib/i18n';
import { useApply } from '@/store/apply';
import { useTheme } from '@/theme/ThemeProvider';

const OTHER = '__other';

/**
 * Step 2: the car. Make, model, year and colour are picked from Milliy's sheet (a make or model not in the list is typed in after
 * "Boshqa"), the plate is typed and checked against the Uzbek formats.
 */
export default function ApplyCarScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const v = useApply((s) => s.view);
  const car0 = v?.car;
  const [make, setMake] = useState(car0?.make ?? '');
  const [model, setModel] = useState(car0?.model ?? '');
  const [year, setYear] = useState<number | null>(car0?.year ?? null);
  const [color, setColor] = useState(car0?.color ?? '');
  const [plate, setPlate] = useState(plateText(car0?.plate ?? ''));
  // typed in by hand (not in the list)
  const known = CAR_MAKES.find((m) => m.make === make);
  const [makeOwn, setMakeOwn] = useState(!!make && !known);
  const [modelOwn, setModelOwn] = useState(!!model && !!known && !known.models.includes(model));
  const [saving, setSaving] = useState(false);

  const pOk = plateOk(plate);
  const ok = make.trim().length > 1 && model.trim().length > 0 && !!year && !!color && pOk;
  const pick = useApply.getState().openPick;

  const pickMake = () =>
    pick({
      icon: 'directions_car',
      title: t('apMake'),
      sub: t('apPickSub'),
      value: makeOwn ? OTHER : make || null,
      options: [...CAR_MAKES.map((m) => ({ id: m.make, label: m.make })), { id: OTHER, label: t('apOther'), sub: t('apOtherSub') }],
      onPick: (id) => {
        if (id === OTHER) {
          setMakeOwn(true);
          setMake('');
        } else {
          setMakeOwn(false);
          if (id !== make) setModel('');
          setModelOwn(false);
          setMake(id);
        }
      },
    });
  const pickModel = () => {
    if (!known) return;
    pick({
      icon: 'directions_car',
      title: known.make,
      sub: t('apPickSub'),
      value: modelOwn ? OTHER : model || null,
      options: [...known.models.map((m) => ({ id: m, label: m })), { id: OTHER, label: t('apOther'), sub: t('apOtherSub') }],
      onPick: (id) => {
        setModelOwn(id === OTHER);
        setModel(id === OTHER ? '' : id);
      },
    });
  };
  const pickYear = () =>
    pick({
      icon: 'calendar_month',
      title: t('apYear'),
      sub: t('apPickSub'),
      value: year ? String(year) : null,
      options: carYears().map((y) => ({ id: String(y), label: String(y) })),
      onPick: (id) => setYear(Number(id)),
    });
  const pickColor = () =>
    pick({
      icon: 'palette',
      title: t('apColor'),
      sub: t('apPickSub'),
      value: color || null,
      options: CAR_COLORS.map((x) => ({ id: x.name, label: x.name, dot: x.hex })),
      onPick: setColor,
    });

  const save = async () => {
    if (!ok || saving) return;
    setSaving(true);
    const done = await useApply.getState().save({ car: { make: make.trim(), model: model.trim(), year, color, plate: plate.replace(/\s/g, '') } });
    setSaving(false);
    if (done) nextStep(router, useApply.getState().view, 'car');
  };

  const dot = CAR_COLORS.find((x) => x.name === color)?.hex;

  return (
    <Screen
      keyboard
      header={<ScreenHeader title={t('apStepCar')} />}
      footer={
        <BottomBar>
          <Button title={t('continue')} onPress={save} radius={16} fontSize={16.5} disabled={saving} dim={!ok} />
        </BottomBar>
      }>
      <T w="b5" s={14} lh={1.45} className="text-text-3" style={{ paddingHorizontal: 4 }}>
        {t('apCarLede')}
      </T>

      <SectionLabel>{t('apStepCar')}</SectionLabel>
      <ListGroup>
        <ListRow icon="directions_car" title={t('apMake')} sub={makeOwn ? t('apOther') : make || t('apChoose')} onPress={pickMake} />
        {makeOwn ? <Field label={t('apMake')} value={make} onChangeText={setMake} placeholder={t('apMakeType')} autoCapitalize="words" maxLength={30} /> : null}
        {makeOwn ? (
          <Field label={t('apModel')} value={model} onChangeText={setModel} placeholder={t('apModelType')} autoCapitalize="words" maxLength={30} />
        ) : (
          <ListRow icon="directions_car" title={t('apModel')} sub={modelOwn ? t('apOther') : model || (known ? t('apChoose') : t('apMakeFirst'))} onPress={known ? pickModel : pickMake} />
        )}
        {modelOwn && !makeOwn ? <Field label={t('apModel')} value={model} onChangeText={setModel} placeholder={t('apModelType')} autoCapitalize="words" maxLength={30} /> : null}
        <ListRow icon="calendar_month" title={t('apYear')} sub={year ? String(year) : t('apChoose')} onPress={pickYear} />
        <ListRow
          icon="palette"
          title={t('apColor')}
          sub={color || t('apChoose')}
          onPress={pickColor}
          trailing={dot ? <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: dot, borderWidth: 1, borderColor: c.lineStrong }} /> : 'chevron'}
        />
      </ListGroup>

      <SectionLabel>{t('xPlate')}</SectionLabel>
      <ListGroup>
        <Field label={t('xPlate')} value={plate} onChangeText={(x) => setPlate(plateText(x))} placeholder="01 A 123 AA" autoCapitalize="characters" autoCorrect={false} maxLength={12} size={20} />
      </ListGroup>
      <T w="b6" s={13} color={plate.replace(/\s/g, '').length >= 8 && !pOk ? c.err : c.text3} style={{ paddingHorizontal: 4 }}>
        {t('apPlateHint')}
      </T>
    </Screen>
  );
}
