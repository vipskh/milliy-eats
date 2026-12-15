import { create } from 'zustand';

import type { IconName } from '@/components/ui/icon-glyphs';

/**
 * Every bottom sheet in the app. Sheets are global (rendered by <SheetHost/> at the root)
 * so any screen can open one, exactly like the prototype's single `sheet` state.
 */
export type SheetKey =
  | 'eatsRate'
  | 'pay'
  | 'schedule'
  | 'promo'
  | 'wallet'
  | 'safety'
  | 'share'
  | 'cancel'
  | 'deleteAccount'
  | 'addCard'
  | 'item'
  | 'efilter'
  | 'stripe'
  | 'vehicle'
  | 'search'
  | 'parcel'
  | 'orderNote'
  | 'forOther'
  | 'special'
  | 'hallRequest'
  | 'studioRequest'
  | 'hallDate'
  | 'hallGuests'
  | 'hallDistrict'
  | 'inbox'
  | 'ridecheck';

export type Toast = { id: number; title: string; sub: string; icon: IconName };

type UIState = {
  sheet: SheetKey | null;
  openSheet: (k: SheetKey) => void;
  closeSheet: () => void;
  toast: Toast | null;
  showToast: (title: string, sub?: string, icon?: IconName) => void;
  hideToast: () => void;
};

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useUI = create<UIState>()((set) => ({
  sheet: null,
  openSheet: (sheet) => set({ sheet }),
  closeSheet: () => set({ sheet: null }),
  toast: null,
  showToast: (title, sub = '', icon = 'check_circle') => {
    clearTimeout(toastTimer);
    set({ toast: { id: Date.now(), title, sub, icon } });
    toastTimer = setTimeout(() => set({ toast: null }), 2600);
  },
  hideToast: () => set({ toast: null }),
}));

/** Imperative helpers for use outside React render. */
export const toast = (title: string, sub?: string, icon?: IconName) => useUI.getState().showToast(title, sub, icon);
export const openSheet = (k: SheetKey) => useUI.getState().openSheet(k);
export const closeSheet = () => useUI.getState().closeSheet();
