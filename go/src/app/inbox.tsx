import { useEffect } from 'react';
import { Screen, ScreenHeader } from '@/components/ui/layout';
import { IconButton } from '@/components/ui/press';
import { InboxList } from '@/features/account/InboxList';
import { taxiOn } from '@/services/taxi';
import { loadInbox } from '@/services/sync';
import { useAccount } from '@/store/account';

export default function InboxScreen() {
  useEffect(() => {
    if (taxiOn) void loadInbox();
  }, []);

  return (
    <Screen
      header={
        <ScreenHeader
          title="Messages"
          right={<IconButton icon="done_all" label="Mark all read" iconSize={21} onPress={() => useAccount.getState().readAll()} />}
        />
      }
      contentStyle={{ paddingHorizontal: 16, gap: 8 }}>
      <InboxList />
    </Screen>
  );
}
