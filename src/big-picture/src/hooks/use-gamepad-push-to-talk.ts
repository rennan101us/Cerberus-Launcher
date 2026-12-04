import { useEffect, useRef } from "react";
import { GamepadService } from "../services";

function parseGamepadButtonIndex(hotkey?: string): number | null {
  if (!hotkey) return null;
  const match = /^Gamepad:Button(\d+)$/i.exec(hotkey.trim());
  if (!match) return null;
  const idx = Number.parseInt(match[1]!, 10);
  return Number.isFinite(idx) ? idx : null;
}

export function useGamepadPushToTalk() {
  const buttonIndexRef = useRef<number | null>(null);
  const enabledRef = useRef<boolean>(true);
  const lastTriggerAtRef = useRef<number>(0);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const cfg = await globalThis.window.electron?.getAgentConfig?.();
        if (!mounted || !cfg) return;
        enabledRef.current = cfg.globalHotkeyEnabled !== false;
        buttonIndexRef.current = parseGamepadButtonIndex(cfg.gamepadHotkey);
      } catch {
        // Ignore
      }
    };

    void load();

    const unsubConfig = globalThis.window.electron?.onAgentConfigUpdated?.(
      (cfg) => {
        if (!cfg) return;
        enabledRef.current = cfg.globalHotkeyEnabled !== false;
        buttonIndexRef.current = parseGamepadButtonIndex(cfg.gamepadHotkey);
      }
    );

    const gamepadService = GamepadService.getInstance();
    const unsubAny = gamepadService.onAnyButtonPress(() => {
      if (!enabledRef.current) return;
      const targetIdx = buttonIndexRef.current;
      if (targetIdx === null) return;
      const pads = navigator.getGamepads?.() ?? [];
      const pressed = Array.from(pads).some(
        (pad) => pad?.connected && Boolean(pad.buttons[targetIdx]?.pressed)
      );
      if (!pressed) return;

      const now = Date.now();
      if (now - lastTriggerAtRef.current < 350) return;
      lastTriggerAtRef.current = now;

      const electronAny = globalThis.window.electron as unknown as {
        triggerAgentWakeShortcut?: () => Promise<void>;
      };
      void electronAny?.triggerAgentWakeShortcut?.();
    });

    return () => {
      mounted = false;
      unsubConfig?.();
      unsubAny?.();
    };
  }, []);
}
