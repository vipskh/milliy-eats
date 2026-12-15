import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';

import { Tag } from '@/components/ui/controls';
import { Icon, type IconName } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { HeroCard } from '@/components/ui/misc';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { openStep, STEPS, stepDone, type Step } from '@/features/apply/flow';
import { useT } from '@/lib/i18n';
import { useApply } from '@/store/apply';
import { useDrive } from '@/store/drive';
import { useTheme } from '@/theme/ThemeProvider';

const STEP_ICON: Record<Step, IconName> = { person: 'person', car: 'directions_car', kinds: 'badge', docs: 'verified_user' };
const KIND_ICON = { taxi: 'local_taxi', delivery: 'package_2', cargo: 'local_shipping' } as const;

/**
 * The driver's application: where it stands (a draft, with the admin, approved, sent back with the reason), its four steps (each opens
 * its screen), the admin's answer for each kind (the class he set), and the button that sends it.
 */
export default function ApplyScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const v = useApply((s) => s.view);
  const loading = useApply((s) => s.loading);

  // fresh each time the screen comes back (after a step, or after the admin answered)
  useFocusEffect(
    useCallback(() => {
      void useApply.getState().load();
    }, []),
  );

  const open = v?.status === 'draft' || v?.status === 'rejected';
  const kindName = (k: 'taxi' | 'delivery' | 'cargo') => (k === 'taxi' ? t('kindTaxi') : k === 'delivery' ? t('kindDelivery') : t('kindCargo'));
  const docsLeft = v ? v.docs.filter((d) => !d.optional && (!d.sent || d.status === 'rejected')).length : 0;
  const docsRejected = v ? v.docs.filter((d) => d.status === 'rejected').length : 0;
  const needed = v ? v.docs.filter((d) => !d.optional).length : 0;

  const subOf = (s: Step): string => {
    if (!v) return '—';
    if (s === 'person') return v.full_name ? v.full_name + (v.experience_years != null ? ' · ' + t('apYears', { n: v.experience_years }) : '') : t('apNotFilled');
    if (s === 'car') {
      const car = [v.car.make, v.car.model, v.car.year].filter(Boolean).join(' ');
      return car ? [car, v.car.plate, v.car.color].filter(Boolean).join(' · ') : t('apNotFilled');
    }
    if (s === 'kinds') return v.want_kinds.length ? v.want_kinds.map(kindName).join(', ') : t('apNotFilled');
    return docsRejected ? t('apDocsRejected', { n: docsRejected }) : t('apDocsCount', { done: needed - docsLeft, total: needed });
  };
  const titleOf: Record<Step, string> = { person: t('apStepPerson'), car: t('apStepCar'), kinds: t('apStepKinds'), docs: t('apStepDocs') };

  const head =
    v?.status === 'sent' ? [t('apSent'), t('apWaitSub')] : v?.status === 'approved' ? [t('apApproved'), t('apApprovedSub')] : v?.status === 'rejected' ? [t('apRejected'), v.note] : [t('apDraft'), t('apDraftSub')];
  const firstOpen = STEPS.find((s) => !stepDone(v, s));
  const tooYoung = v?.missing.includes('experience');

  const send = () => {
    if (!v) return;
    if (firstOpen) return openStep(router, firstOpen);
    void useApply.getState().submit().then((ok) => ok && void useDrive.getState().init());
  };

  return (
    <Screen
      header={<ScreenHeader title={t('apTitle')} />}
      footer={
        open ? (
          <BottomBar>
            <Button title={firstOpen ? t('continue') : t('apSubmit')} onPress={send} dim={!v || (!firstOpen && (v.missing.length > 0 || tooYoung))} />
          </BottomBar>
        ) : null
      }>
      <HeroCard>
        <View style={{ gap: 6, paddingRight: 60 }}>
          <T w="d8" s={22} lh={1.1} color={c.invInk}>
            {loading && !v ? '…' : head[0]}
          </T>
          {head[1] ? (
            <T w="b5" s={13.5} lh={1.45} color={c.invInk} style={{ opacity: 0.75 }}>
              {head[1]}
            </T>
          ) : null}
        </View>
      </HeroCard>

      {tooYoung ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: c.errSoft }}>
          <Icon name="warning" size={20} color={c.err} />
          <T w="b6" s={13.5} color={c.err} style={{ flex: 1 }}>
            {t('apLicenseHint', { n: v?.requirements.min_experience ?? 3 })}
          </T>
        </View>
      ) : null}

      <SectionLabel>{t('apSteps')}</SectionLabel>
      <ListGroup>
        {STEPS.map((s) => {
          const done = stepDone(v, s);
          const bad = (s === 'docs' && docsRejected > 0) || (s === 'person' && tooYoung);
          return (
            <ListRow
              key={s}
              icon={STEP_ICON[s]}
              title={titleOf[s]}
              sub={subOf(s)}
              trailing={open ? <Icon name={bad ? 'error' : done ? 'check_circle' : 'chevron_right'} size={22} fill={done || bad} color={bad ? c.err : done ? c.ok : c.text3} /> : 'none'}
              onPress={open ? () => openStep(router, s) : undefined}
            />
          );
        })}
      </ListGroup>

      {v?.kinds.length ? (
        <>
          <SectionLabel>{t('apResult')}</SectionLabel>
          <ListGroup>
            {v.kinds.map((k) => (
              <ListRow
                key={k.kind}
                icon={KIND_ICON[k.kind]}
                title={kindName(k.kind)}
                sub={k.status === 'approved' ? t('apClass', { name: k.car ?? '—' }) : k.status === 'rejected' ? k.note || t('kRejected') : t('apPendingKind')}
                trailing={<Tag label={k.status === 'approved' ? t('kApproved') : k.status === 'rejected' ? t('kRejected') : t('kPending')} tone={k.status === 'approved' ? 'solid' : 'soft'} />}
              />
            ))}
          </ListGroup>
        </>
      ) : null}

      <View style={{ gap: 6, padding: 16, borderRadius: 22, backgroundColor: c.surface2 }}>
        <T w="d8" s={16}>
          {t('reqTitle')}
        </T>
        <T w="b5" s={13} lh={1.45} className="text-text-3">
          {t('reqExp') + ': ' + (v?.requirements.min_experience ?? 3)}
        </T>
        <T w="b5" s={13} lh={1.45} className="text-text-3">
          {t('reqDocs')}
        </T>
      </View>
    </Screen>
  );
}
