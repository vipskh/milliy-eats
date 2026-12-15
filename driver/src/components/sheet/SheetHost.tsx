import { useEffect, useState, type ComponentType } from 'react';
import { BackHandler } from 'react-native';

import { PhotoSourceSheet, PickSheet } from '@/features/apply/sheets';
import { closeSheet, useUI, type SheetKey } from '@/store/ui';
import { Scrim, Sheet } from './Sheet';

/** Sheet registry (Milliy's SheetHost): component + panel options (max-height fraction / z-index from the design). */
const SHEETS: Record<SheetKey, { C: ComponentType; maxHeight: number; z?: number; radius?: number; stayOnKeyboard?: boolean }> = {
  pick: { C: PickSheet, maxHeight: 0.9 },
  photoSource: { C: PhotoSourceSheet, maxHeight: 0.9 },
};

/**
 * Renders the active bottom sheet over everything. Sheets stay mounted while they animate
 * out, so switching sheets cross-slides like the prototype.
 */
export function SheetHost() {
  const active = useUI((s) => s.sheet);
  const [mounted, setMounted] = useState<SheetKey[]>(active ? [active] : []);
  // Mount a newly opened sheet during render (derived state) so it animates in on the same frame.
  if (active && !mounted.includes(active)) setMounted([...mounted, active]);

  // Android's back button closes the open sheet first (it used to close the screen under it and leave the sheet open)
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
      <Scrim visible={!!active} onPress={closeSheet} />
      {mounted.map((k) => {
        const { C, maxHeight, z, radius, stayOnKeyboard } = SHEETS[k];
        return (
          <Sheet
            key={k}
            open={active === k}
            maxHeight={maxHeight}
            zIndex={z}
            radius={radius}
            stayOnKeyboard={stayOnKeyboard}
            onExited={() => setMounted((m) => m.filter((x) => x !== k || useUI.getState().sheet === k))}>
            <C />
          </Sheet>
        );
      })}
    </>
  );
}
