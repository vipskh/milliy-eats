import { useApp } from '@/store/app';

type Texts = { en: string; uz: string; ru: string };
type Lists = { en: string[]; uz: string[]; ru: string[] };

/** What the taxi server says about a class (admin panel): a description, what is included, example models. */
export type ClassInfo = { desc?: Texts; includes?: Lists; examples?: string[]; bags?: number };

export const CLASS_INFO: Record<string, ClassInfo> = {};
/** The cancellation terms of the server: the fee (so'm) and the free minutes after a driver has accepted. */
export const TERMS = { cancelFee: 0, cancelFreeS: 120 };

/** The language key of the texts the server keeps (Karakalpak reads as Uzbek until it has its own). */
export function useLangKey(): 'en' | 'uz' | 'ru' {
  const lang = useApp((s) => s.lang);
  return lang === 'ru' ? 'ru' : lang === 'en' ? 'en' : 'uz';
}

/** A text in the chosen language, for the words the screens write themselves. */
export function useL() {
  const k = useLangKey();
  return (en: string, uz: string, ru: string) => (k === 'ru' ? ru : k === 'uz' ? uz : en);
}

/** What a passenger can ask of the driver (the server's list, so the texts are the server's). */
export type OrderOption = { id: string; kind: 'extra' | 'special'; label: Texts; /** Only these classes offer it. */ only?: string[] };
export const ORDER_OPTIONS: OrderOption[] = [
  { id: 'pets', kind: 'extra', label: { en: 'With a pet', uz: 'Jonivor bilan', ru: 'С питомцем' } },
  { id: 'own_door', kind: 'extra', only: ['black', 'premier'], label: { en: 'I open the door myself', uz: 'Eshikni o‘zim ochaman', ru: 'Дверь открою сам' } },
  { id: 'find_help', kind: 'special', label: { en: 'Help me find the car', uz: 'Mashina topishda yordam bering', ru: 'Помогите найти машину' } },
  { id: 'text_only', kind: 'special', label: { en: 'I communicate by text', uz: 'Matn orqali muloqot qilaman', ru: 'Общаюсь текстом' } },
  { id: 'hear_only', kind: 'special', label: { en: 'I cannot speak, but I can hear you', uz: 'Gapirmayman, ammo sizni eshitaman', ru: 'Не говорю, но слышу вас' } },
  { id: 'wheelchair', kind: 'special', label: { en: 'I am in a wheelchair', uz: 'Nogironlar aravachasidaman', ru: 'Я на инвалидной коляске' } },
];
