import { View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import type { APromo } from '@/data/admin';
import { AButton, AdminStackScreen, AdminTitle, AToggle } from '@/features/admin/ui';
import { adminLive } from '@/services/adminApi';
import { useAdmin } from '@/store/admin';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

const NEW_CAMPAIGN: APromo = { code: 'WEEKEND15', t: '15% off weekend rides', uses: '0', on: true };

/** Milliy Admin · Promotions — campaign switches and "New campaign". */
export default function AdminPromotionsScreen() {
  const { c } = useTheme();
  const promos = useAdmin((s) => s.promos);
  const togglePromo = useAdmin((s) => s.togglePromo);

  const launch = () => {
    useAdmin.getState().launchPromo({ ...NEW_CAMPAIGN });
    if (!adminLive) toast('Campaign launched', 'WEEKEND15 is live', 'campaign');
  };

  return (
    <AdminStackScreen>
      <AdminTitle title="Promotions" lede="Campaigns apply instantly across rides and Eats." />
      <AButton label="New campaign" icon="add" onPress={launch} />
      {promos.map((p, i) => (
        // New campaigns are prepended, so a key counted from the end keeps existing cards stable
        // and only the new one plays the k-up entrance.
        <FadeUp key={promos.length - i} duration={420}>
          <Press
            onPress={() => togglePromo(i)}
            scale={0.98}
            haptic="select"
            accessibilityRole="switch"
            accessibilityState={{ checked: p.on }}
            accessibilityLabel={`${p.code}, ${p.t}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: c.line }}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="sell" size={22} color={c.accentInk} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b7" s={14.5} ls={0.03}>
                {p.code}
              </T>
              <T w="b5" s={12.5} className="text-text-3">
                {p.t + ' · ' + p.uses + ' uses'}
              </T>
            </View>
            <AToggle on={p.on} />
          </Press>
        </FadeUp>
      ))}
    </AdminStackScreen>
  );
}
