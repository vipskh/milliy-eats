import { useRouter } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { tr } from '@/i18n';
import { Icon } from '@/components/ui/icon';
import { PageTitle, Screen, ScreenHeader } from '@/components/ui/layout';
import { ListGroup, ListRow, SectionLabel } from '@/components/ui/list';
import { MiniRouteMap } from '@/components/ui/misc';
import { Press } from '@/components/ui/press';
import { font, T } from '@/components/ui/text';
import { HELP_TOPICS } from '@/data/misc';
import { AssistantMark } from '@/features/assistant/ui';
import { useRide } from '@/store/ride';
import { useTheme } from '@/theme/ThemeProvider';

/** What each help topic asks Milliy Assistant. */
const TOPIC_QUESTIONS: Record<string, string> = {
  'Trip issues and refunds': 'I have a problem with a trip charge. What can I do?',
  'Account and payment': 'How do payments and Milliy Cash work?',
  'Safety and security': 'What safety features does Milliy have?',
  'A guide to Milliy': 'What can I do with Milliy?',
  Accessibility: 'What accessibility options does Milliy have?',
};

export default function HelpScreen() {
  const router = useRouter();
  const { c, dark } = useTheme();
  const last = useRide((s) => s.trips[0]);
  const [q, setQ] = useState('');
  const ask = (question?: string) => router.push({ pathname: '/assistant', params: { from: 'help', ...(question ? { q: question } : {}) } });

  return (
    <Screen header={<ScreenHeader title="Help" />} keyboard>
      <PageTitle title="How can we help?" />

      <Press
        onPress={() => ask()}
        scale={0.98}
        accessibilityRole="button"
        accessibilityLabel="Ask Milliy Assistant"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: c.inv }}>
        <AssistantMark size={46} tone="accent" />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T w="b7" s={15.5} color={c.invInk}>
            Ask Milliy Assistant
          </T>
          <T w="b5" s={12.5} lh={1.35} color={c.invInk} style={{ opacity: 0.7 }}>
            Instant answers about your trips, orders and account
          </T>
        </View>
        <Icon name="arrow_forward" size={20} color={dark ? c.invInk : c.accent} />
      </Press>

      <View style={{ justifyContent: 'center' }}>
        <TextInput
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => {
            if (!q.trim()) return;
            ask(q.trim());
            setQ('');
          }}
          placeholder={tr('Search help or ask a question')}
          placeholderTextColor={c.text3}
          selectionColor={c.text1}
          cursorColor={c.text1}
          returnKeyType="search"
          accessibilityLabel="Search help or ask a question"
          maxFontSizeMultiplier={1.3}
          style={[
            font('b5', 15),
            { height: 54, borderRadius: 27, backgroundColor: c.surface2, paddingLeft: 48, paddingRight: 16, paddingVertical: 0, color: c.text1 },
          ]}
        />
        <View pointerEvents="none" style={{ position: 'absolute', left: 16 }}>
          <Icon name="search" size={22} color={c.text3} />
        </View>
      </View>

      {last ? (
        <>
          <SectionLabel>Recent trip</SectionLabel>
          <Press
            onPress={() => router.push({ pathname: '/trip/[id]', params: { id: last.id } })}
            scale={0.98}
            accessibilityRole="button"
            accessibilityLabel={`Recent trip to ${last.dest}, ${last.date} ${last.time}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 22, backgroundColor: c.surface2 }}>
            <MiniRouteMap size={64} radius={16} routeWidth={3.5} ends={false} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="b6" s={15} numberOfLines={1}>
                {last.dest}
              </T>
              <T w="b5" s={12.5} lh={1.35} className="text-text-3">
                {last.date} · {last.time}
              </T>
            </View>
            <Icon name="chevron_right" size={20} color={c.text3} />
          </Press>
        </>
      ) : null}

      <SectionLabel>Browse topics</SectionLabel>
      <ListGroup>
        {HELP_TOPICS.map(([icon, l]) => (
          <ListRow key={l} icon={icon} title={l} onPress={() => ask(TOPIC_QUESTIONS[l] ?? l)} />
        ))}
      </ListGroup>

      <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: c.inv }}>
        <View style={{ width: 46, height: 46, borderRadius: 15, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="support_agent" size={24} color={c.accentInk} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T w="b7" s={15} color={c.invInk}>
            Still need help?
          </T>
          <T w="b5" s={12.5} color={c.invInk} style={{ opacity: 0.7 }}>
            Milliy Assistant answers right away
          </T>
        </View>
        <Press
          onPress={() => ask()}
          scale={0.95}
          accessibilityRole="button"
          accessibilityLabel="Chat with support"
          style={{ height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          <T w="b7" s={13.5}>
            Chat
          </T>
        </Press>
      </View>
    </Screen>
  );
}
