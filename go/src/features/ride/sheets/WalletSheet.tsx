import { SheetBody, SheetFooter } from '@/components/sheet/Sheet';
import { WalletBody } from '@/features/account/WalletBody';
import { closeSheet } from '@/store/ui';
import { RideSheetHeader, SheetCTA } from './SheetParts';

/** The Wallet as a sheet (Milliy's sheet parts around the Wallet screen's content): what the laym on the home screen opens. */
export default function WalletSheet() {
  return (
    <>
      <RideSheetHeader icon="account_balance_wallet" title="Wallet" sub="Hamyon and laym" />
      <SheetBody>
        <WalletBody inSheet />
      </SheetBody>
      <SheetFooter>
        <SheetCTA title="Done" onPress={closeSheet} />
      </SheetFooter>
    </>
  );
}
