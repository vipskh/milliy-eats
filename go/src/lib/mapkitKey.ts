import * as SecureStore from 'expo-secure-store';

/**
 * Two Yandex MapKit keys, both main: each install gets one at random and keeps it (half of the phones on each, each key has its own
 * limit); when Yandex keeps refusing a phone's key (not accepted, or its day's limit used up) the other is taken from the next start. MapKit takes its key once, when it starts, so a key cannot be changed while the
 * app runs: the choice is kept (SecureStore, read at once) and read at the start.
 */
const KEYS = [process.env.EXPO_PUBLIC_YANDEX_MAPKIT_KEY, process.env.EXPO_PUBLIC_YANDEX_MAPKIT_KEY2].filter((k): k is string => !!k);
const FLAG = 'mapkit_key_index';

const chosen = (): number => {
  try {
    const kept = SecureStore.getItem(FLAG);
    if (kept != null) return (Number(kept) || 0) % Math.max(1, KEYS.length);
    // the first start of this install: one of the keys at random, kept, so both keys carry half of the phones (each key has its own limit)
    const pick = KEYS.length > 1 && Math.random() < 0.5 ? 1 : 0;
    SecureStore.setItem(FLAG, String(pick));
    return pick;
  } catch {
    return 0;
  }
};

/** The key MapKit starts with. */
export const mapkitKey = (): string => KEYS[chosen()] ?? '';

let errors = 0;

/** Yandex answered a road request: its status. Three errors in a row (no success between) mean the key is the trouble: the other one next start. */
export function mapkitAnswered(ok: boolean) {
  if (ok) {
    errors = 0;
    return;
  }
  if (++errors < 3 || KEYS.length < 2) return;
  errors = -1_000_000; // once per run
  try {
    SecureStore.setItem(FLAG, String((chosen() + 1) % KEYS.length));
    console.log('mapkit: the key is refused, the other one from the next start');
  } catch {
    // the same key again next time
  }
}
