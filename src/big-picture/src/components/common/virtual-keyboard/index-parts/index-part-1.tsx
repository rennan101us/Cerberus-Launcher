import type { CSSProperties } from "react";
import { type FocusDirection } from "../../../../services";

export type EditableTarget = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

export type VirtualKeyboardKey =
  | { type: "character"; label: string; value: string }
  | { type: "shift"; label: string }
  | { type: "toggle-layer"; label: string }
  | { type: "backspace"; label: string }
  | { type: "space"; label: string }
  | { type: "clear"; label: string }
  | { type: "enter"; label: string }
  | { type: "cursor-left"; label: string }
  | { type: "cursor-right"; label: string };

export type VirtualKeyboardLayer = "alphabetic" | "symbols";

export type VirtualKeyboardLayoutMode = "floating" | "avoiding";

export type VirtualKeyboardLayoutKey = VirtualKeyboardKey & {
  column: number;
  row: number;
  columnSpan?: number;
  rowSpan?: number;
};

export type VirtualKeyboardKeyPosition = {
  centerColumn: number;
  centerRow: number;
};

export const VIRTUAL_KEYBOARD_LAYER_ID = "big-picture-virtual-keyboard-layer";

export const VIRTUAL_KEYBOARD_REGION_ID = "big-picture-virtual-keyboard";

export const VIRTUAL_KEYBOARD_MAX_WIDTH = 1200;

export const VIRTUAL_KEYBOARD_HORIZONTAL_GUTTER = 64;

export const VIRTUAL_KEYBOARD_FALLBACK_DOCK_HEIGHT = 480;

export const VIRTUAL_KEYBOARD_SETTLE_DELAY_MS = 250;

export const VIRTUAL_KEYBOARD_SUBMIT_ON_ENTER_ANCHOR =
  'form[data-virtual-keyboard-enter="submit"]';

export const VIRTUAL_KEYBOARD_LEFT_SIDE_ANCHOR = '[data-virtual-keyboard-side="left"]';

export const VIRTUAL_KEYBOARD_FIRST_KEY_ID = "big-picture-virtual-keyboard-key-1";

export const VIRTUAL_KEYBOARD_BACKSPACE_KEY_ID =
  "big-picture-virtual-keyboard-key-backspace";

export const VIRTUAL_KEYBOARD_ENTER_KEY_ID = "big-picture-virtual-keyboard-key-enter";

export const VIRTUAL_KEYBOARD_TOGGLE_LAYER_KEY_ID =
  "big-picture-virtual-keyboard-key-toggle-layer";

export const VIRTUAL_KEYBOARD_DISMISS_EVENT = "big-picture-virtual-keyboard-dismiss";

export const VIRTUAL_KEYBOARD_COLUMNS = 11;

export const VIRTUAL_KEYBOARD_AVOIDANCE_MARGIN = 24;

export const TEXTUAL_INPUT_TYPES = new Set([
  "",
  "email",
  "number",
  "password",
  "search",
  "tel",
  "text",
  "url",
]);

export const ALPHABETIC_KEY_LAYOUT: VirtualKeyboardLayoutKey[] = [
  ..."1234567890".split("").map((value, index) => ({
    type: "character" as const,
    label: value,
    value,
    row: 1,
    column: index + 1,
  })),
  { type: "backspace", label: "⌫", row: 1, column: 11 },
  ..."qwertyuiop".split("").map((value, index) => ({
    type: "character" as const,
    label: value,
    value,
    row: 2,
    column: index + 1,
  })),
  { type: "clear", label: "Clear", row: 2, column: 11 },
  ..."asdfghjkl/".split("").map((value, index) => ({
    type: "character" as const,
    label: value,
    value,
    row: 3,
    column: index + 1,
  })),
  { type: "enter", label: "Enter", row: 3, column: 11, rowSpan: 2 },
  { type: "shift", label: "Shift", row: 4, column: 1 },
  ..."zxcvbnm,.".split("").map((value, index) => ({
    type: "character" as const,
    label: value,
    value,
    row: 4,
    column: index + 2,
  })),
  { type: "toggle-layer", label: "123#", row: 5, column: 1, columnSpan: 2 },
  { type: "space", label: "Space", row: 5, column: 3, columnSpan: 7 },
  { type: "cursor-left", label: "←", row: 5, column: 10 },
  { type: "cursor-right", label: "→", row: 5, column: 11 },
];

export const SYMBOLS_KEY_LAYOUT: VirtualKeyboardLayoutKey[] = [
  ..."1234567890".split("").map((value, index) => ({
    type: "character" as const,
    label: value,
    value,
    row: 1,
    column: index + 1,
  })),
  { type: "backspace", label: "⌫", row: 1, column: 11 },
  ..."@#$%&*()-+".split("").map((value, index) => ({
    type: "character" as const,
    label: value,
    value,
    row: 2,
    column: index + 1,
  })),
  { type: "clear", label: "Clear", row: 2, column: 11 },
  ...["!", "?", ":", ";", "'", '"', "/", "\\", "_", "="].map(
    (value, index) => ({
      type: "character" as const,
      label: value,
      value,
      row: 3,
      column: index + 1,
    })
  ),
  { type: "enter", label: "Enter", row: 3, column: 11, rowSpan: 2 },
  ...["[", "]", "{", "}", "<", ">", ",", ".", "|", "~"].map((value, index) => ({
    type: "character" as const,
    label: value,
    value,
    row: 4,
    column: index + 1,
  })),
  { type: "toggle-layer", label: "ABC", row: 5, column: 1, columnSpan: 2 },
  { type: "space", label: "Space", row: 5, column: 3, columnSpan: 7 },
  { type: "cursor-left", label: "←", row: 5, column: 10 },
  { type: "cursor-right", label: "→", row: 5, column: 11 },
];

export function getKeyId(key: VirtualKeyboardKey) {
  if (key.type === "character") {
    return `big-picture-virtual-keyboard-key-${key.value}`;
  }

  if (key.type === "toggle-layer") {
    return VIRTUAL_KEYBOARD_TOGGLE_LAYER_KEY_ID;
  }

  return `big-picture-virtual-keyboard-key-${key.type}`;
}

export function getKeyStyle(key: VirtualKeyboardLayoutKey) {
  return {
    "--virtual-keyboard-key-column": key.column,
    "--virtual-keyboard-key-row": key.row,
    "--virtual-keyboard-key-column-span": key.columnSpan ?? 1,
    "--virtual-keyboard-key-row-span": key.rowSpan ?? 1,
  } as CSSProperties;
}

export function getKeyPosition(key: VirtualKeyboardLayoutKey) {
  return {
    centerColumn: key.column + ((key.columnSpan ?? 1) - 1) / 2,
    centerRow: key.row + ((key.rowSpan ?? 1) - 1) / 2,
  };
}

export function getKeyShortcutLabel(
  key: VirtualKeyboardKey,
  layer: VirtualKeyboardLayer
) {
  if (key.type === "backspace") return "X";
  if (key.type === "space") return "Y";
  if (key.type === "shift" && layer === "alphabetic") return "L3";
  if (key.type === "toggle-layer") return "R3";
  if (key.type === "enter") return "RT";
  if (key.type === "cursor-left") return "LB";
  if (key.type === "cursor-right") return "RB";

  return null;
}

export function findLayoutKeyById(
  layout: VirtualKeyboardLayoutKey[],
  focusId: string | null
) {
  if (!focusId) return null;

  return layout.find((key) => getKeyId(key) === focusId) ?? null;
}

export function findClosestLayoutKeyByPosition(
  layout: VirtualKeyboardLayoutKey[],
  position: VirtualKeyboardKeyPosition
) {
  return layout.reduce<VirtualKeyboardLayoutKey | null>((closest, key) => {
    if (!closest) return key;

    const keyPosition = getKeyPosition(key);
    const closestPosition = getKeyPosition(closest);
    const keyDistance =
      (keyPosition.centerColumn - position.centerColumn) ** 2 +
      (keyPosition.centerRow - position.centerRow) ** 2;
    const closestDistance =
      (closestPosition.centerColumn - position.centerColumn) ** 2 +
      (closestPosition.centerRow - position.centerRow) ** 2;

    return keyDistance < closestDistance ? key : closest;
  }, null);
}

export function getCoveredIndexes(start: number, span = 1) {
  return Array.from({ length: span }, (_, index) => start + index);
}

export function setBoundaryNavigationOverride(
  candidates: Record<
    string,
    Partial<Record<FocusDirection, { score: number; targetId: string }>>
  >,
  sourceId: string,
  direction: FocusDirection,
  targetId: string,
  score: number
) {
  if (sourceId === targetId) return;

  const currentCandidate = candidates[sourceId]?.[direction];

  if (currentCandidate && currentCandidate.score <= score) {
    return;
  }

  candidates[sourceId] = {
    ...candidates[sourceId],
    [direction]: { score, targetId },
  };
}
