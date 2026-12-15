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

/** What a driver works in: a taxi, deliveries, cargo (several can be picked; each is applied for and approved on its own). */
export type WorkKind = 'taxi' | 'delivery' | 'cargo';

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
  lang: 'uz' | 'ru' | 'en' | 'qq';
  prefs: Prefs;
  setPref: (k: keyof Prefs, on: boolean) => void;
  /** The zoom the driver chose for the map while driving (pinching it); kept for the next trips and the next start. */
  navZoom: number;
  setNavZoom: (z: number) => void;
  setLang: (l: 'uz' | 'ru' | 'en' | 'qq') => void;
  setTheme: (t: ThemeName | null) => void;
  setAccent: (a: AccentName) => void;
  setUser: (u: Partial<User>) => void;
  setAvatar: (i: number) => void;
  setPhoto: (uri: string | null) => void;
  toggleInterest: (l: string) => void;
  kinds: WorkKind[];
  toggleKind: (k: WorkKind) => void;
  completeOnboarding: () => void;
  signOut: () => void;
};

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      theme: null,
      accent: 'lime',
      signedIn: false,
      user: { first: 'Maya', last: 'Chen', email: '', phone: '(415) 555-0132' },
      avatar: 0,
      photoUri: null,
      interests: ['Rides', 'Eats'],
      lang: 'uz',
      kinds: [],
      toggleKind: (k) => set((s) => ({ kinds: s.kinds.includes(k) ? s.kinds.filter((x) => x !== k) : [...s.kinds, k] })),
      prefs: { autoArrive: true, buzzOffer: true, buzzChat: true },
      setPref: (k, on) => set((s) => ({ prefs: { ...s.prefs, [k]: on } })),
      navZoom: 17.6,
      setNavZoom: (navZoom) => set({ navZoom: Math.min(19.5, Math.max(13, navZoom)) }),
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
      name: 'milliy.app',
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
