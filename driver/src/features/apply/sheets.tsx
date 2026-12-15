import { View } from 'react-native';

import { SheetBody, SheetFooter, SheetIn } from '@/components/sheet/Sheet';
import { RideSheetHeader, SheetCTA } from '@/components/sheet/SheetParts';
import { Radio } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { ListGroup, ListRow } from '@/components/ui/list';
import { useT } from '@/lib/i18n';
import { useApply } from '@/store/apply';
import { closeSheet } from '@/store/ui';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Pick one (a make, a model, a year, a colour): Milliy's "Pay with" sheet (PaySheet) as it is: the header, the rows with a radio, Done.
 * A tap picks and closes.
 */
export function PickSheet() {
  const { c } = useTheme();
  const t = useT();
  const p = useApply((s) => s.pick);
  if (!p) return null;
  return (
    <>
      <RideSheetHeader icon={p.icon} tone="surface" title={p.title} sub={p.sub} />
      <SheetBody>
        <SheetIn delay={90}>
          <ListGroup>
            {p.options.map((o) => (
              <ListRow
                key={o.id}
                leading={
                  o.dot ? (
                    <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: o.dot, borderWidth: 1, borderColor: c.lineStrong }} />
                  ) : undefined
                }
                title={o.label}
                sub={o.sub}
                minHeight={56}
                trailing={<Radio on={o.id === p.value} size={24} />}
                onPress={() => {
                  p.onPick(o.id);
                  closeSheet();
                }}
              />
            ))}
          </ListGroup>
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title={t('done')} onPress={closeSheet} />
      </SheetFooter>
    </>
  );
}

/** A photo of a document: the camera or the gallery (the same Milliy sheet rows). */
export function PhotoSourceSheet() {
  const t = useT();
  const f = useApply((s) => s.photoFor);
  const go = (from: 'camera' | 'library') => {
    closeSheet();
    void useApply.getState().takePhoto(from);
  };
  return (
    <>
      <RideSheetHeader icon="photo_camera" tone="surface" title={f?.label ?? ''} sub={t('apPhotoHint')} />
      <SheetBody>
        <SheetIn delay={90}>
          <ListGroup>
            <ListRow leading={<Icon name="photo_camera" size={22} />} title={t('apCamera')} sub={t('apCameraSub')} minHeight={62} onPress={() => go('camera')} />
            <ListRow leading={<Icon name="image" size={22} />} title={t('apGallery')} sub={t('apGallerySub')} minHeight={62} onPress={() => go('library')} />
          </ListGroup>
        </SheetIn>
      </SheetBody>
      <SheetFooter>
        <SheetCTA title={t('cancel')} onPress={closeSheet} />
      </SheetFooter>
    </>
  );
}
