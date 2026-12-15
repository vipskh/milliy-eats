import { ScrollView, View } from 'react-native';
import { openSheet } from '@/store/ui';

import { FadeUp } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Button, Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { PICKUP } from '@/data/places';
import { useRide } from '@/store/ride';
import { useTheme } from '@/theme/ThemeProvider';
import { PhaseTitle } from '../parts';

/** Ride sheet · pickup: confirm the pickup spot (pin bobbing on the map). */
export function PickupPhase() {
  const { c } = useTheme();
  const pickup = useRide((s) => s.pickup);
  return (
    <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
      <FadeUp duration={480} style={{ flex: 1, gap: 12, paddingHorizontal: 20, paddingBottom: 22 }}>
        <PhaseTitle title="Confirm pickup spot" sub="Move the map to set the pin where the driver meets you" />
        <Press
          onPress={() => openSheet('search')}
          scale={0.98}
          accessibilityRole="button"
          accessibilityLabel={`Pickup at ${PICKUP.short}. Edit`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surface2 }}>
          <Icon name="location_on" size={24} fill />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T w="b7" s={16} numberOfLines={1}>
              {pickup.text || PICKUP.short}
            </T>
            <T w="b5" s={13} className="text-text-3" numberOfLines={1}>
              {pickup.addr || PICKUP.hint}
            </T>
          </View>
          <T w="b6" s={13}>
            Edit
          </T>
        </Press>
        <Button title="Confirm pickup" onPress={() => useRide.getState().confirmPickup()} />
      </FadeUp>
    </ScrollView>
  );
}
