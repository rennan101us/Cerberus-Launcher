import { useEffect, useRef } from "react";
import { GAMEPAD_REPEAT_INITIAL_DELAY, getGamepadRepeatInterval } from "../../../../helpers";
import { useNavigationScreenActions } from "../../../../hooks";
import { type ScreenActions } from "../../../../types";
import { focusEditableTarget, getInputSelection, setNativeValue } from "./index-part-2";
import type { EditableTarget } from "./index-part-1";

export function dispatchInputEvent(target: EditableTarget, data: string | null) {
  try {
    target.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        data,
        inputType: data === null ? "deleteContentBackward" : "insertText",
      })
    );
  } catch {
    target.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

export function setInputSelection(
  target: HTMLInputElement | HTMLTextAreaElement,
  position: number
) {
  try {
    target.setSelectionRange(position, position);
  } catch {
    // Some input types, like number, do not expose a text selection API.
  }
}

export function restoreInputSelectionAfterRender(
  target: HTMLInputElement | HTMLTextAreaElement,
  position: number
) {
  globalThis.requestAnimationFrame(() => {
    if (!globalThis.document.contains(target)) return;

    focusEditableTarget(target);
    setInputSelection(target, position);
  });
}

export function replaceInputSelection(
  target: HTMLInputElement | HTMLTextAreaElement,
  text: string
) {
  const value = target.value;
  const { start, end } = getInputSelection(target);
  const selectionLength = end - start;
  const maxLength = target.maxLength;
  const allowedText =
    maxLength >= 0
      ? text.slice(0, Math.max(0, maxLength - (value.length - selectionLength)))
      : text;

  if (!allowedText) return getInputSelection(target).start;

  const nextValue = `${value.slice(0, start)}${allowedText}${value.slice(end)}`;
  const nextCursor = start + allowedText.length;

  setNativeValue(target, nextValue);
  setInputSelection(target, nextCursor);
  dispatchInputEvent(target, allowedText);

  return nextCursor;
}

export function backspaceInput(target: HTMLInputElement | HTMLTextAreaElement) {
  const value = target.value;
  const { start, end } = getInputSelection(target);

  if (start === 0 && end === 0) return 0;

  const deleteStart = start === end ? Math.max(0, start - 1) : start;
  const nextValue = `${value.slice(0, deleteStart)}${value.slice(end)}`;

  setNativeValue(target, nextValue);
  setInputSelection(target, deleteStart);
  dispatchInputEvent(target, null);

  return deleteStart;
}

export function clearInput(target: HTMLInputElement | HTMLTextAreaElement) {
  setNativeValue(target, "");
  setInputSelection(target, 0);
  dispatchInputEvent(target, null);

  return 0;
}

export function moveInputCursor(
  target: HTMLInputElement | HTMLTextAreaElement,
  direction: "left" | "right"
) {
  const value = target.value;
  const { start, end } = getInputSelection(target);
  const nextPosition =
    direction === "left"
      ? start === end
        ? Math.max(0, start - 1)
        : start
      : start === end
        ? Math.min(value.length, end + 1)
        : end;

  setInputSelection(target, nextPosition);

  return nextPosition;
}

export function moveContentEditableCursor(direction: "left" | "right") {
  const selection = globalThis.getSelection();
  if (!selection || selection.rangeCount === 0) return;

  if (!selection.isCollapsed) {
    if (direction === "left") selection.collapseToStart();
    else selection.collapseToEnd();
    return;
  }

  selection.modify(
    "move",
    direction === "left" ? "backward" : "forward",
    "character"
  );
}

export function insertContentEditableText(target: HTMLElement, text: string) {
  target.focus({ preventScroll: true });
  globalThis.document.execCommand("insertText", false, text);
  dispatchInputEvent(target, text);
}

export function backspaceContentEditable(target: HTMLElement) {
  target.focus({ preventScroll: true });
  globalThis.document.execCommand("delete", false);
  dispatchInputEvent(target, null);
}

export function clearContentEditable(target: HTMLElement) {
  target.textContent = "";
  dispatchInputEvent(target, null);
}

export function useAcceleratedHoldAction({
  enabled,
  isPressed,
  onAction,
}: {
  enabled: boolean;
  isPressed: boolean;
  onAction: () => void;
}) {
  const onActionRef = useRef(onAction);

  useEffect(() => {
    onActionRef.current = onAction;
  }, [onAction]);

  useEffect(() => {
    if (!enabled || !isPressed) return;

    let timerId: number | null = null;

    const clearTimer = () => {
      if (timerId === null) return;

      globalThis.window.clearTimeout(timerId);
      timerId = null;
    };

    const scheduleRepeat = (delay: number) => {
      timerId = globalThis.window.setTimeout(() => {
        onActionRef.current();

        scheduleRepeat(getGamepadRepeatInterval());
      }, delay);
    };

    onActionRef.current();
    scheduleRepeat(GAMEPAD_REPEAT_INITIAL_DELAY);

    return clearTimer;
  }, [enabled, isPressed]);
}

export function VirtualKeyboardScreenActions({
  actions,
}: Readonly<{ actions: ScreenActions }>) {
  useNavigationScreenActions(actions);
  return null;
}
