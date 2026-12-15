import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';

import { Icon, type IconName } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { WEEKDAYS } from '@/lib/days';
import { ALL_DAYS, daysLine } from '@/lib/workdays';
import { useApp } from '@/store/app';
import { useT } from '@/lib/i18n';
import { useEats } from '@/store/eats';
import { useTheme } from '@/theme/ThemeProvider';
import { AdminSection, AdminTabScreen } from './ui';

/**
 * The restaurant owner's Manage tab (Milliy's admin Manage, app/admin/(tabs)/manage.tsx): per restaurant its details, working days, the
 * menu's sections and deals (no wallet: restaurants pay a subscription, not a commission), then the subscription and the order history (no "open another restaurant": the first one is opened from
 * the Menu tab) — rows with a 42pt tile, the label, a line under it and a chevron.
 */
export function ManageScreen() {
  const router = useRouter();
  const t = useT();
  const lang = useApp((s) => s.lang);
  const rests = useEats((s) => s.rests);
  const offers = useEats((s) => s.offers);
  const menus = useEats((s) => s.menus);

  // the deals' and the sections' counts on the rows
  useFocusEffect(
    useCallback(() => {
      for (const r of useEats.getState().rests) {
        void useEats.getState().loadOffers(r.id);
        void useEats.getState().loadMenu(r.id);
      }
    }, []),
  );

  const rowsOf = (id: number): [IconName, string, string, Href][] => {
    const r = rests.find((x) => x.id === id)!;
    const q = { rid: String(id) };
    return [
      [
        'storefront',
        t('rDetails'),
        t('rDetailsSub'),
        { pathname: '/rest-edit', params: { id: String(id) } } as unknown as Href,
      ],
      [
        'event_available',
        t('wdTitle'),
        daysLine(r.work_days ?? ALL_DAYS, WEEKDAYS[lang]) ?? t('wdEvery'),
        { pathname: '/rest-days', params: q } as unknown as Href,
      ],
      [
        'view_list',
        t('msTitle'),
        t('msRowSub', { n: (menus[id]?.sections ?? []).length }),
        { pathname: '/rest-sections', params: q } as unknown as Href,
      ],
      [
        'sell',
        t('oDeals'),
        t('oDealsN', { n: (offers[id] ?? []).filter((o) => o.is_active).length }),
        { pathname: '/rest-deals', params: q } as unknown as Href,
      ],
    ];
  };
  const more: [IconName, string, string, Href][] = [
    // the subscription is one for all his restaurants, so it is listed once, not per restaurant
    ...(rests.length
      ? [
          ['workspace_premium', t('rsTitle'), t('rsRowSub'), '/rest-sub' as unknown as Href] as [
            IconName,
            string,
            string,
            Href,
          ],
        ]
      : []),
    ...(rests.length
      ? [
          ['receipt_long', t('hHistory'), t('hHistorySub'), '/rest-history' as unknown as Href] as [
            IconName,
            string,
            string,
            Href,
          ],
        ]
      : []),
  ];

  return (
    <AdminTabScreen tab="manage" title={t('tabManage')}>
      {rests.map((r) => (
        <View key={r.id} style={{ gap: 4 }}>
          {rests.length > 1 ? <AdminSection>{r.name}</AdminSection> : null}
          <Rows rows={rowsOf(r.id)} onGo={(h) => router.push(h)} />
        </View>
      ))}
      <Rows rows={more} onGo={(h) => router.push(h)} />
    </AdminTabScreen>
  );
}

function Rows({ rows, onGo }: { rows: [IconName, string, string, Href][]; onGo: (h: Href) => void }) {
  const { c } = useTheme();
  return (
    <View>
      {rows.map(([icon, l, s, href]) => (
        <Press
          key={l}
          onPress={() => onGo(href)}
          scale={0.98}
          haptic="select"
          accessibilityRole="button"
          accessibilityLabel={`${l}, ${s}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            minHeight: 68,
            paddingHorizontal: 2,
            borderBottomWidth: 1,
            borderBottomColor: c.line,
          }}
        >
          <View
            style={{
              width: 42,
              height: 42,
              borderRadius: 13,
              backgroundColor: c.surface2,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name={icon} size={22} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T w="b6" s={15.5}>
              {l}
            </T>
            <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
              {s}
            </T>
          </View>
          <Icon name="chevron_right" size={20} color={c.text3} />
        </Press>
      ))}
    </View>
  );
}
