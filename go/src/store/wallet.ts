import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { BONUS_PROMO, MILLIY_CASH, PAYS, PROMOS, type PayMethod, type PayTest, type Promo } from '@/data/payments';
import { taxi, taxiOn } from '@/services/taxi';

type WalletState = {
  pays: PayMethod[];
  /** Selected/default payment method id. */
  pay: string;
  promos: Promo[];
  /** Selected promo code (null → none). */
  promo: string | null;
  /** Apply Milliy Cash first. */
  useCash: boolean;
  milliyCash: number;
  setPay: (id: string) => void;
  setPromo: (code: string | null) => void;
  toggleCash: () => void;
  /** Adds a card before the Milliy Cash / Cash rows and selects it. */
  addCard: (c: { t: string; s: string; test?: PayTest }) => string;
  /** Adds (or re-selects) a wallet method such as Google Pay or Pay in 4. */
  addMethod: (m: PayMethod, position?: 'first' | 'last') => void;
  /** Returns an error message, or null on success (the taxi server checks the code, so it may take a moment). */
  applyCode: (code: string, fare?: number) => string | null | Promise<string | null>;
  topUp: (amount: number) => void;
  /** The wallet balance the taxi server reports (so'm). */
  setBalance: (n: number) => void;
  /** Laym (the taxi bonus): the balance, whether the next trip uses it, and the server's rules (% back, % of a trip it may pay). */
  laym: number;
  /** A finished card trip not paid yet (a new order waits for it). */
  unpaid: { id: number; due: number } | null;
  /** End of the Milliy Pass membership (unix seconds; 0 = none). Only members collect laym. */
  passUntil: number;
  useLaym: boolean;
  laymPct: number;
  laymMaxPct: number;
  setLaym: (n: number) => void;
  toggleLaym: () => void;
  setLaymRules: (pct: number, maxPct: number) => void;
};

/**
 * The wallet. In the taxi the last known wallet and laym balances are kept on the phone, so they show at once when the app opens;
 * the server's figures replace them a moment later (services/sync loadWallet).
 */
export const useWallet = create<WalletState>()(
  persist(
  (set, get) => ({
  // the taxi takes cash only for now (paying the driver's card waits for the Click deal; Click is for Milliy Pass)
  pays: taxiOn ? PAYS.filter((p) => p.id === 'cash').map((p) =>
        // "by card": paid on Click's page when the trip ends (the wallet holds laym only)
        p.id === 'kcash' ? { ...p, t: 'Card', s: '', icon: 'credit_card' as const, brand: { mark: 'CLICK', bg: '#00A0E3', fg: '#FFFFFF' } } : p,
      ) : PAYS,
  pay: taxiOn ? 'cash' : 'visa',
  promos: taxiOn ? [] : PROMOS,
  promo: taxiOn ? null : 'FALL20',
  useCash: false,
  milliyCash: taxiOn ? 0 : MILLIY_CASH,
  setPay: (pay) => set({ pay }),
  setPromo: (promo) => set({ promo }),
  toggleCash: () => set((s) => ({ useCash: !s.useCash })),
  addCard: (c) => {
    const id = 'c' + Date.now();
    set((s) => ({
      pays: [...s.pays.slice(0, 3), { id, icon: 'credit_card', test: 'ok', ...c }, ...s.pays.slice(3)],
      pay: id,
    }));
    return id;
  },
  addMethod: (m, position = 'last') =>
    set((s) => {
      if (s.pays.some((x) => x.id === m.id)) return { pay: m.id };
      const pays = position === 'first' ? [...s.pays.slice(0, 1), m, ...s.pays.slice(1)] : [...s.pays, m];
      return { pays, pay: m.id };
    }),
  applyCode: (raw, fare) => {
    const code = raw.trim().toUpperCase();
    if (!code) return 'Enter a code first';
    if (taxiOn) {
      return taxi
        .checkPromo(code, fare ?? 0)
        .then((r) => {
          const p: Promo = { code: r.code, t: r.title || r.code, s: r.min_fare ? 'From ' + r.min_fare + ' so‘m' : '', pct: r.pct ? r.pct / 100 : undefined, cap: r.cap || undefined, off: r.amount_off || undefined };
          set((s) => ({ promos: s.promos.some((x) => x.code === p.code) ? s.promos : [p, ...s.promos], promo: p.code }));
          return null;
        })
        .catch((e) => (e instanceof Error ? e.message : 'The code could not be checked'));
    }
    if (code !== BONUS_PROMO.code) return 'That code isn’t valid or has expired';
    if (!get().promos.some((p) => p.code === code)) set((s) => ({ promos: [BONUS_PROMO, ...s.promos] }));
    set({ promo: code });
    return null;
  },
  topUp: (amount) => set((s) => ({ milliyCash: s.milliyCash + amount })),
  setBalance: (milliyCash) => set({ milliyCash }),
  laym: 0,
  unpaid: null,
  passUntil: 0,
  useLaym: false,
  laymPct: 10,
  laymMaxPct: 99,
  setLaym: (laym) => set({ laym }),
  toggleLaym: () => set((s) => ({ useLaym: !s.useLaym })),
  setLaymRules: (laymPct, laymMaxPct) => set({ laymPct, laymMaxPct }),
}),
    {
      name: 'milliy.wallet',
      storage: createJSONStorage(() => AsyncStorage),
      // only the balances, and only in the taxi (Milliy's demo starts from its own figures)
      partialize: (st) => (taxiOn ? { laym: st.laym, passUntil: st.passUntil } : {}),
    },
  ),
);

export const selectedPay = (s: WalletState) => s.pays.find((p) => p.id === s.pay) ?? s.pays[0];
export const selectedPromo = (s: WalletState) => s.promos.find((p) => p.code === s.promo) ?? null;

/** Laym is used and earned only on a trip paid by card (the wallet, topped up by card, for now). */
/** Whether Lime can pay part of the trip: in the taxi any trip (cash too: the driver takes less, the platform makes it up to him). */
export const paysByCard = (s: WalletState) => taxiOn || s.pay === 'kcash';
/** What laym takes off a trip of this price (0 when it is off, or the trip is not paid by card). */
export const laymOff = (s: WalletState, total: number) => (taxiOn && s.useLaym && paysByCard(s) ? Math.max(0, Math.min(s.laym, Math.floor((total * s.laymMaxPct) / 100))) : 0);
