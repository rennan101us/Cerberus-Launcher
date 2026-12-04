import { create } from "zustand";

export interface BigPictureNxBuildJob {
  objectId: string;
  gameTitle: string;
  phase: string;
  step?: string;
  stageName?: string;
  fraction?: number;
  error?: string;
}

interface BigPictureNxBuildState {
  activeJob: BigPictureNxBuildJob | null;
  setActiveJob: (job: BigPictureNxBuildJob | null) => void;
}

export const useBigPictureNxBuildStore = create<BigPictureNxBuildState>(
  (set) => ({
    activeJob: null,
    setActiveJob: (activeJob) => set({ activeJob }),
  })
);

let nxBuildStoreInitialized = false;

export function initializeBigPictureNxBuildStore() {
  if (nxBuildStoreInitialized) return;
  if (typeof globalThis.window === "undefined") return;
  if (!globalThis.window.electron?.onNxBuildProgress) return;

  nxBuildStoreInitialized = true;

  globalThis.window.electron.onNxBuildProgress((ev) => {
    const store = useBigPictureNxBuildStore.getState();
    if (
      ev.phase === "done" ||
      ev.phase === "error" ||
      ev.phase === "cancelled"
    ) {
      store.setActiveJob(null);
    } else {
      store.setActiveJob(ev);
    }
  });
}
