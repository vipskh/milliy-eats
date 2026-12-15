import { Screen, ScreenHeader } from '@/components/ui/layout';
import { WalletBody } from '@/features/account/WalletBody';

/** Milliy's Wallet screen (its content is shared with the wallet sheet the home screen's laym opens). */
export default function WalletScreen() {
  return (
    <Screen header={<ScreenHeader title="Wallet" />}>
      <WalletBody />
    </Screen>
  );
}
