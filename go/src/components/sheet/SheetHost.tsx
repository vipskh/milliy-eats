import { useEffect, useState, type ComponentType } from 'react';
import { BackHandler } from 'react-native';

import AddCardSheet from '@/features/account/sheets/AddCardSheet';
import EatsFilterSheet from '@/features/eats/sheets/EatsFilterSheet';
import EatsRateSheet from '@/features/eats/sheets/EatsRateSheet';
import ItemSheet from '@/features/eats/sheets/ItemSheet';
import StripeSheet from '@/features/eats/sheets/StripeSheet';
import CancelSheet from '@/features/ride/sheets/CancelSheet';
import DeleteAccountSheet from '@/features/account/sheets/DeleteAccountSheet';
import PaySheet from '@/features/ride/sheets/PaySheet';
import PromoSheet from '@/features/ride/sheets/PromoSheet';
import WalletSheet from '@/features/ride/sheets/WalletSheet';
import SafetySheet from '@/features/ride/sheets/SafetySheet';
import RideCheckSheet from '@/features/ride/sheets/RideCheckSheet';
import { ForOtherSheet, NoteSheet, SpecialSheet } from '@/features/ride/sheets/OrderSheets';
import { HallDistrictSheet, HallGuestsSheet } from '@/features/ride/sheets/HallFilterSheets';
import HallDateSheet from '@/features/ride/sheets/HallDateSheet';
import InboxSheet from '@/features/ride/sheets/InboxSheet';
import HallRequestSheet from '@/features/ride/sheets/HallRequestSheet';
import StudioRequestSheet from '@/features/ride/sheets/StudioRequestSheet';
import ParcelSheet from '@/features/ride/sheets/ParcelSheet';
import SearchSheet from '@/features/ride/sheets/SearchSheet';
import ScheduleSheet from '@/features/ride/sheets/ScheduleSheet';
import ShareSheet from '@/features/ride/sheets/ShareSheet';
import VehicleSheet from '@/features/ride/sheets/VehicleSheet';
import { closeSheet, useUI, type SheetKey } from '@/store/ui';
import { Scrim, Sheet } from './Sheet';

/** Sheet registry: component + panel options (max-height fraction / z-index from the design). */
const SHEETS: Record<SheetKey, { C: ComponentType; maxHeight: number; z?: number; radius?: number; stayOnKeyboard?: boolean }> = {
  pay: { C: PaySheet, maxHeight: 0.9 },
  schedule: { C: ScheduleSheet, maxHeight: 0.92 },
  promo: { C: PromoSheet, maxHeight: 0.9 },
  wallet: { C: WalletSheet, maxHeight: 0.9 },
  safety: { C: SafetySheet, maxHeight: 0.9 },
  ridecheck: { C: RideCheckSheet, maxHeight: 0.9, z: 72 },
  share: { C: ShareSheet, maxHeight: 0.9 },
  cancel: { C: CancelSheet, maxHeight: 0.9 },
  deleteAccount: { C: DeleteAccountSheet, maxHeight: 0.9 },
  addCard: { C: AddCardSheet, maxHeight: 0.94 },
  stripe: { C: StripeSheet, maxHeight: 0.94, z: 72 },
  vehicle: { C: VehicleSheet, maxHeight: 0.93, z: 72 },
  search: { C: SearchSheet, maxHeight: 0.94, stayOnKeyboard: true },
  parcel: { C: ParcelSheet, maxHeight: 0.9 },
  hallRequest: { C: HallRequestSheet, maxHeight: 0.9, z: 72 },
  studioRequest: { C: StudioRequestSheet, maxHeight: 0.9, z: 72 },
  hallDate: { C: HallDateSheet, maxHeight: 0.92 },
  hallGuests: { C: HallGuestsSheet, maxHeight: 0.9 },
  hallDistrict: { C: HallDistrictSheet, maxHeight: 0.9 },
  inbox: { C: InboxSheet, maxHeight: 0.9 },
  orderNote: { C: NoteSheet, maxHeight: 0.9, z: 72 },
  forOther: { C: ForOtherSheet, maxHeight: 0.9, z: 72 },
  special: { C: SpecialSheet, maxHeight: 0.9, z: 72 },
  item: { C: ItemSheet, maxHeight: 0.93, radius: 30 },
  efilter: { C: EatsFilterSheet, maxHeight: 0.9, radius: 30 },
  eatsRate: { C: EatsRateSheet, maxHeight: 0.9 },
};

/**
 * Renders the active bottom sheet over everything. Sheets stay mounted while they animate
 * out, so switching sheets (e.g. Pay → Add card) cross-slides like the prototype.
 */
export function SheetHost() {
  const active = useUI((s) => s.sheet);
  const [mounted, setMounted] = useState<SheetKey[]>(active ? [active] : []);
  // Mount a newly opened sheet during render (derived state) so it animates in on the same frame.
  if (active && !mounted.includes(active)) setMounted([...mounted, active]);

  // Android's back button closes the open sheet first (it used to close the screen under it and leave the sheet open)
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeSheet();
      return true;
    });
    return () => sub.remove();
  }, [active]);

  return (
    <>
      <Scrim visible={!!active} onPress={closeSheet} />
      {mounted.map((k) => {
        const { C, maxHeight, z, radius, stayOnKeyboard } = SHEETS[k];
        return (
          <Sheet
            key={k}
            open={active === k}
            maxHeight={maxHeight}
            zIndex={z}
            radius={radius}
            stayOnKeyboard={stayOnKeyboard}
            onExited={() => setMounted((m) => m.filter((x) => x !== k || useUI.getState().sheet === k))}>
            <C />
          </Sheet>
        );
      })}
    </>
  );
}
