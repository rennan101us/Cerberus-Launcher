import { useMusicPlayerOverlayStore } from "../../../stores/music-player-overlay.store";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useGamepad } from "../../../hooks";
import { NavigationService } from "../../../services";
import { GamepadAxisDirection, GamepadButtonType } from "../../../types";
import { buildToolbarRing, getNextToolbarId } from "./browser-toolbar-ring";
import { requestCloseBrowserTab } from "./browser-close-confirm";

export type BrowserPageInputMode =
  | "cursor"
  | "directional-focus"
  | "direct-input";

const CURSOR_SPEED_PX_PER_FRAME = 14;
const SCROLL_SPEED_PX_PER_FRAME = 28;
const STICK_DEADZONE = 0.2;
const DIRECT_INPUT_EXIT_HOLD_MS = 600;
const DOUBLE_CLICK_WINDOW_MS = 320;

interface UseBrowserGamepadControllerOptions {
  activeTabId: string | null;
  tabs: Array<{ id: string; url: string }>;
  contentRef: RefObject<HTMLElement | null>;
  showFooter: boolean;
  hasBlockingOverlay: boolean;
  barFocused: boolean;
  setBarFocused: (next: boolean | ((prev: boolean) => boolean)) => void;
  blurUrlInput: () => void;
  isCloudTab: boolean;
  onToggleCloudFullscreen: () => void;
  isChromeHidden: boolean;
  revealChrome: () => void;
}

export function useBrowserGamepadController({
  activeTabId,
  tabs,
  contentRef,
  showFooter,
  hasBlockingOverlay,
  barFocused,
  setBarFocused,
  blurUrlInput,
  isCloudTab,
  onToggleCloudFullscreen,
  isChromeHidden,
  revealChrome,
}: UseBrowserGamepadControllerOptions) {
  const { onButtonPressed, onStickMove, isActiveGamepadEvent, isButtonPressed } = useGamepad();
  const chordConsumed = useRef(false);
  const toolbarFocusRequest = useRef<string | null>(null);
  const selectPressed = isButtonPressed(GamepadButtonType.BACK);
  const startPressed = isButtonPressed(GamepadButtonType.START);
  const [pageInputMode, setPageInputMode] =
    useState<BrowserPageInputMode>("cursor");
  const cursorPosRef = useRef<{ x: number; y: number }>({ x: 480, y: 320 });
  const lastClickTimeRef = useRef(0);
  const autoModeTabIdRef = useRef<string | null>(null);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;

  useEffect(() => {
    if (!activeTab) return;
    if (autoModeTabIdRef.current !== activeTab.id) {
      autoModeTabIdRef.current = activeTab.id;
      setPageInputMode(isCloudTab ? "direct-input" : "cursor");
    }
  }, [activeTab, isCloudTab]);

  useEffect(() => {
    if (!selectPressed && !startPressed) chordConsumed.current = false;
    if (
      !activeTabId ||
      !selectPressed || !startPressed || chordConsumed.current
    ) return;

    chordConsumed.current = true;
    if (hasBlockingOverlay || useMusicPlayerOverlayStore.getState().open) return;
    if (barFocused) {
      blurUrlInput();
      void window.electron?.browser?.activateTab?.(activeTabId, true).then(() => {
        setBarFocused(false);
      });
      return;
    }

    void window.electron?.browser?.focusHostWindow?.().then(() => {
      toolbarFocusRequest.current = activeTabId;
      revealChrome();
      setBarFocused(true);
    });
  }, [
    activeTabId, barFocused, blurUrlInput, hasBlockingOverlay, isCloudTab,
    revealChrome, selectPressed, setBarFocused, startPressed,
  ]);

  useLayoutEffect(() => {
    if (!barFocused || !activeTabId || toolbarFocusRequest.current !== activeTabId) return;
    toolbarFocusRequest.current = null;
    NavigationService.getInstance().setFocus(`bp-browser-tab-${activeTabId}`);
  }, [activeTabId, barFocused]);

  // Hide virtual cursor when not in cursor mode or when toolbar is focused
  useEffect(() => {
    if (!activeTabId) return;
    if (barFocused || pageInputMode !== "cursor") {
      void window.electron?.browser?.sendInputEvent?.({ type: "hideCursor" });
    }
    if (pageInputMode !== "directional-focus") {
      void window.electron?.browser?.sendInputEvent?.({
        type: "clearDirectionalFocus",
      });
    }
  }, [activeTabId, barFocused, pageInputMode]);

  // Left stick cursor + Right stick scroll + Direct-input Menu/Options hold detection
  useEffect(() => {
    if (!activeTabId || hasBlockingOverlay) return;
    let rafId = 0;
    let menuHoldStart: number | null = null;
    let menuHoldFired = false;

    const sendInput = window.electron?.browser?.sendInputEvent;
    if (!sendInput) return;

    const tick = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const pad = Array.from(pads).find((p) => p && p.connected);

      // Direct-input Menu/Options hold-to-exit (button 9 = Start/Menu/Options)
      if (pad && pageInputMode === "direct-input" && !barFocused && !isCloudTab) {
        const menuPressed = Boolean(pad.buttons?.[9]?.pressed);
        if (menuPressed) {
          if (menuHoldStart === null) {
            menuHoldStart = performance.now();
            menuHoldFired = false;
          } else if (
            !menuHoldFired &&
            performance.now() - menuHoldStart >= DIRECT_INPUT_EXIT_HOLD_MS
          ) {
            menuHoldFired = true;
            setPageInputMode("cursor");
          }
        } else if (menuHoldStart !== null) {
          // Short press released before hold threshold -> forward to page
          if (!menuHoldFired) {
            void sendInput({ type: "keyDown", keyCode: "Escape" });
          }
          menuHoldStart = null;
          menuHoldFired = false;
        }
      } else {
        menuHoldStart = null;
        menuHoldFired = false;
      }

      const rect = contentRef.current?.getBoundingClientRect();
      if (
        pad &&
        rect &&
        rect.width > 0 &&
        rect.height > 0 &&
        !barFocused &&
        pageInputMode !== "direct-input"
      ) {
        const viewHeight = Math.max(100, rect.height - (showFooter ? 36 : 0));
        const lx = pad.axes[0] ?? 0;
        const ly = pad.axes[1] ?? 0;
        const rx = pad.axes[2] ?? 0;
        const ry = pad.axes[3] ?? 0;

        if (Math.abs(lx) > STICK_DEADZONE || Math.abs(ly) > STICK_DEADZONE) {
          if (pageInputMode === "directional-focus") {
            setPageInputMode("cursor");
            void sendInput({ type: "clearDirectionalFocus" });
          }
          const speedX =
            Math.sign(lx) *
            Math.pow(Math.abs(lx), 1.4) *
            CURSOR_SPEED_PX_PER_FRAME;
          const speedY =
            Math.sign(ly) *
            Math.pow(Math.abs(ly), 1.4) *
            CURSOR_SPEED_PX_PER_FRAME;
          cursorPosRef.current = {
            x: Math.max(
              2,
              Math.min(rect.width - 2, cursorPosRef.current.x + speedX)
            ),
            y: Math.max(
              2,
              Math.min(viewHeight - 2, cursorPosRef.current.y + speedY)
            ),
          };
          void sendInput({
            type: "mouseMove",
            x: cursorPosRef.current.x,
            y: cursorPosRef.current.y,
          });
        }

        if (Math.abs(rx) > STICK_DEADZONE || Math.abs(ry) > STICK_DEADZONE) {
          void sendInput({
            type: "mouseWheel",
            x: cursorPosRef.current.x,
            y: cursorPosRef.current.y,
            deltaX:
              Math.abs(rx) > STICK_DEADZONE
                ? -rx * SCROLL_SPEED_PX_PER_FRAME
                : 0,
            deltaY:
              Math.abs(ry) > STICK_DEADZONE
                ? -ry * SCROLL_SPEED_PX_PER_FRAME
                : 0,
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    activeTabId,
    barFocused,
    contentRef,
    hasBlockingOverlay,
    isCloudTab,
    pageInputMode,
    showFooter,
  ]);

  // Gamepad buttons for internal browser
  useEffect(() => {
    if (!activeTabId || hasBlockingOverlay) return;
    const sendInput = window.electron?.browser?.sendInputEvent;

    const cycleToolbar = (delta: 1 | -1) => {
      const ring = buildToolbarRing(tabs.map((t) => t.id), isCloudTab);
      const wasHidden = isChromeHidden;
      if (wasHidden) revealChrome();
      const current = barFocused
        ? NavigationService.getInstance().getCurrentFocusId()
        : null;
      setBarFocused(true);
      void window.electron?.browser?.focusHostWindow?.();
      const navigation = NavigationService.getInstance();
      const focusNext = () => {
        let candidate = current;
        for (let index = 0; index < ring.length; index++) {
          candidate = getNextToolbarId(ring, candidate, activeTabId, delta);
          if (candidate && navigation.setFocus(candidate)) return;
        }
      };
      if (wasHidden) requestAnimationFrame(focusNext);
      else focusNext();
    };

    const removeLb = onButtonPressed(GamepadButtonType.LEFT_BUMPER, (ev) => {
      if (isActiveGamepadEvent(ev) && (barFocused || pageInputMode !== "direct-input")) {
        cycleToolbar(-1);
      }
    });
    const removeRb = onButtonPressed(GamepadButtonType.RIGHT_BUMPER, (ev) => {
      if (isActiveGamepadEvent(ev) && (barFocused || pageInputMode !== "direct-input")) {
        cycleToolbar(1);
      }
    });
    const removeHome = onButtonPressed(GamepadButtonType.HOME, (ev) => {
      if (!isActiveGamepadEvent(ev) || !isCloudTab) return;
      onToggleCloudFullscreen();
    });
    const removeR3 = onButtonPressed(
      GamepadButtonType.RIGHT_STICK_PRESS,
      (ev) => {
        if (!isActiveGamepadEvent(ev) || !activeTabId || (isCloudTab && !barFocused)) return;
        void window.electron?.browser?.toggleAdblock?.(activeTabId);
      }
    );
    const removeA = onButtonPressed(GamepadButtonType.BUTTON_A, (ev) => {
      if (
        !isActiveGamepadEvent(ev) ||
        pageInputMode === "direct-input" ||
        barFocused
      ) {
        return;
      }
      if (pageInputMode === "directional-focus") {
        void sendInput?.({ type: "directionalActivate" });
        return;
      }
      const now = performance.now();
      const clickCount =
        now - lastClickTimeRef.current <= DOUBLE_CLICK_WINDOW_MS ? 2 : 1;
      lastClickTimeRef.current = now;
      void sendInput?.({
        type: "mouseClick",
        x: cursorPosRef.current.x,
        y: cursorPosRef.current.y,
        button: "left",
        clickCount,
      });
    });
    const removeX = onButtonPressed(GamepadButtonType.BUTTON_X, (ev) => {
      if (!isActiveGamepadEvent(ev) || (!barFocused && pageInputMode === "direct-input")) {
        return;
      }
      if (barFocused) {
        const focusId = NavigationService.getInstance().getCurrentFocusId();
        if (focusId?.startsWith("bp-browser-tab-")) return; // tab item handles X
      }
      requestCloseBrowserTab(activeTabId);
    });

    const handleDpad = (dir: "up" | "down" | "left" | "right") => {
      if (barFocused) {
        if (isCloudTab && (dir === "left" || dir === "right")) {
          cycleToolbar(dir === "left" ? -1 : 1);
        }
        if (dir === "down" && !isCloudTab) {
          setBarFocused(false);
          blurUrlInput();
        }
        return;
      }
      if (pageInputMode === "direct-input") {
        if (isCloudTab) return;
        const keyMap = {
          up: "Up",
          down: "Down",
          left: "Left",
          right: "Right",
        } as const;
        void sendInput?.({ type: "keyDown", keyCode: keyMap[dir] });
        return;
      }
      if (pageInputMode === "cursor") {
        setPageInputMode("directional-focus");
      }
      void sendInput?.({ type: "directionalMove", direction: dir });
    };

    const removeDpadUp = onButtonPressed(GamepadButtonType.DPAD_UP, (ev) => {
      if (isActiveGamepadEvent(ev)) handleDpad("up");
    });
    const removeDpadDown = onButtonPressed(
      GamepadButtonType.DPAD_DOWN,
      (ev) => {
        if (isActiveGamepadEvent(ev)) handleDpad("down");
      }
    );
    const removeDpadLeft = onButtonPressed(
      GamepadButtonType.DPAD_LEFT,
      (ev) => {
        if (isActiveGamepadEvent(ev)) handleDpad("left");
      }
    );
    const removeDpadRight = onButtonPressed(
      GamepadButtonType.DPAD_RIGHT,
      (ev) => {
        if (isActiveGamepadEvent(ev)) handleDpad("right");
      }
    );

    const removeStickLeft = onStickMove("left", GamepadAxisDirection.LEFT, (ev) => {
      if (isCloudTab && barFocused && isActiveGamepadEvent(ev)) cycleToolbar(-1);
    });
    const removeStickRight = onStickMove("left", GamepadAxisDirection.RIGHT, (ev) => {
      if (isCloudTab && barFocused && isActiveGamepadEvent(ev)) cycleToolbar(1);
    });

    return () => {
      removeStickLeft();
      removeStickRight();
      removeHome();
      removeLb();
      removeRb();
      removeR3();
      removeA();
      removeX();
      removeDpadUp();
      removeDpadDown();
      removeDpadLeft();
      removeDpadRight();
    };
  }, [
    activeTabId,
    barFocused,
    blurUrlInput,
    hasBlockingOverlay,
    isChromeHidden,
    revealChrome,
    isActiveGamepadEvent,
    isCloudTab,
    onButtonPressed,
    onStickMove,
    onToggleCloudFullscreen,
    pageInputMode,
    setBarFocused,
    tabs,
  ]);

  return {
    pageInputMode,
    setPageInputMode,
    cursorPosRef,
  };
}
