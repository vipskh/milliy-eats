import { useRouter } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { tr } from '@/i18n';
import { FadeUp } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { Initials } from '@/components/ui/misc';
import { IconButton } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { taxiOn } from '@/services/taxi';
import { ini } from '@/lib/format';
import { useAccount } from '@/store/account';
import { useWallet } from '@/store/wallet';
import { toast } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

export default function TrustedContactsScreen() {
  const { c } = useTheme();
  const trusted = useAccount((s) => s.trusted);
  const router = useRouter();
  const live = useAccount((s) => s.prefs.live);
  // the taxi: the server texts the first two; sending them every trip automatically is Milliy Pass's
  const passOn = useWallet((s) => s.passUntil * 1000 > Date.now());
  const max = taxiOn ? 2 : 5;

  const [form, setForm] = useState(false);
  const [nm, setNm] = useState('');
  const [ph, setPh] = useState('+998 ');

  const add = () => {
    if (!taxiOn) {
      useAccount.getState().addTrusted({ n: 'Jordan Diaz', r: 'Friend', p: '+1 (510) 555-0143' });
      toast('Contact added', 'Jordan Diaz will get trip updates', 'person_add');
      return;
    }
    if (trusted.length >= max) {
      toast('Up to 2 contacts', 'Remove one to add another', 'group');
      return;
    }
    if (!form) {
      setForm(true);
      return;
    }
    if (nm.trim().length < 2 || ph.replace(/\D/g, '').length < 9) {
      toast('Ism va raqamni kiriting', 'Raqam +998 bilan boshlansin', 'person_add');
      return;
    }
    useAccount.getState().addTrusted({ n: nm.trim(), r: 'Contact', p: ph.trim() });
    toast('Contact added', nm.trim() + ' will get trip updates', 'person_add');
    setForm(false);
    setNm('');
    setPh('+998 ');
  };

  return (
    <Screen header={<ScreenHeader title="Safety" />}>
      <View style={{ padding: 20, borderRadius: 24, backgroundColor: c.surface2, gap: 8, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -18, top: -18, width: 120, height: 120, borderRadius: 60, backgroundColor: c.accentSoft }} />
        <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="shield_person" size={26} fill color={c.accentInk} />
        </View>
        <T w="d8" s={26} lh={1.05} ls={-0.03}>
          Trusted contacts
        </T>
        <T w="b5" s={13.5} lh={1.5} className="text-text-2">
          {taxiOn
            ? 'Up to 2 people get an SMS with a live link of your trip.'
            : 'Share trip status with up to 5 people. They don’t need the app to follow along.'}
        </T>
      </View>

      <SectionLabel>Your contacts</SectionLabel>
      <ListGroup>
        {trusted.map((t, i) => (
          <FadeUp key={`${t.n}-${i}`} duration={420}>
            <ListRow
              leading={<Initials text={ini(t.n)} size={42} />}
              title={t.n}
              sub={`${t.r} · ${t.p}`}
              trailing={
                <IconButton
                  icon="close"
                  label={`Remove ${t.n}`}
                  variant="bg"
                  size={36}
                  iconSize={18}
                  onPress={() => useAccount.getState().removeTrusted(i)}
                />
              }
            />
          </FadeUp>
        ))}
        <ListRow
          icon="person_add"
          tileBg={c.inv}
          tileFg={c.invInk}
          title={form ? 'Save the contact' : 'Add a contact'}
          sub={form ? 'Name and phone number below' : taxiOn ? 'Name and phone number' : 'From your phone contacts'}
          trailing="none"
          onPress={add}
        />
      </ListGroup>

      {form ? (
        <View style={{ gap: 8 }}>
          <TextInput value={nm} onChangeText={setNm} placeholder={tr('Name')} placeholderTextColor={c.text3} accessibilityLabel="Name" style={[font('b6', 15), { height: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: c.surface2, color: c.text1 }]} />
          <TextInput value={ph} onChangeText={setPh} placeholder="+998 90 123 45 67" placeholderTextColor={c.text3} keyboardType="phone-pad" accessibilityLabel="Phone" style={[font('b6', 15), { height: 48, borderRadius: 14, paddingHorizontal: 14, backgroundColor: c.surface2, color: c.text1 }]} />
        </View>
      ) : null}

      <SectionLabel>Sharing</SectionLabel>
      <ListGroup>
        <ListRow
          icon="share_location"
          title="Auto-share every trip"
          sub={taxiOn ? (passOn ? 'An SMS when your trip starts' : 'With Milliy Pass: an SMS when your trip starts') : 'Contacts get a live link when you start a ride'}
          trailing={{ toggle: taxiOn ? live && passOn : live }}
          onPress={() => {
            if (taxiOn && !passOn) {
              toast('Milliy Pass', 'Auto-share comes with Milliy Pass', 'workspace_premium');
              router.push('/pass');
              return;
            }
            useAccount.getState().togglePref('live');
          }}
        />
      </ListGroup>

      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 16, borderRadius: 22, backgroundColor: c.errSoft }}>
        <Icon name="emergency" size={22} fill color={c.err} />
        <View style={{ flex: 1, gap: 3 }}>
          <T w="b7" s={14.5}>
            {taxiOn ? 'In an emergency' : 'Emergency contact · Leo Chen'}
          </T>
          <T w="b5" s={13} lh={1.45} className="text-text-2">
            {taxiOn
              ? 'Emergency calls 112 and texts your contacts where you are.'
              : 'Notified automatically if you use Emergency assistance during a trip.'}
          </T>
        </View>
      </View>
    </Screen>
  );
}
