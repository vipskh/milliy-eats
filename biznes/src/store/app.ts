import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { AVATARS, MAYA_PHOTO } from '@/data/misc';
import { ini } from '@/lib/format';
import type { AccentName, ThemeName } from '@/theme/tokens';

/** The switches of the settings screen. */
export type Prefs = { autoArrive: boolean; buzzOffer: boolean; buzzChat: boolean };

export type User = {
  first: string;
  last: string;
  email: string;
  /** Display-formatted phone, e.g. "(415) 555-0132". */
  phone: string;
};

/** What the owner runs: a wedding hall or a studio (chosen after signing in; the app speaks of it). */
export type BizType = 'hall' | 'studio' | 'restaurant';

type AppState = {
  /** null → follow the OS appearance. */
  theme: ThemeName | null;
  accent: AccentName;
  /** True once onboarding (splash → location access) is complete. */
  signedIn: boolean;
  user: User;
  /** -1 → photo, 0..5 → colour avatar. */
  avatar: number;
  /** Local file URI of a picked profile photo (falls back to the demo photo). */
  photoUri: string | null;
  interests: string[];
  /** The driver app's language. */
  lang: 'uz' | 'ru' | 'en';
  biz: BizType | null;
  setBiz: (b: BizType) => void;
  prefs: Prefs;
  setPref: (k: keyof Prefs, on: boolean) => void;
  setLang: (l: 'uz' | 'ru' | 'en') => void;
  setTheme: (t: ThemeName | null) => void;
  setAccent: (a: AccentName) => void;
  setUser: (u: Partial<User>) => void;
  setAvatar: (i: number) => void;
  setPhoto: (uri: string | null) => void;
  toggleInterest: (l: string) => void;
  completeOnboarding: () => void;
  signOut: () => void;
};

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      theme: null,
      accent: 'lime',
      signedIn: false,
      user: { first: '', last: '', email: '', phone: '' },
      avatar: 0,
      photoUri: null,
      interests: ['Rides', 'Eats'],
      lang: 'uz',
      biz: null,
      setBiz: (biz) => set({ biz }),
      prefs: { autoArrive: true, buzzOffer: true, buzzChat: true },
      setPref: (k, on) => set((s) => ({ prefs: { ...s.prefs, [k]: on } })),
      setLang: (lang) => set({ lang }),
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
      setUser: (u) => set((s) => ({ user: { ...s.user, ...u } })),
      setAvatar: (avatar) => set({ avatar }),
      setPhoto: (photoUri) => set({ photoUri, avatar: -1 }),
      toggleInterest: (l) =>
        set((s) => ({ interests: s.interests.includes(l) ? s.interests.filter((x) => x !== l) : [...s.interests, l] })),
      completeOnboarding: () => set({ signedIn: true }),
      signOut: () => set({ signedIn: false }),
    }),
    {
      name: 'milliy.owner.app',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
    },
  ),
);

/** Avatar presentation shared by every avatar in the app (`av` in the prototype). */
export function useAvatar() {
  const avatar = useApp((s) => s.avatar);
  const photoUri = useApp((s) => s.photoUri);
  const user = useApp((s) => s.user);
  const isPhoto = avatar < 0 && !!photoUri;
  return {
    bg: isPhoto ? '#D9D9D9' : AVATARS[Math.max(0, avatar)],
    uri: isPhoto ? photoUri : null,
    initials: isPhoto ? '' : ini(`${user.first} ${user.last}`),
  };
}

export const fullName = (u: User) => `${u.first} ${u.last}`.trim();
