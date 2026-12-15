import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { type IconName } from '@/components/ui/icon';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { UserAvatar } from '@/components/ui/misc';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { SignOutButton, TabScroll } from '@/features/account/ui';
import { money } from '@/lib/format';
import { LANGS, useT } from '@/lib/i18n';
import { fullName, useApp } from '@/store/app';
import { useEats } from '@/store/eats';
import { useOwner } from '@/store/owner';
import { useTheme } from '@/theme/ThemeProvider';

type Item = { icon: IconName; l: string; s: string; go: Href };

/** The owner's account, laid out like the driver's profile: the profile card with his numbers, the lists, sign out. */
export default function AccountScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const user = useApp((s) => s.user);
  const lang = useApp((s) => s.lang);
  const biz = useApp((s) => s.biz);
  const me = useOwner((s) => s.me);
  const bookings = useOwner((s) => s.bookings);
  const name = me?.user.name || fullName(user) || '—';

  const rests = useEats((s) => s.rests);
  const eatsOrders = useEats((s) => s.orders);
  const stats =
    biz === 'restaurant'
      ? [
          { v: String(rests.length), l: t('tabRestaurant') },
          { v: String(eatsOrders.filter((o) => o.status === 'PLACED').length), l: t('oNew') },
          { v: String(eatsOrders.filter((o) => o.status === 'DELIVERED').length), l: t('oDelivered') },
        ]
      : [
          {
            v: String(me?.halls.filter((h) => (h.section ?? 'hall') === (biz ?? 'hall')).length ?? 0),
            l: biz === 'studio' ? t('tabStudios') : t('tabHalls'),
          },
          { v: String(bookings.filter((b) => b.status === 'pending').length), l: t('newOnes') },
          {
            v: String(
              me?.halls.filter((h) => (h.section ?? 'hall') === (biz ?? 'hall') && h.status === 'active')
                .length ?? 0,
            ),
            l: t('tabSub'),
          },
        ];
  const items: Item[] = [
    { icon: 'person', l: t('editProfile'), s: t('editProfileSub'), go: '/profile-edit' },
    {
      icon: biz === 'studio' ? 'photo_camera' : biz === 'restaurant' ? 'restaurant' : 'groups',
      l: t('bizRow'),
      s: biz === 'studio' ? t('bizStudio') : biz === 'restaurant' ? t('bizRest') : t('bizHall'),
      go: { pathname: '/business', params: { change: '1' } } as unknown as Href,
    },
    {
      icon: 'language',
      l: t('language'),
      s: LANGS.find((x) => x.code === lang)?.name ?? '',
      go: '/settings',
    },
    { icon: 'settings', l: t('settings'), s: t('appearance'), go: '/settings' },
    { icon: 'chat', l: t('supTitle'), s: t('supSub'), go: '/assistant' as Href },
  ];

  return (
    <TabScroll top={60} bottom={120} gap={0}>
      <FadeUp dy={18} delay={60} style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T w="d8" s={34} lh={1} ls={-0.03}>
            {t('tabAccount')}
          </T>
          <IconButton
            icon="settings"
            label={t('settings')}
            iconSize={22}
            onPress={() => router.push('/settings')}
          />
        </View>

        <Press
          onPress={() => router.push('/profile-edit')}
          scale={0.98}
          accessibilityRole="button"
          accessibilityLabel={`${name}. ${t('editProfile')}`}
          style={{ gap: 16, padding: 18, borderRadius: 26, backgroundColor: c.inv, overflow: 'hidden' }}
        >
          <View
            style={{
              position: 'absolute',
              right: -56,
              top: -64,
              width: 120,
              height: 120,
              borderRadius: 60,
              backgroundColor: c.accent,
            }}
          />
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
              <View
                key={s.l}
                style={{ flex: 1, paddingVertical: 11, paddingHorizontal: 8, alignItems: 'center', gap: 2 }}
              >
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

        <SectionLabel>{t('tabAccount')}</SectionLabel>
        <ListGroup>
          {items.map((p) => (
            <ListRow key={p.l} icon={p.icon} title={p.l} sub={p.s} onPress={() => router.push(p.go)} />
          ))}
        </ListGroup>

        <View style={{ height: 14 }} />
        <SignOutButton />
        <View style={{ height: 14 }} />
        <T w="b5" s={12} center className="text-text-3">
          Milliy Biznes 1.0
        </T>
      </FadeUp>
    </TabScroll>
  );
}
