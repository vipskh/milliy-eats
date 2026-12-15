import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { AButton, AdminStackScreen, AdminTitle, AToggle, EmptyCard } from '@/features/eats/ui';
import { grouped } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { taxi, TaxiError, type EatsOffer } from '@/services/taxi';
import { useEats } from '@/store/eats';
import { confirmSheet, toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * The restaurant's deals (Milliy's admin Promotions page, app/admin/promotions.tsx): "Add a deal", then a card per deal with its switch;
 * tapping the card switches it, the bin deletes it (a deal that was used is only switched off).
 */
export default function RestDealsScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const t = useT();
  const restId = Number(useLocalSearchParams<{ rid: string }>().rid);
  const offers = useEats((s) => s.offers[restId]) ?? [];
  const loaded = useEats((s) => restId in s.offers);

  useFocusEffect(
    useCallback(() => {
      void useEats.getState().loadOffers(restId);
    }, [restId]),
  );

  const fail = (e: unknown) =>
    toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');
  const date = (at: number) => {
    const d = new Date(at * 1000);
    return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0');
  };
  const sub = (o: EatsOffer) =>
    [
      o.code ? t('oCodeLbl') + ': ' + o.code : '',
      o.min_order ? t('oMin').split(',')[0] + ' ' + grouped(String(o.min_order)) : '',
      o.ends_at ? t('oUntil', { d: date(o.ends_at) }) : '',
      o.used ? t('oUsed', { n: o.used }) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  const toggle = async (o: EatsOffer) => {
    try {
      await taxi.eatsOfferOn(o.id, !o.is_active);
      await useEats.getState().loadOffers(restId);
    } catch (e) {
      fail(e);
    }
  };
  const remove = (o: EatsOffer) =>
    confirmSheet({
      icon: 'delete',
      title: t('oDelete') + '?',
      sub: o.title + '. ' + t('oDeleteSub'),
      ok: t('oDelete'),
      keep: t('keep'),
      danger: true,
      onOk: async () => {
        try {
          await taxi.eatsDeleteOffer(o.id);
          await useEats.getState().loadOffers(restId);
        } catch (e) {
          fail(e);
        }
      },
    });

  return (
    <AdminStackScreen>
      <AdminTitle title={t('oDeals')} lede={t('oDealsSub')} />
      <AButton
        label={t('oAddDeal')}
        icon="add"
        onPress={() => router.push({ pathname: '/offer-edit', params: { rid: String(restId) } })}
      />
      {loaded && offers.length === 0 ? <EmptyCard icon="sell" title={t('oNewDeal')} sub={t('oCodeSub')} /> : null}
      {offers.map((o, i) => (
        <FadeUp key={o.id} duration={420} delay={i * 40}>
          <Press
            onPress={() => void toggle(o)}
            onLongPress={() => remove(o)}
            scale={0.98}
            haptic="select"
            accessibilityRole="switch"
            accessibilityState={{ checked: !!o.is_active }}
            accessibilityLabel={o.title}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.line }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                backgroundColor: o.is_active ? c.accent : c.surface2,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Icon name={o.kind === 'free_delivery' ? 'delivery_dining' : 'sell'} size={22} color={o.is_active ? c.accentInk : c.text3} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b7" s={14.5} ls={0.03} numberOfLines={1} color={o.is_active ? c.text1 : c.text3}>
                {o.title}
              </T>
              {sub(o) ? (
                <T w="b5" s={12.5} className="text-text-3" numberOfLines={2}>
                  {sub(o)}
                </T>
              ) : null}
            </View>
            <Press
              onPress={() => remove(o)}
              scale={0.9}
              accessibilityRole="button"
              accessibilityLabel={t('oDelete')}
              style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="delete" size={19} color={c.text3} />
            </Press>
            <AToggle on={!!o.is_active} />
          </Press>
        </FadeUp>
      ))}
    </AdminStackScreen>
  );
}
