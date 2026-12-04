import { type FocusDirection, type FocusOverrides } from "../../../../services";
import { getKeyId, getKeyPosition, getCoveredIndexes, setBoundaryNavigationOverride, TEXTUAL_INPUT_TYPES, VIRTUAL_KEYBOARD_AVOIDANCE_MARGIN } from "./index-part-1";
import type { VirtualKeyboardLayoutKey, EditableTarget } from "./index-part-1";

export function getVirtualKeyboardNavigationOverrides(
  layout: VirtualKeyboardLayoutKey[]
): Record<string, FocusOverrides> {
  const entries = layout.map((key) => ({
    key,
    keyId: getKeyId(key),
    position: getKeyPosition(key),
    rows: getCoveredIndexes(key.row, key.rowSpan),
    columns: getCoveredIndexes(key.column, key.columnSpan),
  }));
  const candidates: Record<
    string,
    Partial<Record<FocusDirection, { score: number; targetId: string }>>
  > = {};
  const rows = Array.from(new Set(entries.flatMap((entry) => entry.rows))).sort(
    (a, b) => a - b
  );
  const columns = Array.from(
    new Set(entries.flatMap((entry) => entry.columns))
  ).sort((a, b) => a - b);

  for (const row of rows) {
    const rowEntries = entries
      .filter((entry) => entry.rows.includes(row))
      .sort((left, right) => {
        if (left.key.column !== right.key.column) {
          return left.key.column - right.key.column;
        }

        return left.position.centerColumn - right.position.centerColumn;
      });
    const firstEntry = rowEntries[0];
    const lastEntry = rowEntries.at(-1);

    if (firstEntry && lastEntry) {
      setBoundaryNavigationOverride(
        candidates,
        firstEntry.keyId,
        "left",
        lastEntry.keyId,
        Math.abs(row - firstEntry.position.centerRow)
      );
      setBoundaryNavigationOverride(
        candidates,
        lastEntry.keyId,
        "right",
        firstEntry.keyId,
        Math.abs(row - lastEntry.position.centerRow)
      );
    }
  }

  for (const column of columns) {
    const columnEntries = entries
      .filter((entry) => entry.columns.includes(column))
      .sort((top, bottom) => {
        if (top.key.row !== bottom.key.row) {
          return top.key.row - bottom.key.row;
        }

        return top.position.centerRow - bottom.position.centerRow;
      });
    const firstEntry = columnEntries[0];
    const lastEntry = columnEntries.at(-1);

    if (firstEntry && lastEntry) {
      setBoundaryNavigationOverride(
        candidates,
        firstEntry.keyId,
        "up",
        lastEntry.keyId,
        Math.abs(column - firstEntry.position.centerColumn)
      );
      setBoundaryNavigationOverride(
        candidates,
        lastEntry.keyId,
        "down",
        firstEntry.keyId,
        Math.abs(column - lastEntry.position.centerColumn)
      );
    }
  }

  return Object.fromEntries(
    Object.entries(candidates).map(([keyId, overrides]) => [
      keyId,
      Object.fromEntries(
        Object.entries(overrides).map(([direction, candidate]) => [
          direction,
          {
            type: "item",
            itemId: candidate.targetId,
          },
        ])
      ) as FocusOverrides,
    ])
  );
}

export function isTextualInput(element: HTMLInputElement) {
  return TEXTUAL_INPUT_TYPES.has(element.type.toLowerCase());
}

export function isEditableTarget(element: Element | null): element is EditableTarget {
  if (!(element instanceof HTMLElement)) return false;

  if (element instanceof HTMLInputElement) {
    return (
      isTextualInput(element) &&
      !element.disabled &&
      !element.readOnly &&
      element.type !== "hidden"
    );
  }

  if (element instanceof HTMLTextAreaElement) {
    return !element.disabled && !element.readOnly;
  }

  return element.isContentEditable;
}

export function isPhysicalTypingEvent(event: KeyboardEvent) {
  if (!event.isTrusted) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;

  return (
    event.key.length === 1 ||
    event.key === "Backspace" ||
    event.key === "Delete"
  );
}

export function focusEditableTarget(target: EditableTarget) {
  try {
    target.focus({ preventScroll: true });
  } catch {
    target.focus();
  }
}

export function isScrollableElement(element: HTMLElement) {
  const style = globalThis.getComputedStyle(element);
  const overflow = `${style.overflow} ${style.overflowX} ${style.overflowY}`;
  const canScroll = /(auto|scroll|overlay)/.test(overflow);

  return canScroll && element.scrollHeight > element.clientHeight;
}

export function getKeyboardAvoidanceScrollContainer(element: HTMLElement) {
  let current = element.parentElement;

  while (current && current !== globalThis.document.body) {
    if (isScrollableElement(current)) {
      return current;
    }

    current = current.parentElement;
  }

  return null;
}

export function scrollTargetAboveKeyboard(
  target: EditableTarget,
  keyboardArea: HTMLElement | null
) {
  if (!keyboardArea || !globalThis.document.contains(target)) return;

  const container = getKeyboardAvoidanceScrollContainer(target);

  if (!container) return;

  const targetRect = target.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  const keyboardRect = keyboardArea.getBoundingClientRect();
  const safeTop = containerRect.top + VIRTUAL_KEYBOARD_AVOIDANCE_MARGIN;
  const safeBottom =
    Math.min(containerRect.bottom, keyboardRect.top) -
    VIRTUAL_KEYBOARD_AVOIDANCE_MARGIN;

  let deltaY = 0;

  if (targetRect.bottom > safeBottom) {
    deltaY = targetRect.bottom - safeBottom;
  } else if (targetRect.top < safeTop) {
    deltaY = targetRect.top - safeTop;
  }

  if (deltaY === 0) return;

  const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
  const nextTop = Math.min(Math.max(container.scrollTop + deltaY, 0), maxTop);

  container.scrollTo({
    top: nextTop,
    behavior: "smooth",
  });
}

export function isTargetBehindKeyboardArea(
  target: EditableTarget,
  keyboardArea: HTMLElement | null
) {
  if (!keyboardArea || !globalThis.document.contains(target)) return false;

  const targetRect = target.getBoundingClientRect();
  const keyboardRect = keyboardArea.getBoundingClientRect();

  return (
    targetRect.bottom > keyboardRect.top &&
    targetRect.top < keyboardRect.bottom &&
    targetRect.right > keyboardRect.left &&
    targetRect.left < keyboardRect.right
  );
}

export function getInputSelection(target: HTMLInputElement | HTMLTextAreaElement) {
  try {
    const start = target.selectionStart ?? target.value.length;
    const end = target.selectionEnd ?? start;

    return { start, end };
  } catch {
    return { start: target.value.length, end: target.value.length };
  }
}

export function setNativeValue(
  target: HTMLInputElement | HTMLTextAreaElement,
  value: string
) {
  const prototype =
    target instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");

  descriptor?.set?.call(target, value);
}
