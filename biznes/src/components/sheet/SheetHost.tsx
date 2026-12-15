import { useEffect, useState, type ComponentType } from 'react';
import { BackHandler } from 'react-native';

import { closeSheet, useUI, type SheetKey } from '@/store/ui';
import { ActionsSheet, ConfirmSheet } from './AskSheets';
import { Scrim, Sheet } from './Sheet';

/** The sheets Milliy Biznes opens (Milliy's SheetHost, components/sheet/SheetHost.tsx, with this app's sheets). */
const SHEETS: Partial<Record<SheetKey, { C: ComponentType; maxHeight: number; z?: number }>> = {
  confirm: { C: ConfirmSheet, maxHeight: 0.9 },
  actions: { C: ActionsSheet, maxHeight: 0.9 },
};

/**
 * Renders the active bottom sheet over everything. Sheets stay mounted while they animate out, so switching sheets cross-slides
 * like the prototype.
 */
export function SheetHost() {
  const active = useUI((s) => s.sheet);
  const [mounted, setMounted] = useState<SheetKey[]>(active ? [active] : []);
  // Mount a newly opened sheet during render (derived state) so it animates in on the same frame.
  if (active && !mounted.includes(active)) setMounted([...mounted, active]);

  // Android's back button closes the open sheet first
  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeSheet();
      return true;
    });
    return () => sub.remove();
  }, [active]);

  return (
    <>
      <Scrim visible={!!active && !!SHEETS[active]} onPress={closeSheet} />
      {mounted.map((k) => {
        const s = SHEETS[k];
        if (!s) return null;
        const { C, maxHeight, z } = s;
        return (
          <Sheet
            key={k}
            open={active === k}
            maxHeight={maxHeight}
            zIndex={z}
            onExited={() => setMounted((m) => m.filter((x) => x !== k || useUI.getState().sheet === k))}>
            <C />
          </Sheet>
        );
      })}
    </>
  );
}
