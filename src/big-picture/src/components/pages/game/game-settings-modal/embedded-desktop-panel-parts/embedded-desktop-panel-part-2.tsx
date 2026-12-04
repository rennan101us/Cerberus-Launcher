import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { EmbeddedSelectPicker } from "./embedded-select-picker";
import { Button } from "../../../../common";
import { useNavigation, useNavigationScreenActions } from "../../../../../hooks";
import { useNavigationIsFocused, useVirtualKeyboardStore } from "../../../../../stores";
import "../embedded-desktop-panel.scss";
import { getActivePortalModal, getVisibleFocusableElements, applySelectValue, getSelectLabel, getNextEnabledOptionIndex } from "./embedded-desktop-panel-part-1";
import type { EmbeddedDesktopPanelProps, SelectPickerState } from "./embedded-desktop-panel-part-1";

export function EmbeddedDesktopPanel({
  focusId,
  actionLabel = "Navegar opções com controle",
  helperText = "D-pad navega · A abre lista/ativa · B volta",
  children,
}: Readonly<EmbeddedDesktopPanelProps>) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const portalOpenerRef = useRef<HTMLElement | null>(null);
  const pickerListRef = useRef<HTMLDivElement>(null);
  const [engaged, setEngaged] = useState(false);
  const [hasPortalModal, setHasPortalModal] = useState(false);
  const [selectPicker, setSelectPicker] = useState<SelectPickerState | null>(null);
  const isEntryFocused = useNavigationIsFocused(focusId);
  const { setFocus } = useNavigation();

  useEffect(() => {
    const syncPortal = () => {
      const portal = getActivePortalModal();
      setHasPortalModal(Boolean(portal));
      if (portal && !portal.contains(document.activeElement)) {
        const active = document.activeElement;
        if (active instanceof HTMLElement && bodyRef.current?.contains(active)) {
          portalOpenerRef.current = active;
        }
        getVisibleFocusableElements(portal)[0]?.focus();
      } else if (!portal && portalOpenerRef.current) {
        portalOpenerRef.current.focus();
        portalOpenerRef.current = null;
      }
    };
    syncPortal();
    const observer = new MutationObserver(syncPortal);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const focusFirstControl = useCallback(() => {
    const scope = getActivePortalModal() || bodyRef.current;
    const focusables = getVisibleFocusableElements(scope);
    const first = focusables[0];
    if (first) {
      setEngaged(true);
      first.focus();
      first.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, []);

  const stepFocus = useCallback((delta: 1 | -1) => {
    const scope = getActivePortalModal() || bodyRef.current;
    const focusables = getVisibleFocusableElements(scope);
    if (focusables.length === 0) return;

    const active = document.activeElement as HTMLElement | null;
    const idx = active ? focusables.indexOf(active) : -1;
    const nextIdx =
      idx === -1 ? 0 : (idx + delta + focusables.length) % focusables.length;
    const nextEl = focusables[nextIdx];
    nextEl.focus();
    nextEl.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const active = document.activeElement as HTMLElement | null;
    const tag = active?.tagName.toLowerCase();

    if (event.key === "ArrowDown") {
      if (tag === "select" || tag === "textarea") return;
      event.preventDefault();
      event.stopPropagation();
      stepFocus(1);
    } else if (event.key === "ArrowUp") {
      if (tag === "select" || tag === "textarea") return;
      event.preventDefault();
      event.stopPropagation();
      stepFocus(-1);
    } else if (event.key === "Escape") {
      setEngaged(false);
      setFocus(focusId);
    }
  };

  const closeSelectPicker = useCallback((restoreEl?: HTMLSelectElement) => {
    setSelectPicker(null);
    if (restoreEl) {
      globalThis.requestAnimationFrame(() => {
        restoreEl.focus();
        restoreEl.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    }
  }, []);

  const confirmSelectPickerOption = useCallback(
    (index?: number) => {
      if (!selectPicker) return;
      const targetIndex = index ?? selectPicker.highlightedIndex;
      const option = selectPicker.options[targetIndex];
      if (option && !option.disabled) applySelectValue(selectPicker.selectEl, option.value);
      closeSelectPicker(selectPicker.selectEl);
    },
    [closeSelectPicker, selectPicker]
  );

  const stepSelectPicker = useCallback((delta: 1 | -1) => {
    setSelectPicker((prev) => {
      if (!prev || prev.options.length === 0) return prev;
      const nextIndex = getNextEnabledOptionIndex(prev.options, prev.highlightedIndex, delta);
      if (nextIndex === -1) return prev;
      globalThis.requestAnimationFrame(() => {
        const optionBtn = pickerListRef.current?.querySelector<HTMLElement>(
          `[data-option-index="${nextIndex}"]`
        );
        optionBtn?.scrollIntoView({ block: "nearest" });
      });
      return { ...prev, highlightedIndex: nextIndex };
    });
  }, []);

  const handlePanelActivate = useCallback(() => {
    if (selectPicker) {
      confirmSelectPickerOption();
      return;
    }
    const activeEl = document.activeElement as HTMLElement | null;
    if (!activeEl) return;
    const tag = activeEl.tagName.toLowerCase();
    if (tag === "select") {
      const sel = activeEl as HTMLSelectElement;
      const options = Array.from(sel.options).map((opt) => ({
        value: opt.value,
        label: opt.textContent?.trim() || opt.label || opt.value,
        disabled: opt.disabled,
      }));
      const selectedIndex = Math.max(0, sel.selectedIndex);
      const highlightedIndex = options[selectedIndex]?.disabled
        ? getNextEnabledOptionIndex(options, selectedIndex, 1)
        : selectedIndex;
      if (options.length > 0 && highlightedIndex >= 0) {
        setSelectPicker({
          selectEl: sel,
          label: getSelectLabel(sel),
          options,
          highlightedIndex,
        });
      }
      return;
    }
    if (
      (tag === "input" &&
        !["checkbox", "radio", "range", "button", "submit"].includes(
          (activeEl as HTMLInputElement).type
        )) ||
      tag === "textarea"
    ) {
      useVirtualKeyboardStore.getState().openKeyboard?.(activeEl);
      return;
    }
    activeEl.click();
  }, [confirmSelectPickerOption, selectPicker]);

  const handlePanelBack = useCallback(() => {
    if (selectPicker) {
      closeSelectPicker(selectPicker.selectEl);
      return true;
    }
    const portalModal = getActivePortalModal();
    if (portalModal) {
      const closeBtn = portalModal.querySelector<HTMLElement>(
        ".modal__close-button"
      );
      closeBtn?.click();
      return true;
    }
    if (engaged) {
      setEngaged(false);
      (document.activeElement as HTMLElement | null)?.blur?.();
      setFocus(focusId);
      return true;
    }
    return false;
  }, [closeSelectPicker, engaged, focusId, selectPicker, setFocus]);

  useNavigationScreenActions(
    selectPicker
      ? {
          press: {
            a: () => confirmSelectPickerOption(),
            b: () => {
              closeSelectPicker(selectPicker.selectEl);
              return true;
            },
          },
          direction: {
            up: () => stepSelectPicker(-1),
            down: () => stepSelectPicker(1),
            left: () => stepSelectPicker(-1),
            right: () => stepSelectPicker(1),
          },
        }
      : engaged || hasPortalModal
        ? {
            press: {
              a: handlePanelActivate,
              b: handlePanelBack,
            },
            direction: {
              up: () => stepFocus(-1),
              down: () => stepFocus(1),
              left: () => stepFocus(-1),
              right: () => stepFocus(1),
            },
          }
        : isEntryFocused
          ? {
              direction: {
                down: focusFirstControl,
              },
            }
          : {}
  );

  const handleEntryButtonClick = useCallback(() => {
    if (selectPicker) {
      confirmSelectPickerOption();
      return;
    }
    const scope = getActivePortalModal() || bodyRef.current;
    const activeEl = document.activeElement as HTMLElement | null;
    if (engaged && activeEl && scope?.contains(activeEl)) {
      handlePanelActivate();
      return;
    }
    focusFirstControl();
  }, [
    confirmSelectPickerOption,
    engaged,
    focusFirstControl,
    handlePanelActivate,
    selectPicker,
  ]);

  return (
    <div className="bp-embedded-desktop-panel" onKeyDown={handleKeyDown}>
      <div className="bp-embedded-desktop-panel__entry-bar">
        <span>{helperText}</span>
        <Button
          focusId={focusId}
          variant="secondary"
          onClick={handleEntryButtonClick}
        >
          {actionLabel}
        </Button>
      </div>

      <div
        ref={bodyRef}
        className="bp-embedded-desktop-panel__body"
        data-bp-native-controls
        onFocus={() => setEngaged(true)}
      >
        {children}
      </div>

      {selectPicker && (
        <EmbeddedSelectPicker
          selectPicker={selectPicker}
          pickerListRef={pickerListRef}
          onCancel={() => closeSelectPicker(selectPicker.selectEl)}
          onConfirm={confirmSelectPickerOption}
          onHighlight={(highlightedIndex) => setSelectPicker((current) =>
            current ? { ...current, highlightedIndex } : current
          )}
        />
      )}
    </div>
  );
}
