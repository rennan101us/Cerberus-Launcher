import { GameControllerIcon, KeyboardIcon } from "@phosphor-icons/react";
import type { SwitchButton } from "@types";

export type MainTab = "gamepad" | "keyboard";

export type ListenTarget =
  | SwitchButton
  | "move_up"
  | "move_down"
  | "move_left"
  | "move_right"
  | null;

export const TAB_ITEMS = [
  {
    value: "gamepad" as const,
    label: "Controle (Gamepad)",
    icon: <GameControllerIcon size={16} />,
  },
  {
    value: "keyboard" as const,
    label: "Teclado & Mouse (Switch 1 / 2)",
    icon: <KeyboardIcon size={16} />,
  },
];

export const CODE_TO_MAC_KEYCODE: Record<string, number> = {
  KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyH: 4, KeyG: 5, KeyZ: 6, KeyX: 7,
  KeyC: 8, KeyV: 9, KeyB: 11, KeyQ: 12, KeyW: 13, KeyE: 14, KeyR: 15,
  KeyY: 16, KeyT: 17, Digit1: 18, Digit2: 19, Digit3: 20, Digit4: 21,
  Digit6: 22, Digit5: 23, Equal: 24, Digit9: 25, Digit7: 26, Minus: 27,
  Digit8: 28, Digit0: 29, BracketRight: 30, KeyO: 31, KeyU: 32,
  BracketLeft: 33, KeyI: 34, KeyP: 35, Enter: 36, KeyL: 37, KeyJ: 38,
  Quote: 39, KeyK: 40, Semicolon: 41, Backslash: 42, Comma: 43, Slash: 44,
  KeyN: 45, KeyM: 46, Period: 47, Tab: 48, Space: 49, Backquote: 50,
  Backspace: 51, Escape: 53, ShiftLeft: 56, ControlLeft: 59, AltLeft: 58,
  ShiftRight: 60, AltRight: 61, ControlRight: 62,
  ArrowLeft: 123, ArrowRight: 124, ArrowDown: 125, ArrowUp: 126,
};

export const MAC_KEYCODE_TO_LABEL: Record<number, string> = {
  0: "A", 1: "S", 2: "D", 3: "F", 4: "H", 5: "G", 6: "Z", 7: "X", 8: "C",
  9: "V", 11: "B", 12: "Q", 13: "W", 14: "E", 15: "R", 16: "Y", 17: "T",
  18: "1", 19: "2", 20: "3", 21: "4", 22: "6", 23: "5", 24: "=", 25: "9",
  26: "7", 27: "-", 28: "8", 29: "0", 30: "]", 31: "O", 32: "U", 33: "[",
  34: "I", 35: "P", 36: "Enter", 37: "L", 38: "J", 39: "'", 40: "K",
  41: ";", 42: "\\", 43: ",", 44: "/", 45: "N", 46: "M", 47: ".", 48: "Tab",
  49: "Space", 50: "`", 51: "Bksp", 53: "Esc", 56: "LShift", 58: "LAlt",
  59: "LCtrl", 60: "RShift", 61: "RAlt", 62: "RCtrl", 123: "←", 124: "→",
  125: "↓", 126: "↑",
  1000: "Mouse Esq", 1001: "Mouse Meio", 1002: "Mouse Dir",
  1003: "Mouse 4", 1004: "Mouse 5",
};

export const MOUSE_BUTTON_TO_CODE: Record<number, number> = {
  0: 1000,
  1: 1001,
  2: 1002,
  3: 1003,
  4: 1004,
};

export function formatKeyLabel(code?: number): string {
  if (typeof code !== "number") return "—";
  return MAC_KEYCODE_TO_LABEL[code] || `Key ${code}`;
}
