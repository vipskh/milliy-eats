import * as ImagePicker from 'expo-image-picker';
import { create } from 'zustand';

import type { IconName } from '@/components/ui/icon-glyphs';
import { tr } from '@/lib/i18n';
import { taxi, TaxiError, type AppCar, type ApplicationView } from '@/services/taxi';
import { useApp } from './app';
import { openSheet, toast } from './ui';

/** One row of the pick sheet: a label, a line under it, and a colour dot (the car colours). */
export type PickOption = { id: string; label: string; sub?: string; dot?: string };
type Pick = { icon: IconName; title: string; sub: string; options: PickOption[]; value: string | null; onPick: (id: string) => void };

type ApplyState = {
  view: ApplicationView | null;
  loading: boolean;
  /** the part whose photo is going up (its row shows a spinner) */
  uploading: string | null;
  /** what the pick sheet shows (Milliy's PaySheet rows) */
  pick: Pick | null;
  /** the part the photo-source sheet is for */
  photoFor: { part: string; label: string } | null;
  load: () => Promise<void>;
  save: (b: { full_name?: string; license_date?: string; car?: Partial<AppCar>; kinds?: string[] }) => Promise<boolean>;
  submit: () => Promise<boolean>;
  openPick: (p: Pick) => void;
  askPhoto: (part: string, label: string) => void;
  takePhoto: (from: 'camera' | 'library') => Promise<void>;
};

const t = (k: Parameters<typeof tr>[1]) => tr(useApp.getState().lang, k);
const failed = (e: unknown) => toast(e instanceof TaxiError && e.code !== 'network' ? e.message : t('networkErr'), undefined, 'error');

/** The application the driver fills in (name, licence date, car, kinds, photos), kept on the server as it is filled. */
export const useApply = create<ApplyState>()((set, get) => ({
  view: null,
  loading: false,
  uploading: null,
  pick: null,
  photoFor: null,

  load: async () => {
    set({ loading: true });
    try {
      set({ view: await taxi.application() });
    } catch (e) {
      failed(e);
    } finally {
      set({ loading: false });
    }
  },
  save: async (b) => {
    try {
      set({ view: await taxi.applicationSave(b) });
      return true;
    } catch (e) {
      failed(e);
      return false;
    }
  },
  submit: async () => {
    try {
      set({ view: await taxi.applicationSubmit() });
      toast(t('kSent'), t('apWaitSub'), 'check_circle');
      return true;
    } catch (e) {
      failed(e);
      return false;
    }
  },
  openPick: (p) => {
    set({ pick: p });
    openSheet('pick');
  },
  askPhoto: (part, label) => {
    set({ photoFor: { part, label } });
    openSheet('photoSource');
  },
  /** The camera or the gallery, then straight to the server (a photo is a little smaller than the phone's own). */
  takePhoto: async (from) => {
    const f = get().photoFor;
    if (!f) return;
    try {
      if (from === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return toast(t('apNoCamera'), undefined, 'photo_camera');
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsEditing: false };
      const res = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      const uri = res.canceled ? null : res.assets[0]?.uri;
      if (!uri) return;
      set({ uploading: f.part });
      set({ view: await taxi.docUpload(f.part, uri) });
      toast(t('apPhotoSent'), f.label, 'check_circle');
    } catch (e) {
      failed(e);
    } finally {
      set({ uploading: null });
    }
  },
}));
