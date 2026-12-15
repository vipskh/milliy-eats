import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { Tag } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { useTopPad } from '@/components/ui/layout';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { useLayout } from '@/hooks/useLayout';
import { useTabEntrance } from '@/hooks/useTabEntrance';
import { fmtUnix } from '@/lib/days';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { photoUrl, type Hall, type OwnerMe } from '@/services/taxi';
import { useApp } from '@/store/app';
import { useOwner } from '@/store/owner';
import { useTheme } from '@/theme/ThemeProvider';
import { RestaurantScreen } from '@/features/eats/RestaurantScreen';

/** Halls tab: the owner's halls as cards (like the passenger's hall list), each with its status, calendar and edit; "Add a hall". */
/** The restaurant's Menu tab (open/closed, the menu), or the owner's halls / studios. */
export default function SecondTab() {
  const biz = useApp((s) => s.biz);
  return biz === 'restaurant' ? <RestaurantScreen /> : <HallsScreen />;
}

function HallsScreen() {
  const { c } = useTheme();
  const t = useT();
  const router = useRouter();
  const { wide } = useLayout();
  const top = useTopPad();
  const me = useOwner((s) => s.me);
  const biz = useApp((s) => s.biz) ?? 'hall';
  const studio = biz === 'studio';
  const halls = (me?.halls ?? []).filter((h) => (h.section ?? 'hall') === biz);
  const shown = useTabEntrance('halls');

  useFocusEffect(
    useCallback(() => {
      void useOwner.getState().load();
    }, []),
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Animated.View
        style={{
          flex: 1,
          opacity: shown ? 1 : 0,
          transform: [{ translateY: shown ? 0 : 18 }],
          transitionProperty: ['opacity', 'transform'],
          transitionDuration: [380, 560],
          transitionDelay: 120,
          transitionTimingFunction: ['ease', EZ.ez],
        }}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            { paddingTop: top + 10, paddingHorizontal: 20, paddingBottom: 120, gap: 14 },
            wide ? { maxWidth: 660, alignSelf: 'center', width: '100%' } : null,
          ]}>
          <T w="d8" s={34} lh={1} ls={-0.03} accessibilityRole="header">
            {studio ? t('tabStudios') : t('tabHalls')}
          </T>

          {me && halls.length === 0 ? (
            <View style={{ paddingVertical: 36, paddingHorizontal: 20, borderRadius: 20, backgroundColor: c.surface2, alignItems: 'center', gap: 10 }}>
              <Icon name="storefront" size={44} weight={300} />
              <T w="d7" s={17} center>
                {studio ? t('noStudios') : t('noHalls')}
              </T>
              <T w="b5" s={13.5} center className="text-text-3">
                {studio ? t('noStudiosSub', { d: me.studio_trial_days }) : t('noHallsSub', { d: me.trial_days })}
              </T>
            </View>
          ) : null}

          {halls.map((h) => (
            <HallCard key={h.id} h={h} />
          ))}

          {studio ? (
            <Button title={t('addStudio')} icon="add" height={52} fontSize={16} onPress={() => router.push({ pathname: '/hall-edit', params: { section: 'studio' } })} />
          ) : (
            <Button title={t('addHall')} icon="add" height={52} fontSize={16} onPress={() => router.push('/hall-edit')} />
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

/** What a studio does, in the app's language ("Fotograf"). */
const subName = (me: OwnerMe | null, id: string, lang: 'uz' | 'ru' | 'en') => {
  const s = me?.studio_cats.flatMap((g) => g.subs).find((x) => x.id === id);
  return s ? s.label[lang] || s.label.uz : id;
};

function HallCard({ h }: { h: Hall }) {
  const me = useOwner((s) => s.me);
  const { c } = useTheme();
  const t = useT();
  const router = useRouter();
  const lang = useApp((s) => s.lang);
  const cover = h.photos[0];
  const status =
    h.status === 'pending'
      ? t('rPending')
      : h.status === 'rejected'
        ? t('rRejected')
        : h.status === 'active'
          ? t('hActive') + ' · ' + t('untilDate', { d: fmtUnix(h.sub_until, lang) })
          : h.status === 'unpaid'
            ? t('hUnpaid')
            : t('hHidden');
  return (
    <View style={{ borderRadius: 22, backgroundColor: c.surface2, overflow: 'hidden' }}>
      <Press
        onPress={() => router.push({ pathname: '/hall-edit', params: { id: String(h.id) } })}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${h.name}, ${t('edit')}`}>
        <View style={{ height: 150, backgroundColor: '#D9E8A8', alignItems: 'center', justifyContent: 'center' }}>
          {cover ? (
            <Image source={{ uri: photoUrl(cover.url) }} contentFit="cover" transition={200} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
          ) : (
            <Icon name={h.section === 'studio' ? 'photo_camera' : 'groups'} size={64} weight={300} color="rgba(0,0,0,0.25)" />
          )}
          <Tag label={status} tone={h.status === 'active' ? 'solid' : 'soft'} style={{ position: 'absolute', top: 12, left: 12 }} />
        </View>
        <View style={{ padding: 16, gap: 4 }}>
          <T w="d8" s={19} ls={-0.02}>
            {h.name}
          </T>
          <T w="b5" s={13.5} className="text-text-3">
            {h.district + ', ' + h.region + ' · ' + (h.section === 'studio' ? (h.subcats ?? h.subcat.split(',')).map((x) => subName(me, x, lang)).join(', ') : t('guests', { n: h.capacity }))}
          </T>
          <T w="d8" s={17} tnum style={{ paddingTop: 6 }}>
            {money(h.price)}
          </T>
          {h.pending ? (
            <T w="b6" s={13} color={c.accentText}>
              {t('waiting', { n: h.pending })}
            </T>
          ) : null}
          {/* the admin's check: waiting for it, or sent back with the reason (editing sends it again) */}
          {h.status === 'pending' ? (
            <T w="b5" s={12.5} lh={1.4} className="text-text-3">
              {t('hPendingSub')}
            </T>
          ) : null}
          {h.status === 'rejected' ? (
            <T w="b5" s={12.5} lh={1.4} color={c.err}>
              {(h.review_note ? h.review_note + ' · ' : '') + t('rRejectedSub')}
            </T>
          ) : null}
        </View>
      </Press>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 16 }}>
        <View style={{ flex: 1 }}>
          <Press
            onPress={() => router.push({ pathname: '/hall-days', params: { id: String(h.id) } })}
            scale={0.97}
            accessibilityRole="button"
            accessibilityLabel={t('calendar')}
            style={{ height: 40, borderRadius: 12, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Icon name="calendar_month" size={18} />
            <T w="b6" s={14}>
              {t('calendar')}
            </T>
          </Press>
        </View>
        <View style={{ flex: 1 }}>
          <Press
            onPress={() => router.push({ pathname: '/hall-edit', params: { id: String(h.id) } })}
            scale={0.97}
            accessibilityRole="button"
            accessibilityLabel={t('edit')}
            style={{ height: 40, borderRadius: 12, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Icon name="edit" size={18} />
            <T w="b6" s={14}>
              {t('edit')}
            </T>
          </Press>
        </View>
      </View>
    </View>
  );
}
