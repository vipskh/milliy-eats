import { ComingSoon } from '@/components/ui/soon';
import { taxiOn } from '@/services/taxi';
import { View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { BottomBar, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Button } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { Field } from '@/features/account/ui';
import { useAccount } from '@/store/account';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

function BusinessScreenImpl() {
  const { c } = useTheme();
  const biz = useAccount((s) => s.biz);
  const set = useAccount((s) => s.setBiz);
  const valid = biz.email.includes('@');

  const create = () => {
    if (!valid) {
      toast('Add your work email', 'We’ll send receipts there', 'mail');
      return;
    }
    set({ on: true });
    toast('Business profile ready', 'Switch profiles when you book', 'work');
  };

  return (
    <Screen
      keyboard
      header={<ScreenHeader title="Business" />}
      footer={
        biz.on ? undefined : (
          <BottomBar>
            <Button title="Create business profile" onPress={create} radius={16} fontSize={16.5} dim={!valid} />
          </BottomBar>
        )
      }>
      <View style={{ padding: 22, borderRadius: 26, backgroundColor: c.surface2, gap: 10, overflow: 'hidden' }}>
        <Icon name="work" size={150} weight={300} color={c.lineStrong} style={{ position: 'absolute', right: -24, bottom: -34 }} />
        <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: c.inv, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="work" size={25} fill color={c.accent} />
        </View>
        <T w="d8" s={26} lh={1.05} ls={-0.03} style={{ maxWidth: 250 }}>
          Business profile
        </T>
        <T w="b5" s={13.5} lh={1.5} className="text-text-2" style={{ maxWidth: 260 }}>
          Keep work rides and meals separate and send receipts straight to your expense tool.
        </T>
      </View>

      {biz.on ? (
        <FadeUp duration={420} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 20, backgroundColor: c.accentSoft }}>
          <Icon name="check_circle" size={24} fill color={c.accentText} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T w="b6" s={15}>
              Business profile active
            </T>
            <T w="b5" s={12.5} lh={1.35} className="text-text-3">
              {biz.email}
            </T>
          </View>
        </FadeUp>
      ) : null}

      <SectionLabel>Set up</SectionLabel>
      <ListGroup>
        <Field
          label="Work email"
          value={biz.email}
          onChangeText={(email) => set({ email })}
          placeholder=""
          keyboardType="email-address"
          textContentType="emailAddress"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
        />
        <ListRow icon="credit_card" tileBg="#111111" tileFg="#FFFFFF" title="Mastercard •••• 8810" sub="Business payment method" />
      </ListGroup>

      <SectionLabel>Reports</SectionLabel>
      <ListGroup>
        <ListRow
          icon="receipt_long"
          title="Send to expense tool"
          sub="Concur, Expensify and more"
          trailing={{ toggle: biz.exp }}
          onPress={() => set({ exp: !biz.exp })}
        />
        <ListRow
          icon="summarize"
          title="Weekly travel report"
          sub="Every Monday by email"
          trailing={{ toggle: biz.weekly }}
          onPress={() => set({ weekly: !biz.weekly })}
        />
      </ListGroup>
    </Screen>
  );
}

export default function BusinessScreen() {
  return taxiOn ? <ComingSoon title="Business profile" /> : <BusinessScreenImpl />;
}
