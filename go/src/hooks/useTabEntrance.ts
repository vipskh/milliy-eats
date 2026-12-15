import { useNavigation } from 'expo-router';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Whether the tab route `name` is the selected tab of the nearest tab navigator.
 * Unlike focus, this stays `true` while a stack screen is pushed on top — the prototype only
 * replays a tab's entrance when the tab itself is (re)selected.
 */
export function useTabSelected(name: string) {
  const navigation = useNavigation();
  const subscribe = useCallback((cb: () => void) => navigation.addListener('state', cb), [navigation]);
  const read = () => {
    const s = navigation.getState();
    return !!s && s.routes[s.index]?.name === name;
  };
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * Entrance flag for content that should animate in whenever `active` becomes true:
 * `false` while inactive (and on the first frame after activation), then `true` one frame later
 * so CSS transitions run from the hidden state. State is only set from callbacks / during render,
 * which keeps it React-Compiler friendly.
 */
export function useEntrance(active: boolean) {
  const [on, setOn] = useState(false);
  if (!active && on) setOn(false);
  useEffect(() => {
    if (!active) return;
    const id = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(id);
  }, [active]);
  return on;
}

/** Entrance flag for a tab screen: replays whenever the tab is (re)selected. */
export function useTabEntrance(name: string) {
  return useEntrance(useTabSelected(name));
}
