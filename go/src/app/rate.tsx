import { Stack, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { EZ, kPop } from '@/components/motion';
import { Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, useTopPad } from '@/components/ui/layout';
import { Initials } from '@/components/ui/misc';
import { Button, IconButton, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { COMPLIMENTS, ISSUES, TIPS } from '@/data/misc';
import { RatingStars } from '@/features/trip/parts';
import { money } from '@/lib/format';
import { payTrip } from '@/services/payTrip';
import { taxiOn } from '@/services/taxi';
import { useRide } from '@/store/ride';
import { toast } from '@/store/ui';
import { useWallet } from '@/store/wallet';
import { useTheme } from '@/theme/ThemeProvider';

/** Post-trip rating, compliments/issues and tip. Close (X) and Done both submit. */
export default function RateScreen() {
  const router = useRouter();
  const { c } = useTheme();
  const top = useTopPad();
  // Snapshot: submitting applies the tip to `last`, which must not re-price this screen while it animates out.
  const [lt] = useState(() => {
    const s = useRide.getState();
    return s.last ?? s.trips[0];
  });
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [tip, setTip] = useState(2);
  // the tip choices are 2, 5 and 10: dollars in the demo, thousands of so'm with the taxi server
  const tipV = taxiOn ? tip * 1000 : tip;
  const submitted = useRef(false);
  // a trip by card is paid on Click's page first; Done comes after
  const unpaid = useWallet((s) => s.unpaid);
  const owes = taxiOn && unpaid && 'b' + unpaid.id === lt.id ? unpaid : null;

  const driver = lt.driver ? lt.driver.split(' ')[0] : 'your driver';
  const prompt =
    rating === 0
      ? 'Tap a star to rate'
      : rating >= 5
        ? 'Excellent! What stood out?'
        : rating >= 4
          ? 'Great. What went well?'
          : 'Sorry about that. What went wrong?';

  const submit = () => {
    if (submitted.current) return;
    submitted.current = true;
    if (taxiOn) useRide.getState().rateServer(rating, { tags, tip: tipV });
    useRide.getState().rateTrip(lt.id, tipV);
    toast(
      rating ? 'Thanks for rating ' + (lt.driver || '').split(' ')[0] : 'Trip complete',
      tip ? money(tipV) + ' tip added · 100% goes to your driver' : 'See you next time',
      'favorite',
    );
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/(tabs)');
  };

  const pickStar = (n: number) => {
    setRating(n);
    setTags([]);
  };

  const toggleTag = (l: string) => setTags((x) => (x.includes(l) ? x.filter((y) => y !== l) : [...x, l]));

  const header = (
    <View style={{ paddingTop: top, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'flex-end' }}>
      <IconButton icon="close" label="Close" iconSize={22} onPress={submit} />
    </View>
  );

  const footer = (
    <BottomBar>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T w="b6" s={15} className="text-text-2">
          Total charged
        </T>
        <T w="b6" s={15}>
          {money(lt.price + tipV)}
        </T>
      </View>
      {owes ? (
        <Button title={'Pay ' + money(owes.due) + ' with Click'} onPress={() => void payTrip(owes.id).then((ok) => ok && submit())} />
      ) : (
        <Button title="Done" onPress={submit} />
      )}
      <Press
        onPress={() => router.push({ pathname: '/receipt/[id]', params: { id: lt.id, tip: String(tipV) } })}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel="View receipt"
        style={{ height: 36, alignItems: 'center', justifyContent: 'center' }}>
        <T w="b6" s={14}>
          View receipt
        </T>
      </Press>
    </BottomBar>
  );

  return (
    <Screen header={header} footer={footer} contentStyle={{ paddingTop: 0, paddingHorizontal: 24, paddingBottom: 20 }}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={{ alignItems: 'center', gap: 14 }}>
        <View style={{ width: 88, height: 88 }}>
          <Initials text={lt.dini || 'K'} size={88} fontSize={28} />
          <Animated.View
            style={{
              position: 'absolute',
              right: -2,
              bottom: -2,
              width: 36,
              height: 36,
              borderRadius: 15,
              borderWidth: 3,
              borderColor: c.bg,
              backgroundColor: c.accent,
              alignItems: 'center',
              justifyContent: 'center',
              animationName: kPop,
              animationDuration: 520,
              animationDelay: 380,
              animationTimingFunction: EZ.pop,
              animationFillMode: 'both',
            }}>
            <Icon name="check" size={17} weight={700} color={c.accentInk} />
          </Animated.View>
        </View>
        <T w="b6" s={13} ls={0.04} upper center className="text-text-3">
          {'You’ve arrived · ' + money(lt.price)}
        </T>
        <T w="d8" s={28} lh={1.1} ls={-0.025} center>
          {'How was your trip with ' + driver + '?'}
        </T>
        <T w="b5" s={14} center className="text-text-3">
          {lt.veh + ' · ' + lt.dest}
        </T>
        <RatingStars value={rating} onChange={pickStar} />
        <T w="b6" s={14.5} center>
          {prompt}
        </T>
        {rating > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
            {(rating >= 4 ? COMPLIMENTS : ISSUES).map((l) => (
              <Chip key={l} label={l} on={tags.includes(l)} onPress={() => toggleTag(l)} />
            ))}
          </View>
        ) : null}
        {(
        <View style={{ width: '100%', marginTop: 10, paddingTop: 18, borderTopWidth: 1, borderTopColor: c.line, gap: 12, alignItems: 'center' }}>
          <T w="d7" s={17} center>
            {'Add a tip for ' + driver}
          </T>
          <View style={{ flexDirection: 'row', gap: 8, width: '100%' }}>
            {TIPS.map((t) => (
              <TipButton key={t} label={t ? (taxiOn ? money(t * 1000) : '$' + t) : 'No tip'} on={tip === t} onPress={() => setTip(t)} />
            ))}
          </View>
          <T w="b5" s={12.5} center className="text-text-3">
            100% of your tip goes to your driver
          </T>
        </View>
        )}
      </View>
    </Screen>
  );
}

/** Tip option: 48px, radius 14, 700 15px; selected → --inv. */
function TipButton({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Press
        onPress={onPress}
        haptic="select"
        scale={0.96}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: on }}
        style={{ height: 48, borderRadius: 14, backgroundColor: on ? c.inv : c.surface2, alignItems: 'center', justifyContent: 'center' }}>
        {/* the so'm amounts are long ("5 000 so'm"): about a quarter smaller than the design's 15 so they fit */}
        <T w="b7" s={taxiOn ? 11.5 : 15} color={on ? c.invInk : c.text1} numberOfLines={1}>
          {label}
        </T>
      </Press>
    </View>
  );
}
