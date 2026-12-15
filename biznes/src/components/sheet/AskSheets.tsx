import { useState } from 'react';
import { View } from 'react-native';

import { PulseRing } from '@/components/motion';
import { Icon } from '@/components/ui/icon';
import { ListGroup, ListRow } from '@/components/ui/list';
import { Press } from '@/components/ui/press';
import { T } from '@/components/ui/text';
import { closeSheet, useUI } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { SheetBody, SheetFooter, SheetIn } from './Sheet';
import { RideSheetHandle, RideSheetHeader, SheetCTA } from './SheetParts';

/**
 * "Are you sure?" — Milliy's Delete account sheet (features/account/sheets/DeleteAccountSheet.tsx) with its words given by the screen:
 * the pulse ring around the icon, the title, the text, then "keep" (the CTA) and the button that does it (red when it deletes).
 */
export function ConfirmSheet() {
  const { c } = useTheme();
  const a = useUI((s) => s.ask);
  const [busy, setBusy] = useState(false);
  if (!a) return null;
  const soft = a.danger ? c.errSoft : c.surface2;
  const ink = a.danger ? c.err : c.text1;

  const go = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await a.onOk();
    } finally {
      setBusy(false);
      closeSheet();
    }
  };

  return (
    <>
      <RideSheetHandle />
      <SheetBody>
        <SheetIn delay={60} style={{ alignItems: 'center', gap: 12, paddingTop: 14 }}>
          <View style={{ width: 76, height: 76 }}>
            <PulseRing duration={2400} style={{ left: 0, top: 0, width: 76, height: 76, borderRadius: 38, backgroundColor: soft }} />
            <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: soft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={a.icon} size={36} fill color={ink} />
            </View>
          </View>
          <T w="d8" s={26} lh={1.08} ls={-0.025} center>
            {a.title}
          </T>
          {a.sub ? (
            <T w="b5" s={14.5} lh={1.5} className="text-text-2" center style={{ maxWidth: 300 }}>
              {a.sub}
            </T>
          ) : null}
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title={a.keep} onPress={closeSheet} />
        <Press
          onPress={() => void go()}
          scale={0.98}
          haptic="medium"
          accessibilityRole="button"
          accessibilityLabel={a.ok}
          style={{ height: 52, borderRadius: 16, backgroundColor: soft, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
          <T w="b7" s={15.5} color={ink}>
            {a.ok}
          </T>
        </Press>
      </SheetFooter>
    </>
  );
}

/** What can be done with a section (rename, move, delete): Milliy's sheet header, then the rows as a list group. */
export function ActionsSheet() {
  const { c } = useTheme();
  const a = useUI((s) => s.actions);
  if (!a) return null;
  return (
    <>
      <RideSheetHeader icon={a.icon} tone="surface" title={a.title} sub={a.sub} />
      <SheetBody style={{ paddingBottom: 30 }}>
        <SheetIn delay={80}>
          <ListGroup>
            {a.rows.map((r) => (
              <ListRow
                key={r.label}
                icon={r.icon}
                iconColor={r.danger ? c.err : undefined}
                title={
                  <T w="b6" s={15} color={r.danger ? c.err : undefined}>
                    {r.label}
                  </T>
                }
                trailing="none"
                minHeight={56}
                onPress={() => {
                  closeSheet();
                  r.onPress();
                }}
              />
            ))}
          </ListGroup>
        </SheetIn>
      </SheetBody>
    </>
  );
}
