import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { config } from '@/services/config';
import { createJSONStorage, persist } from 'zustand/middleware';

import { AVATARS, MAYA_PHOTO } from '@/data/misc';
import { ini } from '@/lib/format';
import type { AccentName, ThemeName } from '@/theme/tokens';

export type User = {
  first: string;
  last: string;
  email: string;
  /** Display-formatted phone, e.g. "(415) 555-0132". */
  phone: string;
};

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
  /** The language of the texts (Uzbek with the taxi server, English in the offline demo). */
  lang: 'en' | 'uz' | 'ru' | 'qq';
  setLang: (l: 'en' | 'uz' | 'ru' | 'qq') => void;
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
      user: { first: 'Maya', last: 'Chen', email: '', phone: '(415) 555-0132' },
      avatar: -1,
      photoUri: null,
      interests: ['Rides', 'Eats'],
      lang: config.taxiUrl ? 'uz' : 'en',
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
  const isPhoto = avatar < 0;
  return {
    bg: isPhoto ? '#D9D9D9' : AVATARS[avatar],
    uri: isPhoto ? photoUri ?? MAYA_PHOTO : null,
    initials: isPhoto ? '' : ini(`${user.first} ${user.last}`),
  };
}

export const fullName = (u: User) => `${u.first} ${u.last}`.trim();
