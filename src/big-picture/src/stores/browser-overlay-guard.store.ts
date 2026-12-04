import { useEffect } from "react";
import { create } from "zustand";

interface BrowserOverlayGuardState {
  activeOverlayIds: Set<string>;
  isBrowserActive: boolean;
  isBrowserToolbarFocused: boolean;
  isCloudTab: boolean;
  acquire: (id: string) => void;
  release: (id: string) => void;
  setBrowserInputState: (state: {
    isBrowserActive: boolean;
    isBrowserToolbarFocused: boolean;
    isCloudTab: boolean;
  }) => void;
}

function syncBrowserOverlayVisibility(count: number) {
  try {
    void globalThis.window?.electron?.browser?.setOverlayHidden?.(count > 0);
  } catch {
    // Ignore when browser API is unavailable
  }
}

export const useBrowserOverlayGuardStore = create<BrowserOverlayGuardState>()(
  (set, get) => ({
    activeOverlayIds: new Set<string>(),
    isBrowserActive: false,
    isBrowserToolbarFocused: false,
    isCloudTab: false,
    acquire: (id: string) => {
      const current = get().activeOverlayIds;
      if (current.has(id)) return;
      const next = new Set(current);
      next.add(id);
      set({ activeOverlayIds: next });
      syncBrowserOverlayVisibility(next.size);
    },
    release: (id: string) => {
      const current = get().activeOverlayIds;
      if (!current.has(id)) return;
      const next = new Set(current);
      next.delete(id);
      set({ activeOverlayIds: next });
      syncBrowserOverlayVisibility(next.size);
    },
    setBrowserInputState: ({ isBrowserActive, isBrowserToolbarFocused, isCloudTab }) => {
      const prev = get();
      if (
        prev.isBrowserActive === isBrowserActive &&
        prev.isBrowserToolbarFocused === isBrowserToolbarFocused &&
        prev.isCloudTab === isCloudTab
      ) {
        return;
      }
      set({ isBrowserActive, isBrowserToolbarFocused, isCloudTab });
    },
  })
);

export function useBrowserOverlayGuard(isActive: boolean, id: string) {
  const acquire = useBrowserOverlayGuardStore((s) => s.acquire);
  const release = useBrowserOverlayGuardStore((s) => s.release);

  useEffect(() => {
    if (!isActive) {
      release(id);
      return;
    }

    acquire(id);
    return () => {
      release(id);
    };
  }, [acquire, id, isActive, release]);
}
