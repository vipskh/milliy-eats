import { ScrollView, View } from 'react-native';
import Animated, { css } from 'react-native-reanimated';

import { EZ } from '@/components/motion';
import { SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { Icon, type IconName } from '@/components/ui/icon';
import { VehicleArt } from '@/components/ui/misc';
import { IconButton } from '@/components/ui/press';
import { Eyebrow, T } from '@/components/ui/text';
import { PLACES } from '@/data/places';
import { vOf } from '@/data/vehicles';
import { compact, fmtT, ini, money } from '@/lib/format';
import { fareText, isMetered, tripMinutes } from '@/lib/pricing';
import { useRide } from '@/store/ride';
import { closeSheet, toast } from '@/store/ui';
import { selectedPromo, useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';
import { clearOf } from '../parts';
import { fareOf, useNowMinutes } from '../useRideLayout';
import { taxiOn } from '@/services/taxi';
import { SheetCTA } from './SheetParts';
import TaxiVehicleSheet from './TaxiVehicleSheet';

/** Car slides in from the left as the sheet opens (900ms --ez / 500ms fade, 120ms delay). */
const artSlide = css.keyframes({
  from: { transform: [{ translateX: -120 }, { scale: 0.9 }] },
  to: { transform: [{ translateX: 0 }, { scale: 1 }] },
});
const artFade = css.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

/** Vehicle details: hero art, specs, owner card, inclusions, inspection, price + choose. */
function DemoVehicleSheet() {
  const { c } = useTheme();
  const vSel = useRide((s) => s.vSel);
  const veh = useRide((s) => s.veh);
  const ph = useRide((s) => s.ph);
  const dest = useRide((s) => s.dest);
  const promo = useWallet(selectedPromo);
  const now = useNowMinutes();

  const vv = vOf(vSel ?? veh);
  const o = vv.owner;
  const d = dest ?? PLACES[0];
  const live = ph === 'arriving' || ph === 'trip';
  const { total } = fareOf(vv, d.km, promo);

  const specs: [IconName, string, string][] = [
    ['person', String(vv.seats), vv.seats === 1 ? 'Rider' : 'Seats'],
    ['luggage', String(vv.bags), 'Bags'],
    [/Electric/.test(vv.power) ? 'bolt' : 'local_gas_station', vv.power.replace('Gas', '') || 'Gas', 'Power'],
    ['calendar_month', String(vv.year), 'Year'],
  ];

  const choose = () => {
    closeSheet();
    if (live) return;
    useRide.getState().setVeh(vv.id);
    toast(vv.name + ' selected', vv.year + ' ' + vv.model, 'check_circle');
  };

  return (
    <>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} showsVerticalScrollIndicator={false} bounces={false}>
        <View
          style={{
            height: 250,
            overflow: 'hidden',
            backgroundImage: `radial-gradient(ellipse 80% 65% at 50% 78%, ${c.surface3}, ${c.surface2} 55%, ${c.bg})`,
          }}>
          <View style={{ position: 'absolute', top: 10, alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.lineStrong }} />
          <View style={{ position: 'absolute', top: 18, left: 18, right: 18 + 52, gap: 6 }}>
            {vv.tag ? (
              <View style={{ alignSelf: 'flex-start', height: 24, paddingHorizontal: 10, borderRadius: 12, backgroundColor: c.accent, justifyContent: 'center' }}>
                <T w="b7" s={11} color={c.accentInk}>
                  {vv.tag}
                </T>
              </View>
            ) : null}
            <T w="d8" s={28} lh={1} ls={-0.03} numberOfLines={1}>
              {vv.name}
            </T>
            <T w="b6" s={13} className="text-text-2" numberOfLines={1}>
              {vv.year + ' ' + vv.model}
            </T>
          </View>
          <View
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 38,
              width: 240,
              height: 18,
              marginLeft: -120,
              backgroundImage: `radial-gradient(closest-side, rgba(0,0,0,0.28), ${clearOf('#000000')})`,
            }}
          />
          <Animated.View
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 30,
              width: 300,
              height: 138,
              marginLeft: -150,
              animationName: artFade,
              animationDuration: 500,
              animationDelay: 120,
              animationFillMode: 'both',
            }}>
            <Animated.View
              accessible
              accessibilityRole="image"
              accessibilityLabel={vv.name}
              style={{
                animationName: artSlide,
                animationDuration: 900,
                animationDelay: 120,
                animationTimingFunction: EZ.ez,
                animationFillMode: 'both',
              }}>
              <VehicleArt xml={vv.art} width={300} height={138} />
            </Animated.View>
          </Animated.View>
          <View style={{ position: 'absolute', left: 18, bottom: 14, flexDirection: 'row', gap: 6 }}>
            <View style={{ height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: c.bg, flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: vv.col,
                  boxShadow: 'inset 0px 0px 0px 1px rgba(0,0,0,0.2)',
                }}
              />
              <T w="b7" s={11.5}>
                {vv.colour}
              </T>
            </View>
            <View style={{ height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: c.bg, justifyContent: 'center' }}>
              <T w="d8" s={11.5} ls={0.08}>
                {vv.plate}
              </T>
            </View>
          </View>
        </View>

        <SheetIn delay={160} style={{ paddingTop: 16, paddingHorizontal: 20, paddingBottom: 22, gap: 14 }}>
          <T w="b5" s={14} lh={1.5} className="text-text-2">
            {vv.desc}
          </T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {specs.map(([icon, val, l]) => (
              <View
                key={l}
                style={{ flex: 1, minWidth: 0, paddingVertical: 12, paddingHorizontal: 6, borderRadius: 16, borderWidth: 1, borderColor: c.line, alignItems: 'center', gap: 5 }}>
                <Icon name={icon} size={21} />
                <T w="d8" s={14} numberOfLines={1}>
                  {val}
                </T>
                <T w="b5" s={10.5} className="text-text-3">
                  {l}
                </T>
              </View>
            ))}
          </View>

          <Eyebrow style={{ paddingTop: 4 }}>{vv.id === 'bike' ? 'Operated by' : live ? 'Your driver & owner' : 'Typical owner nearby'}</Eyebrow>
          <View style={{ padding: 16, borderRadius: 22, backgroundColor: c.surface2, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View style={{ width: 58, height: 58 }}>
                <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: c.surface3, alignItems: 'center', justifyContent: 'center' }}>
                  <T w="d8" s={19}>
                    {ini(o[0])}
                  </T>
                </View>
                <View
                  style={{
                    position: 'absolute',
                    right: -2,
                    bottom: -2,
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    backgroundColor: c.ok,
                    borderWidth: 2,
                    borderColor: c.surface2,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Icon name="check" size={13} weight={700} color="#FFFFFF" />
                </View>
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <T w="b7" s={17} numberOfLines={1}>
                  {o[0]}
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Icon name="verified" size={15} fill color={c.ok} />
                  <T w="b5" s={12.5} className="text-text-3" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {vv.id === 'bike' ? 'Milliy-owned fleet' : 'Verified owner · background checked'}
                  </T>
                </View>
              </View>
            </View>
            <View style={{ flexDirection: 'row', borderRadius: 16, backgroundColor: c.bg }}>
              <View style={{ flex: 1, paddingVertical: 11, paddingHorizontal: 6, alignItems: 'center', gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                  <T w="d8" s={16}>
                    {o[1].toFixed(2)}
                  </T>
                  <Icon name="star" size={14} fill />
                </View>
                <T w="b5" s={10.5} className="text-text-3">
                  Rating
                </T>
              </View>
              <View style={{ flex: 1, paddingVertical: 11, paddingHorizontal: 6, alignItems: 'center', gap: 2, borderLeftWidth: 1, borderLeftColor: c.line }}>
                <T w="d8" s={16}>
                  {compact(o[2])}
                </T>
                <T w="b5" s={10.5} className="text-text-3">
                  Trips
                </T>
              </View>
              <View style={{ flex: 1, paddingVertical: 11, paddingHorizontal: 6, alignItems: 'center', gap: 2, borderLeftWidth: 1, borderLeftColor: c.line }}>
                <T w="d8" s={16}>
                  {o[3] + ' yrs'}
                </T>
                <T w="b5" s={10.5} className="text-text-3">
                  On Milliy
                </T>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="translate" size={18} color={c.text2} />
              <T w="b5" s={13} className="text-text-2" style={{ flex: 1 }}>
                {o[4]}
              </T>
            </View>
          </View>

          {vv.feats.length ? (
            <>
              <Eyebrow style={{ paddingTop: 4 }}>What’s included</Eyebrow>
              <View style={{ gap: 10 }}>
                {vv.feats.map((f) => (
                  <View key={f} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="check" size={17} weight={700} color={c.accentText} />
                    </View>
                    <T w="b6" s={14} style={{ flex: 1 }}>
                      {f}
                    </T>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: c.line }}>
            <Icon name="fact_check" size={22} color={c.ok} />
            <View style={{ flex: 1, gap: 2 }}>
              <T w="b7" s={14}>
                Inspected Sep 2026
              </T>
              <T w="b5" s={12} className="text-text-3">
                Commercial insurance · CPUC permit TCP-39211
              </T>
            </View>
          </View>
        </SheetIn>
      </ScrollView>

      {/* Close sits above the sheet's drag strip so it always takes the tap. */}
      <View style={{ position: 'absolute', top: 18, right: 18, zIndex: 3 }}>
        <IconButton icon="close" label="Close" variant="bg" size={40} iconSize={20} onPress={closeSheet} />
      </View>

      <SheetFooter style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ gap: 2 }}>
          <T w="d8" s={22} lh={1} tnum>
            {fareText(total, vv.id, isMetered(dest))}
          </T>
          <T w="b5" s={12} className="text-text-3">
            {live ? 'Your current ride' : vv.eta + ' min away · ' + fmtT(now + vv.eta + tripMinutes(d.km)) + ' drop-off'}
          </T>
        </View>
        <View style={{ flex: 1 }}>
          <SheetCTA title={live ? 'Done' : 'Choose ' + vv.name} onPress={choose} />
        </View>
      </SheetFooter>
    </>
  );
}

/** Vehicle details: with the taxi server what a passenger needs about a class; the demo shows Milliy's owner card and inspection. */
export default function VehicleSheet() {
  return taxiOn ? <TaxiVehicleSheet /> : <DemoVehicleSheet />;
}
