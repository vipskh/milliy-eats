import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError, type EatsItem, type EatsRest } from '@/services/taxi';
import { useEats } from '@/store/eats';
import { actionsSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { AdminTabScreen, AButton, AdminSection, AToggle, EmptyCard, StatusPill } from './ui';

/**
 * The restaurant (laid out like the admin console's Restaurants page and Milliy's restaurant menu): the application's state, open or closed
 * for new orders, and the menu the owner keeps himself (its sections are kept on Manage → Sections, app/rest-sections.tsx): dishes (tap one to edit it, hold it to move it) and their sold-out
 * switches. The details, deals, wallet, numbers and history are rows in the Account tab (like the admin's Manage tab).
 */
export function RestaurantScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const rests = useEats((s) => s.rests);
  const loaded = useEats((s) => s.loaded);
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    await useEats.getState().load();
    await Promise.all(
      useEats
        .getState()
        .rests.flatMap((r) => [useEats.getState().loadMenu(r.id), useEats.getState().loadOffers(r.id)]),
    );
  }, []);
  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll]),
  );
  const refresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  return (
    <AdminTabScreen
      tab="halls"
      title={t('tabMenu')}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      {loaded && rests.length === 0 ? (
        <>
          <EmptyCard icon="storefront" title={t('rOpenNew')} sub={t('rOpenNewSub')} />
          <AButton label={t('rOpenNew')} icon="add" onPress={() => router.push('/rest-edit')} />
        </>
      ) : null}
      {rests.map((r) => (
        <RestaurantBlock key={r.id} r={r} />
      ))}
    </AdminTabScreen>
  );
}

function RestaurantBlock({ r }: { r: EatsRest }) {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const menu = useEats((s) => s.menus[r.id]);
  const open = !!r.is_open;
  const fail = (e: unknown) =>
    toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
  const review: Record<EatsRest['review'], [string, string]> = {
    pending: [t('rPending'), c.warn],
    rejected: [t('rRejected'), c.err],
    approved: [open ? t('rOpen') : t('rClosed'), open ? c.ok : c.text3],
  };

  /** Swaps a dish with its neighbour; only the places that change are sent (10, 20, 30… from the top). */
  const move = async (list: { id: number; sort: number }[], at: number, dir: -1 | 1) => {
    const to = at + dir;
    if (to < 0 || to >= list.length) return;
    const order = [...list];
    [order[at], order[to]] = [order[to], order[at]];
    try {
      await Promise.all(
        order
          .map((x, k) => ({ id: x.id, sort: (k + 1) * 10, was: x.sort }))
          .filter((x) => x.sort !== x.was)
          .map((x) => taxi.eatsItemSort(x.id, x.sort)),
      );
      await useEats.getState().loadMenu(r.id);
    } catch (e) {
      fail(e);
    }
  };
  /** Holding a dish: edit it, move it within its section. */
  const dishMenu = (i: EatsItem, list: EatsItem[]) => {
    const at = list.findIndex((x) => x.id === i.id);
    actionsSheet({
      icon: 'restaurant',
      title: i.name,
      sub: money(i.price),
      rows: [
        {
          icon: 'edit',
          label: t('mEditDish'),
          onPress: () =>
            router.push({ pathname: '/dish-edit', params: { rid: String(r.id), id: String(i.id) } }),
        },
        ...(at > 0
          ? [{ icon: 'arrow_upward' as const, label: t('mMoveUp'), onPress: () => void move(list, at, -1) }]
          : []),
        ...(at >= 0 && at < list.length - 1
          ? [
              {
                icon: 'arrow_downward' as const,
                label: t('mMoveDown'),
                onPress: () => void move(list, at, 1),
              },
            ]
          : []),
      ],
    });
  };

  const groups = menu
    ? [
        ...menu.sections.map((s) => ({
          id: s.id as number | null,
          title: s.title,
          items: menu.items.filter((i) => i.section_id === s.id),
        })),
        {
          id: null,
          title: t('mOther'),
          items: menu.items.filter((i) => !menu.sections.some((s) => s.id === i.section_id)),
        },
      ].filter((g) => g.id != null || g.items.length)
    : [];

  return (
    <View style={{ gap: 10 }}>
      {/* the restaurant's card: cover, name, the application's state */}
      <View style={{ borderRadius: 22, overflow: 'hidden', backgroundColor: c.surface2 }}>
        {r.image ? (
          <Image source={{ uri: r.image }} contentFit="cover" transition={200} style={{ height: 130 }} />
        ) : null}
        <View style={{ padding: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {r.logo ? (
              <Image
                source={{ uri: r.logo }}
                contentFit="cover"
                style={{ width: 44, height: 44, borderRadius: 12 }}
              />
            ) : null}
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <T w="d7" s={19} numberOfLines={1}>
                {r.name}
              </T>
              <View style={{ flexDirection: 'row' }}>
                <StatusPill label={review[r.review][0]} color={review[r.review][1]} />
              </View>
            </View>
            {r.review === 'approved' ? (
              <Press
                onPress={() => void useEats.getState().setOpen(r.id, !open).catch(fail)}
                scale={0.95}
                haptic="select"
                accessibilityRole="switch"
                accessibilityState={{ checked: open }}
                accessibilityLabel={r.name}
              >
                <AToggle on={open} />
              </Press>
            ) : null}
          </View>
          {r.review === 'pending' ? (
            <T w="b5" s={13} lh={1.4} className="text-text-3">
              {t('rPendingSub')}
            </T>
          ) : null}
          {r.review === 'rejected' ? (
            <T w="b5" s={13} lh={1.4} color={c.err}>
              {(r.review_note ? r.review_note + ' · ' : '') + t('rRejectedSub')}
            </T>
          ) : null}
          {r.review === 'approved' ? null : (
            <AButton
              label={t('rEditBtn')}
              icon="edit"
              tone="surface"
              height={44}
              radius={12}
              size={14}
              onPress={() => router.push({ pathname: '/rest-edit', params: { id: String(r.id) } })}
            />
          )}
        </View>
      </View>

      {/* the menu */}
      <View
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}
      >
        <T w="d7" s={20}>
          {t('rMenu')}
        </T>
        <Button
          title={t('mAddDish')}
          icon="add"
          height={38}
          radius={19}
          fontSize={14}
          onPress={() => router.push({ pathname: '/dish-edit', params: { rid: String(r.id) } })}
          style={{ paddingHorizontal: 14 }}
        />
      </View>

      {menu && !menu.items.length && !menu.sections.length ? (
        <EmptyCard icon="restaurant_menu" title={t('mNoDishes')} sub={t('mNoDishesSub')} />
      ) : null}

      {groups.map((g) => (
        <View key={String(g.id)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AdminSection>{g.title}</AdminSection>
            {g.id != null ? (
              <View style={{ flexDirection: 'row', gap: 4, marginTop: 8 }}>
                <Press
                  onPress={() =>
                    router.push({
                      pathname: '/dish-edit',
                      params: { rid: String(r.id), section: String(g.id) },
                    })
                  }
                  scale={0.9}
                  accessibilityRole="button"
                  accessibilityLabel={t('mAddDish')}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="add" size={20} />
                </Press>
              </View>
            ) : null}
          </View>
          {g.items.map((i) => (
            <DishRow key={i.id} restId={r.id} i={i} fail={fail} onHold={() => dishMenu(i, g.items)} />
          ))}
        </View>
      ))}

      <View style={{ flexDirection: 'row' }}>
        <Chip
          label={'+ ' + t('mAddSection')}
          on={false}
          onPress={() => router.push({ pathname: '/rest-sections', params: { rid: String(r.id) } })}
        />
      </View>
    </View>
  );
}

/** A dish: tap it to edit, hold it to move it; its switch marks it sold out at once. */
function DishRow({
  restId,
  i,
  fail,
  onHold,
}: {
  restId: number;
  i: EatsItem;
  fail: (e: unknown) => void;
  onHold: () => void;
}) {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const on = !!i.is_available;
  const opts = i.options.length;
  return (
    <Press
      onPress={() =>
        router.push({ pathname: '/dish-edit', params: { rid: String(restId), id: String(i.id) } })
      }
      onLongPress={onHold}
      scale={0.99}
      accessibilityRole="button"
      accessibilityLabel={i.name}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 72,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
      }}
    >
      {i.image ? (
        <Image
          source={{ uri: i.image }}
          contentFit="cover"
          transition={200}
          style={{
            width: 52,
            height: 52,
            borderRadius: 14,
            backgroundColor: c.surface2,
            opacity: on ? 1 : 0.4,
          }}
        />
      ) : (
        <View
          style={{
            width: 52,
            height: 52,
            borderRadius: 14,
            backgroundColor: c.surface2,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="restaurant" size={20} color={c.text3} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="b6" s={15} numberOfLines={1} color={on ? c.text1 : c.text3}>
          {i.name}
        </T>
        <T w="b5" s={12.5} className="text-text-3" numberOfLines={1}>
          {(on ? money(i.price) : t('rSoldOut')) +
            (opts ? ' · ' + opts + ' ' + t('dSizes').toLowerCase() + '/' + t('dExtras').toLowerCase() : '') +
            (i.tag ? ' · ' + i.tag : '')}
        </T>
      </View>
      <Press
        onPress={() => void useEats.getState().setItem(restId, i.id, !on).catch(fail)}
        scale={0.95}
        haptic="select"
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        accessibilityLabel={t('dAvailable')}
      >
        <AToggle on={on} />
      </Press>
    </Press>
  );
}
