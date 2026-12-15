import { useEffect } from 'react';
import { View } from 'react-native';

import { SheetBody } from '@/components/sheet/Sheet';
import { Button } from '@/components/ui/press';
import { InboxList } from '@/features/account/InboxList';
import { loadInbox } from '@/services/sync';
import { taxiOn } from '@/services/taxi';
import { unreadCount, useAccount } from '@/store/account';
import { RideSheetHeader, useSheetEndPad } from './SheetParts';

/** The home's Messages (the bell on the map): the Inbox in a Milliy sheet, the same rows as the Messages screen. */
export default function InboxSheet() {
  const unread = useAccount(unreadCount);
  const endPad = useSheetEndPad();
  useEffect(() => {
    if (taxiOn) void loadInbox();
  }, []);
  return (
    <>
      <RideSheetHeader icon="notifications" title="Messages" sub={unread ? unread + ' unread' : 'All caught up'} />
      <SheetBody style={{ paddingHorizontal: 16, gap: 8, paddingBottom: endPad }}>
        <InboxList />
        {unread ? (
          <View style={{ paddingTop: 6 }}>
            <Button title="Mark all read" variant="secondary" icon="done_all" onPress={() => useAccount.getState().readAll()} />
          </View>
        ) : null}
      </SheetBody>
    </>
  );
}
