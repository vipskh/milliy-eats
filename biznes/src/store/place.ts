import { create } from 'zustand';

/** The place picked on the map screen, handed back to the hall form (which takes it and clears it). */
export const usePlace = create<{
  picked: { lat: number; lng: number } | null;
  pick: (p: { lat: number; lng: number } | null) => void;
}>()((set) => ({
  picked: null,
  pick: (picked) => set({ picked }),
}));
