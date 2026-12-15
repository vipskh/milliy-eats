import { useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { ProgressBar, UserAvatar } from '@/components/ui/misc';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { FadeUp } from '@/components/motion';
import { SignOutButton, TabScroll } from '@/features/account/ui';
import { VEH } from '@/data/vehicles';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { fullName, useApp } from '@/store/app';
import { useDrive } from '@/store/drive';
import { useLeftText, useSubLeft } from '@/lib/sub';
import { useServerClasses } from '@/lib/classes';
import { useTheme } from '@/theme/ThemeProvider';

type Item = { icon: IconName; l: string; s: string; go: Href };

const since = (s?: number) => (s ? new Date(s * 1000).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '—');

/** The driver's account, laid out like the rider's Account tab: profile card, quick tiles, documents progress, lists, sign out. */
export default function ProfileScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const user = useApp((s) => s.user);
  const me = useDrive((s) => s.me);
  const d = me?.driver;
  const docs = d?.documents ?? [];
  const done = docs.filter((x) => x.ok).length;
  const pct = docs.length ? Math.round((done / docs.length) * 100) : 0;
  const name = me?.user.name || fullName(user) || '—';

  useEffect(() => {
    void useDrive.getState().init();
  }, []);

  const stats = [
    { v: d?.rating ? d.rating.toFixed(2) + '★' : '—', l: t('rating') },
    { v: String(d?.trips_total ?? 0), l: t('trips') },
    { v: since(d?.since), l: t('memberSince') },
  ];
  const quick: { l: string; icon: IconName; go: () => void }[] = [
    { l: t('earnings'), icon: 'account_balance_wallet', go: () => router.push('/earnings') },
    { l: t('trips'), icon: 'receipt_long', go: () => router.push('/trips') },
    { l: t('sos'), icon: 'shield', go: () => router.push('/safety') },
  ];
  const balance = useDrive((s) => s.balance);
  const sub = useDrive((s) => s.sub);
  const classes = useServerClasses();
  const subLeft = useSubLeft();
  const leftText = useLeftText();
  const profile: Item[] = [
    { icon: 'workspace_premium', l: t('subscription'), s: !sub ? '—' : subLeft ? leftText(subLeft) : t('subEnded'), go: '/subscription' as Href },
    { icon: 'person', l: t('editProfile'), s: t('editProfileSub'), go: '/profile-edit' },
    { icon: 'account_balance_wallet', l: t('balance'), s: balance ? money(balance.balance) : t('balanceSub'), go: '/balance' as Href },
    { icon: 'directions_car', l: t('kindsTitle'), s: (classes?.find((v) => v.id === d?.car_model_id)?.name ?? VEH.find((v) => v.id === d?.car_model_id)?.name ?? d?.car_model_id ?? '—') + (d?.plate ? ' · ' + d.plate : ''), go: '/apply' as Href },
    { icon: 'verified_user', l: t('documents'), s: docs.length ? t('docsDone', { done, total: docs.length }) : '—', go: '/apply/docs' as Href },
  ];
  const more: Item[] = [
    { icon: 'settings', l: t('settings'), s: t('settingsSub'), go: '/settings' },
    { icon: 'language', l: t('language'), s: t('languageSub'), go: '/settings' },
    { icon: 'chat', l: t('supTitle'), s: t('supSub'), go: '/assistant' as Href },
    { icon: 'support_agent', l: t('menuHelp'), s: t('sos'), go: '/safety' },
  ];

  return (
    <TabScroll top={60} bottom={60} gap={0}>
      <FadeUp dy={18} delay={60} style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <IconButton icon="arrow_back" label={t('back')} iconSize={22} onPress={() => router.back()} />
            <T w="d8" s={32} lh={1} ls={-0.035}>
              {t('profile')}
            </T>
          </View>
          <IconButton icon="settings" label={t('settings')} iconSize={22} onPress={() => router.push('/settings')} />
        </View>

        <Press
          onPress={() => router.push('/profile-edit')}
          scale={0.98}
          accessibilityRole="button"
          accessibilityLabel={`${name}. ${t('editProfile')}`}
          style={{ gap: 16, padding: 18, borderRadius: 26, backgroundColor: c.inv, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -56, top: -64, width: 120, height: 120, borderRadius: 60, backgroundColor: c.accent }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <UserAvatar size={68} ring="accent" />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <T w="d8" s={24} lh={1.05} ls={-0.02} color={c.invInk} numberOfLines={1}>
                {name}
              </T>
              <T w="b5" s={13} color={c.invInk} style={{ opacity: 0.7 }} numberOfLines={1}>
                {me ? '+' + me.user.phone : user.phone}
              </T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', borderRadius: 16, backgroundColor: 'rgba(127,127,127,0.22)' }}>
            {stats.map((s) => (
              <View key={s.l} style={{ flex: 1, paddingVertical: 11, paddingHorizontal: 8, alignItems: 'center', gap: 2 }}>
                <T w="d8" s={17} color={c.invInk} numberOfLines={1} adjustsFontSizeToFit>
                  {s.v}
                </T>
                <T w="b5" s={11} color={c.invInk} style={{ opacity: 0.7 }}>
                  {s.l}
                </T>
              </View>
            ))}
          </View>
        </Press>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {quick.map((q) => (
            <View key={q.l} style={{ flex: 1 }}>
              <Press
                onPress={q.go}
                scale={0.95}
                accessibilityRole="button"
                accessibilityLabel={q.l}
                style={{ height: 92, borderRadius: 20, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={q.icon} size={23} />
                </View>
                <T w="b6" s={13} numberOfLines={1}>
                  {q.l}
                </T>
              </Press>
            </View>
          ))}
        </View>

        {docs.length ? (
          <Press onPress={() => router.push('/apply/docs' as Href)} scale={0.98} accessibilityRole="button" accessibilityLabel={t('documents')} style={{ gap: 12, padding: 16, borderRadius: 22, backgroundColor: c.surface2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="shield" size={21} fill color={c.accentText} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T w="b6" s={15}>
                  {t('documents')}
                </T>
                <T w="b5" s={12.5} lh={1.35} className="text-text-3">
                  {t('docsDone', { done, total: docs.length })}
                </T>
              </View>
              <T w="d8" s={15}>
                {pct + '%'}
              </T>
            </View>
            <ProgressBar pct={pct} height={6} color={c.text1} />
          </Press>
        ) : null}

        <SectionLabel>{t('profile')}</SectionLabel>
        <ListGroup>
          {profile.map((p) => (
            <ListRow key={p.l} icon={p.icon} title={p.l} sub={p.s} onPress={() => router.push(p.go)} />
          ))}
        </ListGroup>

        <SectionLabel>{t('more')}</SectionLabel>
        <ListGroup>
          {more.map((p) => (
            <ListRow key={p.l} icon={p.icon} title={p.l} sub={p.s} onPress={() => router.push(p.go)} />
          ))}
        </ListGroup>

        <View style={{ height: 14 }} />
        <SignOutButton />
        <View style={{ height: 14 }} />
        <T w="b5" s={12} center className="text-text-3">
          Milliy Driver 1.0
        </T>
      </FadeUp>
    </TabScroll>
  );
}
