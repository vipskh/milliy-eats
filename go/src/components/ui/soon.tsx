import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { T } from '@/components/ui/text';
import { useTheme } from '@/theme/ThemeProvider';

/** A section that is not ready yet (Family, Business profile, Milliy Pass): kept in the lists, says it is coming. */
export function ComingSoon({ title }: { title: string }) {
  const { c } = useTheme();
  return (
    <Screen header={<ScreenHeader title={title} />}>
      <View style={{ alignItems: 'center', gap: 14, paddingTop: 70, paddingHorizontal: 24 }}>
        <View style={{ width: 84, height: 84, borderRadius: 28, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="hourglass_top" size={42} fill color={c.accentText} />
        </View>
        <T w="d8" s={28} lh={1.05} ls={-0.03} center>
          Coming soon
        </T>
        <T w="b5" s={14.5} lh={1.5} className="text-text-3" center>
          We are working on it. It will appear here soon.
        </T>
      </View>
    </Screen>
  );
}
