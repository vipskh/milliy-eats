import { create } from 'zustand';

import type { IconName } from '@/components/ui/icon-glyphs';

/**
 * Every bottom sheet in the app. Sheets are global (rendered by <SheetHost/> at the root)
 * so any screen can open one, exactly like the prototype's single `sheet` state.
 */
export type SheetKey =
  | 'pay'
  | 'schedule'
  | 'promo'
  | 'safety'
  | 'share'
  | 'cancel'
  | 'addCard'
  | 'item'
  | 'efilter'
  | 'stripe'
  | 'vehicle'
  | 'confirm'
  | 'actions';

/** "Are you sure?" (the confirm sheet, built like Milliy's Delete account / Cancel ride). */
export type Ask = {
  icon: IconName;
  title: string;
  sub?: string;
  /** The button that does it (red when `danger`) and the one that keeps things as they are. */
  ok: string;
  keep: string;
  danger?: boolean;
  onOk: () => void | Promise<void>;
};
/** A short list of what can be done with something (the actions sheet: a title, then rows). */
export type Actions = {
  icon: IconName;
  title: string;
  sub: string;
  rows: { icon: IconName; label: string; danger?: boolean; onPress: () => void }[];
};

export type Toast = { id: number; title: string; sub: string; icon: IconName };

type UIState = {
  sheet: SheetKey | null;
  openSheet: (k: SheetKey) => void;
  closeSheet: () => void;
  ask: Ask | null;
  actions: Actions | null;
  toast: Toast | null;
  showToast: (title: string, sub?: string, icon?: IconName) => void;
  hideToast: () => void;
};

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useUI = create<UIState>()((set) => ({
  sheet: null,
  openSheet: (sheet) => set({ sheet }),
  closeSheet: () => set({ sheet: null }),
  ask: null,
  actions: null,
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
/** Opens the confirm sheet; `onOk` runs when its button is pressed (the sheet closes after it). */
export const confirmSheet = (a: Ask) => useUI.setState({ ask: a, sheet: 'confirm' });
/** Opens the actions sheet; a row closes it, then does its thing. */
export const actionsSheet = (a: Actions) => useUI.setState({ actions: a, sheet: 'actions' });
