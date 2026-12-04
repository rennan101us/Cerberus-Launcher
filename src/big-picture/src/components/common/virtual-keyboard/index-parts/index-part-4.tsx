import { AnimatePresence, motion } from "framer-motion";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../button";
import { GridFocusGroup } from "../../grid-focus-group";
import { NavigationLayer } from "../../navigation-layer";
import { FocusRegionContext } from "../../../context";
import { IS_BROWSER } from "../../../../constants";
import { isPhysicalKeyboardFocus } from "../../../../helpers/physical-keyboard-focus";
import { GamepadService } from "../../../../services";
import { useGamepad, useNavigationActions, useUserPreferences } from "../../../../hooks";
import { useNavigationStore, useInputModeStore, useVirtualKeyboardStore } from "../../../../stores";
import { useBrowserOverlayGuard } from "../../../../stores/browser-overlay-guard.store";
import { GamepadButtonType } from "../../../../types";
import "../styles.scss";
import { VIRTUAL_KEYBOARD_FALLBACK_DOCK_HEIGHT, VIRTUAL_KEYBOARD_LEFT_SIDE_ANCHOR, VIRTUAL_KEYBOARD_DISMISS_EVENT, VIRTUAL_KEYBOARD_BACKSPACE_KEY_ID, ALPHABETIC_KEY_LAYOUT, SYMBOLS_KEY_LAYOUT, findLayoutKeyById, getKeyPosition, VIRTUAL_KEYBOARD_TOGGLE_LAYER_KEY_ID, getKeyId, VIRTUAL_KEYBOARD_SUBMIT_ON_ENTER_ANCHOR, VIRTUAL_KEYBOARD_ENTER_KEY_ID, VIRTUAL_KEYBOARD_MAX_WIDTH, VIRTUAL_KEYBOARD_HORIZONTAL_GUTTER, VIRTUAL_KEYBOARD_SETTLE_DELAY_MS, findClosestLayoutKeyByPosition, VIRTUAL_KEYBOARD_LAYER_ID, VIRTUAL_KEYBOARD_REGION_ID, VIRTUAL_KEYBOARD_FIRST_KEY_ID, VIRTUAL_KEYBOARD_COLUMNS, getKeyStyle, getKeyShortcutLabel } from "./index-part-1";
import { focusEditableTarget, isEditableTarget, isPhysicalTypingEvent, isTargetBehindKeyboardArea, scrollTargetAboveKeyboard, getVirtualKeyboardNavigationOverrides } from "./index-part-2";
import { replaceInputSelection, restoreInputSelectionAfterRender, insertContentEditableText, backspaceInput, backspaceContentEditable, clearInput, clearContentEditable, moveInputCursor, moveContentEditableCursor, useAcceleratedHoldAction, VirtualKeyboardScreenActions } from "./index-part-3";
import type { EditableTarget, VirtualKeyboardLayer, VirtualKeyboardLayoutMode, VirtualKeyboardKeyPosition, VirtualKeyboardKey } from "./index-part-1";

export function VirtualKeyboardProvider() {
  const [target, setTarget] = useState<EditableTarget | null>(null);
  useBrowserOverlayGuard(target !== null, "virtual-keyboard");
  const [isShiftActive, setIsShiftActive] = useState(false);
  const [layer, setLayer] = useState<VirtualKeyboardLayer>("alphabetic");
  const [layoutMode, setLayoutMode] =
    useState<VirtualKeyboardLayoutMode>("floating");
  const [sideInset, setSideInset] = useState<number | null>(null);
  const lastDockHeightRef = useRef(VIRTUAL_KEYBOARD_FALLBACK_DOCK_HEIGHT);
  const sideAnchor =
    target?.closest<HTMLElement>(VIRTUAL_KEYBOARD_LEFT_SIDE_ANCHOR) ?? null;
  const [pulsingKeyId, setPulsingKeyId] = useState<string | null>(null);
  const userPreferences = useUserPreferences();
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const { setFocus } = useNavigationActions();
  const setVirtualKeyboardTarget = useVirtualKeyboardStore(
    (state) => state.setTarget
  );
  const setOpenVirtualKeyboard = useVirtualKeyboardStore(
    (state) => state.setOpenKeyboard
  );
  const setCloseVirtualKeyboard = useVirtualKeyboardStore(
    (state) => state.setCloseKeyboard
  );
  const { isButtonPressed, onButtonPressed, isActiveGamepadEvent } =
    useGamepad();
  const suppressedTargetRef = useRef<EditableTarget | null>(null);
  const activeTargetRef = useRef<EditableTarget | null>(null);
  const shouldRestoreNavigationFocusOnUnmountRef = useRef(true);
  const pulseFrameRef = useRef<number | null>(null);
  const focusOutFrameRef = useRef<number | null>(null);
  const pendingLayerFocusPositionRef =
    useRef<VirtualKeyboardKeyPosition | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const keyboardRef = useRef<HTMLDivElement | null>(null);
  const isOpen = Boolean(target);
  const isVirtualKeyboardEnabled =
    userPreferences?.bigPictureVirtualKeyboardEnabled ?? true;
  const shouldRestoreNavigationFocusOnUnmount = useCallback(
    () => shouldRestoreNavigationFocusOnUnmountRef.current,
    []
  );

  const closeKeyboard = useCallback(
    (restoreFocus = true, refocusTarget = restoreFocus) => {
      const currentTarget = target;
      shouldRestoreNavigationFocusOnUnmountRef.current = restoreFocus;

      if (focusOutFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(focusOutFrameRef.current);
        focusOutFrameRef.current = null;
      }

      if (restoreFocus && currentTarget) {
        suppressedTargetRef.current = currentTarget;
      }

      if (restoreFocus && !refocusTarget && currentTarget) {
        currentTarget.blur();
      }

      if (!restoreFocus && currentTarget) {
        suppressedTargetRef.current = currentTarget;
        currentTarget.blur();
        globalThis.window.dispatchEvent(
          new CustomEvent(VIRTUAL_KEYBOARD_DISMISS_EVENT, {
            detail: { target: currentTarget },
          })
        );
      }

      setTarget(null);
      activeTargetRef.current = null;
      setVirtualKeyboardTarget(null);
      setIsShiftActive(false);
      setLayer("alphabetic");
      setLayoutMode("floating");
      setPulsingKeyId(null);

      if (pulseFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(pulseFrameRef.current);
        pulseFrameRef.current = null;
      }

      if (restoreFocus && refocusTarget && currentTarget) {
        globalThis.requestAnimationFrame(() => {
          if (!globalThis.document.contains(currentTarget)) return;

          focusEditableTarget(currentTarget);
        });
      }
    },
    [setVirtualKeyboardTarget, target]
  );

  useEffect(() => {
    if (isVirtualKeyboardEnabled) return;
    if (!target && useVirtualKeyboardStore.getState().target === null) return;

    closeKeyboard(false);
  }, [closeKeyboard, isVirtualKeyboardEnabled, target]);

  useEffect(() => {
    setCloseVirtualKeyboard(({ restoreFocus = true } = {}) => {
      closeKeyboard(restoreFocus);
    });

    return () => {
      setCloseVirtualKeyboard(null);
    };
  }, [closeKeyboard, setCloseVirtualKeyboard]);

  const pulseKey = useCallback((keyId: string) => {
    if (pulseFrameRef.current !== null) {
      globalThis.cancelAnimationFrame(pulseFrameRef.current);
    }

    setPulsingKeyId(null);
    pulseFrameRef.current = globalThis.requestAnimationFrame(() => {
      setPulsingKeyId(keyId);
      pulseFrameRef.current = null;
    });
  }, []);

  const insertText = useCallback(
    (text: string) => {
      if (!target || !globalThis.document.contains(target)) {
        closeKeyboard(false);
        return;
      }

      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        focusEditableTarget(target);
        const nextCursor = replaceInputSelection(target, text);
        restoreInputSelectionAfterRender(target, nextCursor);
      } else {
        insertContentEditableText(target, text);
      }

      setIsShiftActive(false);
      focusEditableTarget(target);
    },
    [closeKeyboard, target]
  );

  const backspace = useCallback(() => {
    if (!target || !globalThis.document.contains(target)) {
      closeKeyboard(false);
      return;
    }

    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    ) {
      focusEditableTarget(target);
      const nextCursor = backspaceInput(target);
      restoreInputSelectionAfterRender(target, nextCursor);
    } else {
      backspaceContentEditable(target);
    }

    focusEditableTarget(target);
  }, [closeKeyboard, target]);

  const hotkeyBackspace = useCallback(() => {
    pulseKey(VIRTUAL_KEYBOARD_BACKSPACE_KEY_ID);
    backspace();
  }, [backspace, pulseKey]);

  const toggleLayer = useCallback(() => {
    const activeLayout =
      layer === "alphabetic" ? ALPHABETIC_KEY_LAYOUT : SYMBOLS_KEY_LAYOUT;
    const activeKey = findLayoutKeyById(activeLayout, currentFocusId);

    pendingLayerFocusPositionRef.current = activeKey
      ? getKeyPosition(activeKey)
      : getKeyPosition(
          findLayoutKeyById(
            activeLayout,
            VIRTUAL_KEYBOARD_TOGGLE_LAYER_KEY_ID
          ) ?? activeLayout[0]
        );

    setLayer((currentLayer) => {
      const nextLayer =
        currentLayer === "alphabetic" ? "symbols" : "alphabetic";

      if (nextLayer === "symbols") {
        setIsShiftActive(false);
      }

      return nextLayer;
    });
  }, [currentFocusId, layer]);

  const hotkeyToggleLayer = useCallback(() => {
    pulseKey(VIRTUAL_KEYBOARD_TOGGLE_LAYER_KEY_ID);
    toggleLayer();
  }, [pulseKey, toggleLayer]);

  const hotkeySpace = useCallback(() => {
    pulseKey(getKeyId({ type: "space", label: "Space" }));
    insertText(" ");
  }, [insertText, pulseKey]);

  const hotkeyShift = useCallback(() => {
    if (layer !== "alphabetic") return;

    pulseKey(getKeyId({ type: "shift", label: "Shift" }));
    setIsShiftActive((current) => !current);
  }, [layer, pulseKey]);

  const clear = useCallback(() => {
    if (!target || !globalThis.document.contains(target)) {
      closeKeyboard(false);
      return;
    }

    if (
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement
    ) {
      focusEditableTarget(target);
      const nextCursor = clearInput(target);
      restoreInputSelectionAfterRender(target, nextCursor);
    } else {
      clearContentEditable(target);
    }

    focusEditableTarget(target);
  }, [closeKeyboard, target]);

  const moveCursor = useCallback(
    (direction: "left" | "right") => {
      if (!target || !globalThis.document.contains(target)) {
        closeKeyboard(false);
        return;
      }

      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        focusEditableTarget(target);
        const nextCursor = moveInputCursor(target, direction);
        restoreInputSelectionAfterRender(target, nextCursor);
      } else {
        focusEditableTarget(target);
        moveContentEditableCursor(direction);
      }

      focusEditableTarget(target);
    },
    [closeKeyboard, target]
  );

  const enter = useCallback(() => {
    if (!target || !globalThis.document.contains(target)) {
      closeKeyboard(false);
      return;
    }

    if (target instanceof HTMLTextAreaElement) {
      focusEditableTarget(target);
      const nextCursor = replaceInputSelection(target, "\n");
      restoreInputSelectionAfterRender(target, nextCursor);
      focusEditableTarget(target);
      return;
    }

    if (target instanceof HTMLInputElement) {
      closeKeyboard(true, false);
      return;
    }

    const submitOnEnterForm = target.closest<HTMLFormElement>(
      VIRTUAL_KEYBOARD_SUBMIT_ON_ENTER_ANCHOR
    );
    if (submitOnEnterForm) {
      submitOnEnterForm.requestSubmit();
      return;
    }

    insertContentEditableText(target, "\n");
    focusEditableTarget(target);
  }, [closeKeyboard, target]);

  const hotkeyEnter = useCallback(() => {
    pulseKey(VIRTUAL_KEYBOARD_ENTER_KEY_ID);
    closeKeyboard(true, false);
  }, [closeKeyboard, pulseKey]);

  const hotkeyBack = useCallback(() => {
    closeKeyboard(true, false);
  }, [closeKeyboard]);

  const handleKey = useCallback(
    (key: VirtualKeyboardKey) => {
      const keyId = getKeyId(key);

      pulseKey(keyId);

      if (key.type === "character") {
        insertText(isShiftActive ? key.value.toUpperCase() : key.value);
        return;
      }

      if (key.type === "space") {
        insertText(" ");
        return;
      }

      if (key.type === "backspace") {
        backspace();
        return;
      }

      if (key.type === "clear") {
        clear();
        return;
      }

      if (key.type === "enter") {
        enter();
        return;
      }

      if (key.type === "cursor-left") {
        moveCursor("left");
        return;
      }

      if (key.type === "cursor-right") {
        moveCursor("right");
        return;
      }

      if (key.type === "toggle-layer") {
        toggleLayer();
        return;
      }

      if (key.type === "shift") {
        setIsShiftActive((current) => !current);
      }
    },
    [
      backspace,
      clear,
      enter,
      insertText,
      isShiftActive,
      moveCursor,
      pulseKey,
      toggleLayer,
    ]
  );

  const keyboardScreenActions = useMemo(
    () => ({
      press: {
        b: hotkeyBack,
        y: hotkeySpace,
      },
    }),
    [hotkeyBack, hotkeySpace]
  );

  useAcceleratedHoldAction({
    enabled: isOpen,
    isPressed: isButtonPressed(GamepadButtonType.BUTTON_X),
    onAction: hotkeyBackspace,
  });
  useAcceleratedHoldAction({
    enabled: isOpen,
    isPressed: isButtonPressed(GamepadButtonType.LEFT_BUMPER),
    onAction: () => moveCursor("left"),
  });
  useAcceleratedHoldAction({
    enabled: isOpen,
    isPressed: isButtonPressed(GamepadButtonType.RIGHT_BUMPER),
    onAction: () => moveCursor("right"),
  });

  useEffect(() => {
    if (!isOpen) return;

    const removeLeftStickPress = onButtonPressed(
      GamepadButtonType.LEFT_STICK_PRESS,
      (event) => {
        if (!isActiveGamepadEvent(event)) return;

        hotkeyShift();
      }
    );
    const removeRightStickPress = onButtonPressed(
      GamepadButtonType.RIGHT_STICK_PRESS,
      (event) => {
        if (!isActiveGamepadEvent(event)) return;

        hotkeyToggleLayer();
      }
    );
    const removeRightTrigger = onButtonPressed(
      GamepadButtonType.RIGHT_TRIGGER,
      (event) => {
        if (!isActiveGamepadEvent(event)) return;

        hotkeyEnter();
      }
    );

    return () => {
      removeLeftStickPress();
      removeRightStickPress();
      removeRightTrigger();
    };
  }, [
    hotkeyEnter,
    hotkeyShift,
    hotkeyToggleLayer,
    isActiveGamepadEvent,
    isOpen,
    onButtonPressed,
  ]);

  useEffect(() => {
    if (!IS_BROWSER) return;

    const isAnyGamepadConnected = () => {
      if (GamepadService.getInstance().getActiveGamepadIndex() !== null) {
        return true;
      }
      if (typeof navigator !== "undefined" && typeof navigator.getGamepads === "function") {
        return Array.from(navigator.getGamepads()).some(Boolean);
      }
      return false;
    };

    const openKeyboard = (nextTarget: HTMLElement) => {
      if (!isEditableTarget(nextTarget)) return;
      if (!isVirtualKeyboardEnabled) return;
      if (
        useInputModeStore.getState().mode !== "gamepad" &&
        !isAnyGamepadConnected()
      ) {
        return;
      }

      suppressedTargetRef.current = null;
      const isNewTarget = activeTargetRef.current !== nextTarget;

      activeTargetRef.current = nextTarget;
      shouldRestoreNavigationFocusOnUnmountRef.current = true;
      setVirtualKeyboardTarget(nextTarget);

      if (isNewTarget) {
        setLayer("alphabetic");
        setIsShiftActive(false);
        setLayoutMode("floating");
      }

      setTarget(nextTarget);
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement)) return;
      if (event.target.hasAttribute("data-virtual-keyboard-manual")) return;
      if (isPhysicalKeyboardFocus(event.target)) return;
      if (suppressedTargetRef.current === event.target) return;
      openKeyboard(event.target);
    };

    const handleFocusOut = (event: FocusEvent) => {
      if (suppressedTargetRef.current === event.target) {
        suppressedTargetRef.current = null;
        return;
      }

      const blurredTarget =
        event.target instanceof HTMLElement ? event.target : null;

      if (!blurredTarget || blurredTarget.hasAttribute("data-virtual-keyboard-manual") ||
          activeTargetRef.current !== blurredTarget) {
        return;
      }

      if (focusOutFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(focusOutFrameRef.current);
      }

      focusOutFrameRef.current = globalThis.requestAnimationFrame(() => {
        focusOutFrameRef.current = null;

        if (activeTargetRef.current !== blurredTarget) return;

        const activeElement =
          globalThis.document.activeElement instanceof Element
            ? globalThis.document.activeElement
            : null;

        if (isEditableTarget(activeElement)) return;
        if (activeElement && dockRef.current?.contains(activeElement)) return;

        closeKeyboard(false);
      });
    };

    setOpenVirtualKeyboard(openKeyboard);
    globalThis.window.addEventListener("focusin", handleFocusIn);
    globalThis.window.addEventListener("focusout", handleFocusOut);

    return () => {
      if (focusOutFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(focusOutFrameRef.current);
        focusOutFrameRef.current = null;
      }

      setOpenVirtualKeyboard(null);
      globalThis.window.removeEventListener("focusin", handleFocusIn);
      globalThis.window.removeEventListener("focusout", handleFocusOut);
    };
  }, [
    closeKeyboard,
    isVirtualKeyboardEnabled,
    setVirtualKeyboardTarget,
    setOpenVirtualKeyboard,
  ]);

  useEffect(() => {
    if (!IS_BROWSER || !target) return;

    const handlePointerDown = (event: PointerEvent) => {
      const pointerTarget =
        event.target instanceof Element ? event.target : null;

      if (!pointerTarget) return;
      if (target === pointerTarget || target.contains(pointerTarget)) return;
      if (dockRef.current?.contains(pointerTarget)) return;

      if (focusOutFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(focusOutFrameRef.current);
        focusOutFrameRef.current = null;
      }

      closeKeyboard(false);
    };

    globalThis.window.addEventListener("pointerdown", handlePointerDown, true);

    return () => {
      globalThis.window.removeEventListener(
        "pointerdown",
        handlePointerDown,
        true
      );
    };
  }, [closeKeyboard, target]);

  useEffect(() => {
    return () => {
      if (pulseFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(pulseFrameRef.current);
      }

      if (focusOutFrameRef.current !== null) {
        globalThis.cancelAnimationFrame(focusOutFrameRef.current);
      }

      activeTargetRef.current = null;
      setVirtualKeyboardTarget(null);
    };
  }, [setVirtualKeyboardTarget]);

  useEffect(() => {
    if (!target) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeKeyboard(true, false);
        return;
      }

      if (isPhysicalTypingEvent(event)) {
        closeKeyboard();
      }
    };

    globalThis.window.addEventListener("keydown", handleKeyDown, true);

    const intervalId = globalThis.window.setInterval(() => {
      if (!globalThis.document.contains(target) || !isEditableTarget(target)) {
        closeKeyboard(false);
      }
    }, 500);

    return () => {
      globalThis.window.removeEventListener("keydown", handleKeyDown, true);
      globalThis.window.clearInterval(intervalId);
    };
  }, [closeKeyboard, target]);

  useEffect(() => {
    if (!target || layoutMode !== "floating" || sideAnchor) return;

    let secondFrameId: number | null = null;
    const firstFrameId = globalThis.requestAnimationFrame(() => {
      secondFrameId = globalThis.requestAnimationFrame(() => {
        if (isTargetBehindKeyboardArea(target, dockRef.current)) {
          setLayoutMode("avoiding");
        }
      });
    });
    const settledLayoutTimeoutId = globalThis.window.setTimeout(() => {
      if (isTargetBehindKeyboardArea(target, dockRef.current)) {
        setLayoutMode("avoiding");
      }
    }, 200);

    return () => {
      globalThis.cancelAnimationFrame(firstFrameId);

      if (secondFrameId !== null) {
        globalThis.cancelAnimationFrame(secondFrameId);
      }

      globalThis.window.clearTimeout(settledLayoutTimeoutId);
    };
  }, [layoutMode, sideAnchor, target]);

  useEffect(() => {
    const root = globalThis.document?.documentElement;
    if (!root) return;

    if (!target) {
      root.removeAttribute("data-virtual-keyboard-open");
      root.style.setProperty("--bp-virtual-keyboard-height", "0px");
      return;
    }

    root.setAttribute("data-virtual-keyboard-open", "true");

    const syncHeight = () => {
      const height =
        dockRef.current?.getBoundingClientRect().height ||
        lastDockHeightRef.current ||
        340;
      root.style.setProperty(
        "--bp-virtual-keyboard-height",
        `${Math.ceil(height)}px`
      );
    };

    syncHeight();
    const rafId = globalThis.requestAnimationFrame(syncHeight);
    const timeoutId = globalThis.window.setTimeout(syncHeight, 220);

    return () => {
      globalThis.cancelAnimationFrame(rafId);
      globalThis.window.clearTimeout(timeoutId);
    };
  }, [target]);

  useEffect(() => {
    if (!target || layoutMode !== "avoiding") return;

    let secondFrameId: number | null = null;
    const firstFrameId = globalThis.requestAnimationFrame(() => {
      secondFrameId = globalThis.requestAnimationFrame(() => {
        scrollTargetAboveKeyboard(target, dockRef.current);
      });
    });
    const settledLayoutTimeoutId = globalThis.window.setTimeout(() => {
      scrollTargetAboveKeyboard(target, dockRef.current);
    }, 200);

    return () => {
      globalThis.cancelAnimationFrame(firstFrameId);

      if (secondFrameId !== null) {
        globalThis.cancelAnimationFrame(secondFrameId);
      }

      globalThis.window.clearTimeout(settledLayoutTimeoutId);
    };
  }, [layoutMode, target]);

  useLayoutEffect(() => {
    if (!sideAnchor) {
      setSideInset(null);
      return;
    }

    const updateSideInset = () => {
      const anchorRect = sideAnchor.getBoundingClientRect();
      const viewportWidth = globalThis.window.innerWidth;
      const centeredWidth = Math.min(
        VIRTUAL_KEYBOARD_MAX_WIDTH,
        viewportWidth - VIRTUAL_KEYBOARD_HORIZONTAL_GUTTER
      );
      const centeredLeft = (viewportWidth - centeredWidth) / 2;
      const centeredTop =
        globalThis.window.innerHeight - lastDockHeightRef.current;
      const isCoveredWhenCentered =
        anchorRect.bottom > centeredTop &&
        anchorRect.right > centeredLeft &&
        anchorRect.left < centeredLeft + centeredWidth;

      setSideInset(
        isCoveredWhenCentered ? viewportWidth - anchorRect.left : null
      );
    };

    updateSideInset();
    globalThis.window.addEventListener("resize", updateSideInset);
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(updateSideInset);
    resizeObserver?.observe(sideAnchor);

    return () => {
      globalThis.window.removeEventListener("resize", updateSideInset);
      resizeObserver?.disconnect();
    };
  }, [sideAnchor]);

  useEffect(() => {
    if (!target) return;

    const timeoutId = globalThis.window.setTimeout(() => {
      const dockHeight = dockRef.current?.getBoundingClientRect().height;
      if (dockHeight) lastDockHeightRef.current = dockHeight;
    }, VIRTUAL_KEYBOARD_SETTLE_DELAY_MS);

    return () => globalThis.window.clearTimeout(timeoutId);
  }, [target]);

  useEffect(() => {
    if (
      !target ||
      !currentFocusId?.startsWith("big-picture-virtual-keyboard-key-")
    ) {
      return;
    }

    const animationFrameId = globalThis.requestAnimationFrame(() => {
      if (!globalThis.document.contains(target)) return;

      focusEditableTarget(target);
    });

    return () => {
      globalThis.cancelAnimationFrame(animationFrameId);
    };
  }, [currentFocusId, target]);

  const keyLayout =
    layer === "alphabetic" ? ALPHABETIC_KEY_LAYOUT : SYMBOLS_KEY_LAYOUT;
  const navigationOverridesByKeyId = useMemo(
    () => getVirtualKeyboardNavigationOverrides(keyLayout),
    [keyLayout]
  );

  useEffect(() => {
    const pendingPosition = pendingLayerFocusPositionRef.current;

    if (!pendingPosition) return;

    pendingLayerFocusPositionRef.current = null;

    const nextKey =
      findClosestLayoutKeyByPosition(keyLayout, pendingPosition) ??
      findLayoutKeyById(keyLayout, VIRTUAL_KEYBOARD_TOGGLE_LAYER_KEY_ID);
    const nextFocusId = nextKey
      ? getKeyId(nextKey)
      : VIRTUAL_KEYBOARD_TOGGLE_LAYER_KEY_ID;
    const animationFrameId = globalThis.requestAnimationFrame(() => {
      setFocus(nextFocusId);
    });

    return () => {
      globalThis.cancelAnimationFrame(animationFrameId);
    };
  }, [keyLayout, layer, setFocus]);

  return (
    <FocusRegionContext.Provider value={null}>
      {isOpen ? (
        <VirtualKeyboardScreenActions actions={keyboardScreenActions} />
      ) : null}
      <AnimatePresence>
        {target ? (
          <motion.div
            ref={dockRef}
            className="virtual-keyboard-dock"
            data-layout-mode={layoutMode}
            data-placement={sideInset === null ? undefined : "left"}
            style={
              sideInset === null
                ? undefined
                : ({
                    "--virtual-keyboard-side-inset": `${sideInset}px`,
                  } as CSSProperties)
            }
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          >
            <NavigationLayer
              layerId={VIRTUAL_KEYBOARD_LAYER_ID}
              rootRegionId={VIRTUAL_KEYBOARD_REGION_ID}
              initialFocusId={VIRTUAL_KEYBOARD_FIRST_KEY_ID}
              restoreFocusOnUnmount={shouldRestoreNavigationFocusOnUnmount}
            >
              <motion.aside
                ref={keyboardRef}
                className="virtual-keyboard"
                role="dialog"
                aria-label="Virtual keyboard"
                initial={{ y: 32, scale: 0.98 }}
                animate={{ y: 0, scale: 1 }}
                exit={{ y: 24, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                <GridFocusGroup
                  regionId={VIRTUAL_KEYBOARD_REGION_ID}
                  className="virtual-keyboard__keys"
                  style={
                    {
                      "--virtual-keyboard-columns": VIRTUAL_KEYBOARD_COLUMNS,
                    } as CSSProperties
                  }
                >
                  {keyLayout.map((key) => {
                    const keyStyle = getKeyStyle(key);

                    const keyId = getKeyId(key);
                    const label =
                      key.type === "character" &&
                      layer === "alphabetic" &&
                      isShiftActive
                        ? key.label.toUpperCase()
                        : key.label;
                    const shortcutLabel = getKeyShortcutLabel(key, layer);

                    return (
                      <Button
                        key={keyId}
                        type="button"
                        variant="secondary"
                        className="virtual-keyboard__key"
                        focusId={keyId}
                        focusNavigationOverrides={
                          navigationOverridesByKeyId[keyId]
                        }
                        style={keyStyle}
                        data-key-type={key.type}
                        data-active={
                          key.type === "shift" && isShiftActive
                            ? "true"
                            : undefined
                        }
                        data-pulsing={pulsingKeyId === keyId || undefined}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => handleKey(key)}
                      >
                        <span className="virtual-keyboard__key-label">
                          {label}
                        </span>
                        {shortcutLabel ? (
                          <span className="virtual-keyboard__key-shortcut">
                            {shortcutLabel}
                          </span>
                        ) : null}
                      </Button>
                    );
                  })}
                </GridFocusGroup>
              </motion.aside>
            </NavigationLayer>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </FocusRegionContext.Provider>
  );
}
