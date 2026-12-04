import { create } from "zustand";

interface MusicPlayerOverlayState {
  open: boolean;
  onReturn: (() => void) | undefined;
  show: (onReturn?: () => void) => void;
  close: () => void;
}

export const useMusicPlayerOverlayStore = create<MusicPlayerOverlayState>(
  (set, get) => ({
    open: false,
    onReturn: undefined,
    show: (onReturn) => set({ open: true, onReturn }),
    close: () => {
      const { onReturn } = get();
      set({ open: false, onReturn: undefined });
      if (onReturn) requestAnimationFrame(onReturn);
    },
  })
);
