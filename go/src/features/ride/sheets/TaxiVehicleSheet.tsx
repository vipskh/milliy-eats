import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { SheetBody, SheetFooter } from '@/components/sheet/Sheet';
import { Icon } from '@/components/ui/icon';
import { VehicleArt } from '@/components/ui/misc';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { vOf } from '@/data/vehicles';
import { CLASS_INFO, ORDER_OPTIONS, useL, useLangKey } from '@/lib/classinfo';
import { confirmRide } from '@/lib/confirm';
import { fareText, isMetered } from '@/lib/pricing';
import { useRide } from '@/store/ride';
import { closeSheet, openSheet } from '@/store/ui';
import { selectedPay, useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';
import { useRideQuote } from '../useRideLayout';

/**
 * A class as a sheet (it was a page of its own): the car, what it is, the price, the extras to ask for (a pet, "I open the door myself"),
 * a note for the driver, an order for another person and the special needs, what the class gives, then "Order". The car itself is not
 * known before a driver accepts (no owner, year or plate here: they appear once a driver has accepted).
 */
export default function TaxiVehicleSheet() {
  const router = useRouter();
  const { c } = useTheme();
  const L = useL();
  const k = useLangKey();
  const vSel = useRide((s) => s.vSel);
  const veh = useRide((s) => s.veh);
  const extras = useRide((s) => s.extras);
  const note = useRide((s) => s.orderNote);
  const other = useRide((s) => s.forOther);
  const special = useRide((s) => s.extras.filter((id) => ORDER_OPTIONS.some((o) => o.id === id && o.kind === 'special')).length);
  const metered = useRide((s) => isMetered(s.dest));
  const pay = useWallet(selectedPay);
  const { total } = useRideQuote();

  const vv = vOf(vSel ?? veh);
  const info = CLASS_INFO[vv.id] ?? {};
  const included = info.includes?.[k]?.length ? info.includes[k] : vv.feats;
  const examples = info.examples ?? [];
  const cards = ORDER_OPTIONS.filter((o) => o.kind === 'extra' && (!o.only || o.only.includes(vv.id)));
  const goOrder = () => {
    closeSheet();
    // the car list is underneath: the order goes on from there
    setTimeout(() => confirmRide(router), 60);
  };

  const row = (icon: 'chat_bubble' | 'person_add' | 'accessible', title: string, sub: string, onPress: () => void, last?: boolean) => (
    <Press onPress={onPress} scale={1} activeBg={c.surface3} accessibilityRole="button" accessibilityLabel={title} style={{ flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 51, paddingHorizontal: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.line }}>
      <Icon name={icon} size={19} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="b6" s={13} numberOfLines={1}>
          {title}
        </T>
        {sub ? (
          <T w="b5" s={10} className="text-text-3" numberOfLines={1}>
            {sub}
          </T>
        ) : null}
      </View>
      <Icon name="chevron_right" size={18} color={c.text2} />
    </Press>
  );

  const card = { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 18, backgroundColor: c.surface2 } as const;
  return (
    <>
      <SheetBody>
        <View style={{ gap: 3 }}>
          <View style={{ alignItems: 'flex-start', paddingBottom: 8 }}>
            <VehicleArt xml={vv.art} width={200} height={93} />
          </View>
          <T w="d8" s={24} lh={1.05} ls={-0.03}>
            {vv.name}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T w="b5" s={12} className="text-text-3" numberOfLines={1} style={{ flexShrink: 1 }}>
              {info.desc?.[k] || vv.desc}
            </T>
            <T w="b5" s={12} className="text-text-3">
              ·
            </T>
            <Icon name="person" size={15} color={c.text3} />
            <T w="b6" s={12} className="text-text-3">
              {String(vv.seats)}
            </T>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5, paddingTop: 11 }}>
            <Icon name="bolt" size={16} fill />
            <T w="b7" s={12}>
              {L('Price', 'Narx', 'Цена') + ':'}
            </T>
            <T w="d8" s={24} lh={1} tnum>
              {fareText(total, vv.id, metered)}
            </T>
            <T w="b6" s={11.5}>
              {'· ' + vv.eta + ' ' + L('min', 'daq', 'мин')}
            </T>
          </View>
        </View>

        {cards.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {cards.map((o) => {
              const on = extras.includes(o.id);
              return (
                <Press key={o.id} onPress={() => useRide.getState().toggleExtra(o.id)} scale={0.97} haptic="select" accessibilityRole="switch" accessibilityState={{ checked: on }} style={{ width: 120, padding: 8, borderRadius: 15, backgroundColor: c.surface2, gap: 6 }}>
                  <View style={{ height: 56, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={o.id === 'pets' ? 'pets' : 'door_front'} size={35} fill />
                  </View>
                  <T w="b6" s={10.5} center numberOfLines={2}>
                    {o.label[k]}
                  </T>
                  <View style={{ height: 32, borderRadius: 10, backgroundColor: on ? c.inv : c.bg, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={on ? 'check' : 'add'} size={18} color={on ? c.invInk : c.text1} />
                  </View>
                </Press>
              );
            })}
          </ScrollView>
        ) : null}

        <View style={{ borderRadius: 16, backgroundColor: c.surface2, overflow: 'hidden' }}>
          {row('chat_bubble', L('Note for the driver', 'Haydovchiga izoh', 'Комментарий водителю'), note, () => openSheet('orderNote'))}
          {row('person_add', L('Order for someone else', 'Boshqa odam nomiga buyurtma', 'Заказать для другого человека'), other ? other.name + ' · ' + other.phone : '', () => openSheet('forOther'))}
          {row('accessible', L('Special needs', 'Maxsus imkoniyatlar', 'Особые возможности'), special ? String(special) : '', () => openSheet('special'), true)}
        </View>

        {examples.length ? (
          <View style={card}>
            <Icon name="directions_car" size={30} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b7" s={16}>
                {L('Popular models', 'Mashhur modellar', 'Популярные модели')}
              </T>
              <T w="b5" s={13} className="text-text-3" numberOfLines={2}>
                {examples.join(', ')}
              </T>
            </View>
          </View>
        ) : null}
        {included.map((f) => (
          <View key={f} style={card}>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="check" size={18} weight={700} color={c.accentInk} />
            </View>
            <T w="b6" s={15} lh={1.35} style={{ flex: 1 }}>
              {f}
            </T>
          </View>
        ))}
      </SheetBody>
      <SheetFooter style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Press onPress={() => openSheet('pay')} scale={0.95} accessibilityRole="button" accessibilityLabel={pay.t} style={{ minWidth: 45, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}>
          <Icon name={pay.icon} size={21} />
        </Press>
        <View style={{ flex: 1 }}>
          <Button title={L('Order', 'Buyurtma berish', 'Заказать')} onPress={goOrder} />
        </View>
      </SheetFooter>
    </>
  );
}
