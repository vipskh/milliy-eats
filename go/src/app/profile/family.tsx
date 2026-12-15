import { ComingSoon } from '@/components/ui/soon';
import { taxiOn } from '@/services/taxi';
import { View } from 'react-native';

import { FadeUp } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { HeroCard, Initials, UserAvatar } from '@/components/ui/misc';
import { T } from '@/components/ui/text';
import { useAccount } from '@/store/account';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

function FamilyScreenImpl() {
  const { c } = useTheme();
  const fam = useAccount((s) => s.fam);
  const ring = { boxShadow: `0px 0px 0px 3px ${c.inv}` };

  const invite = () => {
    useAccount.getState().inviteFamily({ n: 'Mom', r: 'Adult · pays with your card', ini: 'M' });
    toast('Invite sent', 'Mom can ride on your payment method', 'family_restroom');
  };

  return (
    <Screen header={<ScreenHeader title="Family" />}>
      <HeroCard padding={22} circle={{ right: -50, top: -50, size: 110 }} style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row' }}>
          <UserAvatar size={44} style={ring} />
          <View style={[{ width: 44, height: 44, marginLeft: -10, borderRadius: 22, backgroundColor: '#3A3A3A', alignItems: 'center', justifyContent: 'center' }, ring]}>
            <T w="d7" s={14} color="#FFFFFF">
              LC
            </T>
          </View>
          <View style={[{ width: 44, height: 44, marginLeft: -10, borderRadius: 22, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }, ring]}>
            <Icon name="add" size={20} color={c.accentInk} />
          </View>
        </View>
        <T w="d8" s={24} lh={1.1} ls={-0.02} color={c.invInk} style={{ maxWidth: 240 }}>
          One account for the whole family
        </T>
        <T w="b5" s={13.5} lh={1.45} color={c.invInk} style={{ opacity: 0.75, maxWidth: 260 }}>
          Pay for rides and meals for up to 5 people, with live trip alerts for teens.
        </T>
      </HeroCard>

      <SectionLabel>Members</SectionLabel>
      <ListGroup>
        <ListRow
          leading={<UserAvatar size={42} />}
          title="You"
          sub="Organiser · Visa •••• 4242"
          trailing={
            <View style={{ height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: c.bg, justifyContent: 'center' }}>
              <T w="b7" s={11}>
                Admin
              </T>
            </View>
          }
        />
        {fam.map((f, i) => (
          <FadeUp key={`${f.n}-${i}`} duration={420}>
            <ListRow leading={<Initials text={f.ini} size={42} />} title={f.n} sub={f.r} />
          </FadeUp>
        ))}
        <ListRow
          icon="person_add"
          tileBg={c.inv}
          tileFg={c.invInk}
          title="Invite a family member"
          sub="They’ll get a text to join"
          trailing="none"
          onPress={invite}
        />
      </ListGroup>

      <SectionLabel>Teen safety</SectionLabel>
      <ListGroup>
        <ListRow icon="verified_user" iconFill iconColor={c.ok} title="PIN verification" sub="Always on for teen trips" trailing="none" />
        <ListRow icon="mic" title="Audio recording" sub="Encrypted, only shared if reported" trailing="none" />
        <ListRow icon="star" title="Top-rated drivers" sub="4.85★ and above only" trailing="none" />
      </ListGroup>
    </Screen>
  );
}

export default function FamilyScreen() {
  return taxiOn ? <ComingSoon title="Family" /> : <FamilyScreenImpl />;
}
