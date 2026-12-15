import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import type { IconName } from '@/components/ui/icon-glyphs';
import { useApp } from '@/store/app';

type Texts = { en: string; uz: string; ru: string };

/** A tile of the home screen and the Services tab; the taxi server owns the list (admin panel), this is the one used until it answers. */
export type Suggestion = { id: string; kind: 'ride' | 'reserve' | 'courier' | 'class'; class_id: string; icon: IconName; label: Texts; sub: Texts; tag: Texts };

const t = (en: string, uz = en, ru = en): Texts => ({ en, uz, ru });
const none = t('');
const FALLBACK: Suggestion[] = [
  { id: 'ride', kind: 'ride', class_id: '', icon: 'directions_car', label: t('Ride', 'Safar', 'Поездка'), sub: none, tag: none },
  { id: 'reserve', kind: 'reserve', class_id: '', icon: 'event', label: t('Reserve', 'Oldindan', 'Заранее'), sub: none, tag: none },
  { id: 'courier', kind: 'courier', class_id: '', icon: 'package_2', label: t('Courier', 'Kuryer', 'Курьер'), sub: t('Send a parcel', 'Posilka yuborish', 'Отправить посылку'), tag: none },
  { id: 'comfort', kind: 'class', class_id: 'comfort', icon: 'local_taxi', label: t('Komfort', 'Komfort', 'Комфорт'), sub: t('A calm ride', 'Osoyishta safar', 'Спокойная поездка'), tag: none },
  { id: 'green', kind: 'class', class_id: 'green', icon: 'electric_car', label: t('Elektro', 'Elektro', 'Электро'), sub: t('Electric cars', 'Elektromobillar', 'Электромобили'), tag: t('Eco', 'Eko', 'Эко') },
  { id: 'comfort_plus', kind: 'class', class_id: 'comfort_plus', icon: 'local_taxi', label: t('Komfort+', 'Komfort+', 'Комфорт+'), sub: t('Rest on a long trip', 'Uzoq safarda dam oling', 'Отдых в долгой поездке'), tag: none },
  { id: 'black', kind: 'class', class_id: 'black', icon: 'workspace_premium', label: t('Business', 'Business', 'Бизнес'), sub: t('Premium for every day', 'Har kun uchun premium', 'Премиум на каждый день'), tag: none },
  { id: 'premier', kind: 'class', class_id: 'premier', icon: 'workspace_premium', label: t('Premier', 'Premier', 'Премьер'), sub: t('Prestigious cars', 'Nufuzli avtomobillar', 'Престижные автомобили'), tag: none },
];

/**
 * The server's list is kept on the phone: the next start shows the last one at once, not FALLBACK for a moment before the server
 * answers (an admin's change, a tag taken off, showed and went away).
 */
const KEY = 'milliy.suggestions';
type S = { list: Suggestion[]; set: (l: Suggestion[]) => void };
export const useSuggestionStore = create<S>()((set) => ({
  list: FALLBACK,
  set: (list) => {
    if (!list.length) return;
    set({ list });
    AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
  },
}));
AsyncStorage.getItem(KEY)
  .then((raw) => {
    const kept = raw ? (JSON.parse(raw) as Suggestion[]) : null;
    // the server's answer may already be in: it wins
    if (Array.isArray(kept) && kept.length && useSuggestionStore.getState().list === FALLBACK) useSuggestionStore.setState({ list: kept });
  })
  .catch(() => {});

/** The tiles with their texts in the chosen language (Karakalpak reads as Uzbek until it has its own). */
export function useSuggestions() {
  const list = useSuggestionStore((s) => s.list);
  const lang = useApp((s) => s.lang);
  const k = lang === 'ru' ? 'ru' : lang === 'en' ? 'en' : 'uz';
  return list.map((s) => ({ ...s, name: s.label[k], note: s.sub[k], mark: s.tag[k] }));
}
