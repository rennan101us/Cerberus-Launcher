import { create } from "zustand";

let releaseCooldownTimer: ReturnType<typeof globalThis.setTimeout> | null =
  null;

interface GamepadRemapCaptureState {
  isCapturing: boolean;
  setCapturing: (active: boolean, cooldownMs?: number) => void;
}

export const useGamepadRemapCaptureStore = create<GamepadRemapCaptureState>(
  (set) => ({
    isCapturing: false,
    setCapturing: (active, cooldownMs = 380) => {
      if (releaseCooldownTimer !== null) {
        globalThis.clearTimeout(releaseCooldownTimer);
        releaseCooldownTimer = null;
      }

      if (active) {
        set({ isCapturing: true });
        return;
      }

      if (cooldownMs > 0) {
        releaseCooldownTimer = globalThis.setTimeout(() => {
          releaseCooldownTimer = null;
          set({ isCapturing: false });
        }, cooldownMs);
      } else {
        set({ isCapturing: false });
      }
    },
  })
);
