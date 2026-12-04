import type { SwitchButton } from "@types";

export const DEFAULT_FACTORY_GAMEPAD_BINDINGS: Record<string, SwitchButton> = {
  buttonB: "A",
  buttonA: "B",
  buttonY: "X",
  buttonX: "Y",
  leftShoulder: "L",
  rightShoulder: "R",
  leftTrigger: "ZL",
  rightTrigger: "ZR",
  buttonMenu: "Plus",
  buttonOptions: "Minus",
  leftThumbstickButton: "L3",
  rightThumbstickButton: "R3",
  "dpad.up": "Up",
  "dpad.down": "Down",
  "dpad.left": "Left",
  "dpad.right": "Right",
  buttonGuide: "Home",
  buttonShare: "Capture",
};

export const PLAYER_COLORS = [
  "#3b82f6", // P1 Blue
  "#ef4444", // P2 Red
  "#22c55e", // P3 Green
  "#eab308", // P4 Yellow
  "#a855f7", // P5 Purple
  "#06b6d4", // P6 Cyan
  "#f97316", // P7 Orange
  "#ec4899", // P8 Pink
];

export const SWITCH_BUTTONS: Array<{
  btn: SwitchButton;
  label: string;
  group: "face" | "shoulder" | "dpad" | "system";
}> = [
  { btn: "A", label: "A (Direita)", group: "face" },
  { btn: "B", label: "B (Baixo)", group: "face" },
  { btn: "X", label: "X (Cima)", group: "face" },
  { btn: "Y", label: "Y (Esquerda)", group: "face" },
  { btn: "L", label: "L", group: "shoulder" },
  { btn: "R", label: "R", group: "shoulder" },
  { btn: "ZL", label: "ZL", group: "shoulder" },
  { btn: "ZR", label: "ZR", group: "shoulder" },
  { btn: "L3", label: "L3 (Analógico Esq)", group: "shoulder" },
  { btn: "R3", label: "R3 (Analógico Dir)", group: "shoulder" },
  { btn: "Up", label: "D-Pad Cima", group: "dpad" },
  { btn: "Down", label: "D-Pad Baixo", group: "dpad" },
  { btn: "Left", label: "D-Pad Esquerda", group: "dpad" },
  { btn: "Right", label: "D-Pad Direita", group: "dpad" },
  { btn: "Plus", label: "+ (Start)", group: "system" },
  { btn: "Minus", label: "- (Select)", group: "system" },
  { btn: "Home", label: "Home / PS / Steam", group: "system" },
  { btn: "Capture", label: "Share / Capture", group: "system" },
];

export const GRADUAL_MAPPING_ORDER: SwitchButton[] = [
  "ZL",
  "L",
  "Minus",
  "L3",
  "Up",
  "Left",
  "Down",
  "Right",
  "ZR",
  "R",
  "Plus",
  "X",
  "Y",
  "A",
  "B",
  "R3",
];

export const STANDARD_GAMEPAD_INDEX_TO_ELEMENT: Record<number, string> = {
  0: "buttonA",
  1: "buttonB",
  2: "buttonX",
  3: "buttonY",
  4: "leftShoulder",
  5: "rightShoulder",
  6: "leftTrigger",
  7: "rightTrigger",
  8: "buttonOptions",
  9: "buttonMenu",
  10: "leftThumbstickButton",
  11: "rightThumbstickButton",
  12: "dpad.up",
  13: "dpad.down",
  14: "dpad.left",
  15: "dpad.right",
  16: "buttonGuide",
  17: "buttonShare",
  18: "buttonShare",
};

export const GAMEPAD_ELEMENT_LABELS: Record<string, string> = {
  buttonA: "Sul (A / Cross)",
  buttonB: "Leste (B / Circle)",
  buttonX: "Oeste (X / Square)",
  buttonY: "Norte (Y / Triangle)",
  leftShoulder: "LB / L1",
  rightShoulder: "RB / R1",
  leftTrigger: "LT / L2",
  rightTrigger: "RT / R2",
  buttonMenu: "Menu / Start",
  buttonOptions: "Options / Back",
  leftThumbstickButton: "L3",
  rightThumbstickButton: "R3",
  "dpad.up": "D-Pad ↑",
  "dpad.down": "D-Pad ↓",
  "dpad.left": "D-Pad ←",
  "dpad.right": "D-Pad →",
  buttonGuide: "Guide / PS / Steam",
  buttonShare: "Share / Capture",
};

export const CODE_TO_MAC_KEYCODE: Record<string, number> = {
  KeyA: 0,
  KeyS: 1,
  KeyD: 2,
  KeyF: 3,
  KeyH: 4,
  KeyG: 5,
  KeyZ: 6,
  KeyX: 7,
  KeyC: 8,
  KeyV: 9,
  KeyB: 11,
  KeyQ: 12,
  KeyW: 13,
  KeyE: 14,
  KeyR: 15,
  KeyY: 16,
  KeyT: 17,
  Digit1: 18,
  Digit2: 19,
  Digit3: 20,
  Digit4: 21,
  Digit6: 22,
  Digit5: 23,
  Equal: 24,
  Digit9: 25,
  Digit7: 26,
  Minus: 27,
  Digit8: 28,
  Digit0: 29,
  BracketRight: 30,
  KeyO: 31,
  KeyU: 32,
  BracketLeft: 33,
  KeyI: 34,
  KeyP: 35,
  Enter: 36,
  KeyL: 37,
  KeyJ: 38,
  Quote: 39,
  KeyK: 40,
  Semicolon: 41,
  Backslash: 42,
  Comma: 43,
  Slash: 44,
  KeyN: 45,
  KeyM: 46,
  Period: 47,
  Tab: 48,
  Space: 49,
  Backspace: 51,
  Escape: 53,
  ShiftLeft: 56,
  ShiftRight: 60,
  ControlLeft: 59,
  AltLeft: 58,
  ArrowLeft: 123,
  ArrowRight: 124,
  ArrowDown: 125,
  ArrowUp: 126,
};

export const MAC_KEYCODE_TO_LABEL: Record<number, string> = Object.fromEntries(
  Object.entries(CODE_TO_MAC_KEYCODE).map(([code, num]) => [
    num,
    code
      .replace(/^Key/, "")
      .replace(/^Digit/, "")
      .replace(/^Arrow/, "Seta "),
  ])
);

export const MOUSE_BUTTON_TO_CODE: Record<number, number> = {
  0: 1000, // Left Click
  1: 1001, // Middle Click
  2: 1002, // Right Click
  3: 1003, // Mouse 4 (Back)
  4: 1004, // Mouse 5 (Forward)
};

export const MOUSE_CODE_TO_LABEL: Record<number, string> = {
  1000: "Clique Esquerdo (M1)",
  1001: "Clique Meio (M3)",
  1002: "Clique Direito (M2)",
  1003: "Mouse 4 (Aux 1)",
  1004: "Mouse 5 (Aux 2)",
};
