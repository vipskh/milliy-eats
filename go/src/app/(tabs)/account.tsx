import { LAYM_ON } from '@/lib/features';
import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { ProgressBar, UserAvatar } from '@/components/ui/misc';
import { IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { SEED_TRIPS } from '@/data/trips';
import { TabIn, useTabEntrance } from '@/features/account/entrance';
import { DeleteAccountButton, SignOutButton, TabScroll } from '@/features/account/ui';
import { unreadCount, useAccount } from '@/store/account';
import { fullName, useApp } from '@/store/app';
import { taxiOn } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';

type Item = { icon: IconName; l: string; s: string; go: Href };

export default function AccountScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const on = useTabEntrance('account');

  const user = useApp((s) => s.user);
  const tripCount = useRide((s) => s.trips.length);
  const trusted = useAccount((s) => s.trusted.length);
  const fam = useAccount((s) => s.fam.length);
  const biz = useAccount((s) => s.biz);
  const unread = useAccount(unreadCount);
  const promos = useWallet((s) => s.promos.length);
  const laymPct = useWallet((s) => s.laymPct);

  const me = useRide((s) => s.meStats);
  const saved = useAccount((s) => s.savedPlaces.length);
  // the taxi: the server's own numbers (GET /v1/me stats); Milliy's demo keeps its made-up ones
  const since = (at: number) => {
    const months = Math.floor((Date.now() / 1000 - at) / (30 * 86400));
    return months < 1 ? 'New' : months < 12 ? months + ' mo' : Math.floor(months / 12) + (months >= 24 ? ' yrs' : ' yr');
  };
  const stats = taxiOn
    ? [
        { v: me?.rating ? me.rating.toFixed(2) + '★' : 'New', l: 'Rating' },
        { v: String(me?.trips_total ?? 0), l: 'Trips' },
        { v: me?.since ? since(me.since) : '—', l: 'Member' },
      ]
    : [
        { v: '4.89★', l: 'Rating' },
        { v: String(214 + tripCount - SEED_TRIPS.length), l: 'Trips' },
        { v: '3 yrs', l: 'Member' },
      ];
  const quick: { l: string; icon: IconName; go: () => void }[] = [
    { l: 'Help', icon: 'support', go: () => router.push('/help') },
    { l: 'Wallet', icon: 'account_balance_wallet', go: () => router.push('/wallet') },
    { l: 'Activity', icon: 'receipt_long', go: () => router.navigate('/(tabs)/activity') },
  ];
  const profile: Item[] = ([
    { icon: 'person', l: 'Edit profile', s: 'Name, phone, email, photo', go: '/profile/edit' },
    { icon: 'group', l: 'Trusted contacts', s: taxiOn ? `${trusted} contacts · SMS with a live link` : `${trusted} contacts · share trips automatically`, go: '/profile/contacts' },
    { icon: 'tune', l: 'Ride preferences', s: 'Quiet ride, temperature, music', go: '/profile/preferences' },
    { icon: 'family_restroom', l: 'Family', s: taxiOn ? 'Coming soon' : `${fam} member · teen account`, go: '/profile/family' },
    { icon: 'work', l: 'Business profile', s: taxiOn ? 'Coming soon' : biz.on ? 'Active · ' + (biz.email || 'work email') : 'Expense work rides and meals', go: '/profile/business' },
  // the taxi has no family or business accounts, and ride preferences never reached the driver: hidden there (Milliy's demo keeps them)
  ] as Item[]).filter((x) => !(taxiOn && ['/profile/business', '/profile/family', '/profile/preferences'].includes(x.go as string)));
  const more: Item[] = ([
    { icon: 'mail', l: 'Messages', s: unread ? `${unread} unread` : 'All caught up', go: '/inbox' },
    { icon: 'star', l: 'Saved places', s: !taxiOn ? 'Home, Work + 3 more' : saved ? saved + (saved === 1 ? ' place' : ' places') : 'Add home, work and more', go: '/places' },
    { icon: 'sell', l: 'Promotions', s: `${promos} active`, go: '/promotions' },
    { icon: 'workspace_premium', l: taxiOn ? 'Milliy Pass' : 'Milliy Pass', s: taxiOn ? (LAYM_ON ? laymPct + '% Lime from every order' : 'Safety and free waiting') : 'Try free for 4 weeks', go: '/pass' },
    { icon: 'settings', l: 'Settings', s: 'Appearance, safety, privacy', go: '/settings' },
    { icon: 'place_item', l: 'Lost items', s: 'Contact a driver about something you left', go: '/lost-item' },
    { icon: 'support_agent', l: 'Milliy Assistant', s: 'Ask about trips, orders and payments', go: '/assistant' },
    { icon: 'help', l: 'Help', s: 'Trip issues, refunds, contact', go: '/help' },
  // promo codes gave way to Lime in the taxi: no Promotions there
  // the taxi hides Milliy's demo screens it has no service for (promotions, family, business profile)
  ] as Item[]).filter((x) => !(taxiOn && (x.go === '/promotions' || x.go === '/profile/family' || x.go === '/profile/business')));

  return (
    <TabScroll top={60} bottom={130} gap={0}>
      <TabIn on={on} delay={60} dy={18} scale={1} style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T w="d8" s={32} lh={1} ls={-0.035}>
            Account
          </T>
          <IconButton icon="settings" label="Settings" iconSize={22} onPress={() => router.push('/settings')} />
        </View>

        <Press
          onPress={() => router.push('/profile/edit')}
          scale={0.98}
          accessibilityRole="button"
          accessibilityLabel={`${fullName(user)}. Edit profile`}
          style={{ gap: 16, padding: 18, borderRadius: 26, backgroundColor: c.inv, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', right: -56, top: -64, width: 120, height: 120, borderRadius: 60, backgroundColor: c.accent }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <UserAvatar size={68} ring="accent" />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <T w="d8" s={24} lh={1.05} ls={-0.02} color={c.invInk} numberOfLines={1}>
                {fullName(user)}
              </T>
              <T w="b5" s={13} color={c.invInk} style={{ opacity: 0.7 }} numberOfLines={1}>
                {user.email}
              </T>
            </View>
          </View>
          <View style={{ flexDirection: 'row', borderRadius: 16, backgroundColor: 'rgba(127,127,127,0.22)' }}>
            {stats.map((s) => (
              <View key={s.l} style={{ flex: 1, paddingVertical: 11, paddingHorizontal: 8, alignItems: 'center', gap: 2 }}>
                <T w="d8" s={17} color={c.invInk}>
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
                <T w="b6" s={13}>
                  {q.l}
                </T>
              </Press>
            </View>
          ))}
        </View>

        {taxiOn ? null : (
          <>
        <Press
          onPress={() => router.push('/pass')}
          scale={0.98}
          accessibilityRole="button"
          accessibilityLabel="Try Milliy Pass free for 4 weeks"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            paddingVertical: 14,
            paddingHorizontal: 16,
            borderRadius: 22,
            borderWidth: 1.5,
            borderColor: c.accent,
            backgroundColor: c.accentSoft,
          }}>
          <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="workspace_premium" size={21} color={c.accentInk} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T w="b6" s={15}>
              Try Milliy Pass free for 4 weeks
            </T>
            <T w="b5" s={12.5} lh={1.35} className="text-text-3">
              Up to 10% off rides · $0 delivery on Eats
            </T>
          </View>
          <Icon name="chevron_right" size={20} color={c.text3} />
        </Press>

        <View style={{ gap: 12, padding: 16, borderRadius: 22, backgroundColor: c.surface2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="shield" size={21} fill color={c.accentText} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b6" s={15}>
                Safety checkup
              </T>
              <T w="b5" s={12.5} lh={1.35} className="text-text-3">
                3 of 5 done · add a second trusted contact
              </T>
            </View>
            <T w="d8" s={15}>
              60%
            </T>
          </View>
          <ProgressBar pct={60} height={6} color={c.text1} />
        </View>

          </>
        )}

        <SectionLabel>Profile</SectionLabel>
        <ListGroup>
          {profile.map((p) => (
            <ListRow key={p.l} icon={p.icon} title={p.l} sub={p.s} onPress={() => router.push(p.go)} />
          ))}
        </ListGroup>

        <SectionLabel>More</SectionLabel>
        <ListGroup>
          {more.map((p) => (
            <ListRow key={p.l} icon={p.icon} title={p.l} sub={p.s} onPress={() => router.push(p.go)} />
          ))}
        </ListGroup>

        {/* Milliy Admin is its own app now (milliy\\admin): no console in the passengers' app */}

        <SignOutButton />
        <DeleteAccountButton />

        <T w="b5" s={12} center className="text-text-3">
          {taxiOn ? 'Milliy 1.0' : 'Milliy 4.212.0 · Prototype'}
        </T>
      </TabIn>
    </TabScroll>
  );
}
