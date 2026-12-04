import type { ControllerModelId, SwitchButton } from "@types";

export type ConcreteControllerModelId = Exclude<ControllerModelId, "auto">;

export interface ControllerModelSpec {
  id: ConcreteControllerModelId;
  label: string;
  subtitle: string;
  isSymmetrical: boolean;
  labels: Record<string, string>;
  logicalTitles: Record<SwitchButton, string>;
}

const DEFAULT_PHYSICAL_LABELS: Record<string, string> = {
  none: "Nenhum (Desvinculado)",
  leftTrigger: "LT / L2 / ZL",
  rightTrigger: "RT / R2 / ZR",
  leftShoulder: "LB / L1 / L",
  rightShoulder: "RB / R1 / R",
  buttonOptions: "Select / View / −",
  buttonMenu: "Start / Menu / +",
  buttonGuide: "Home / Guide / PS",
  buttonShare: "Share / Capture / Touchpad",
  leftThumbstickButton: "L3 (Stick Esq)",
  rightThumbstickButton: "R3 (Stick Dir)",
  "dpad.up": "D-Pad ↑",
  "dpad.down": "D-Pad ↓",
  "dpad.left": "D-Pad ←",
  "dpad.right": "D-Pad →",
  buttonA: "Botão Sul (A / ✕ / B)",
  buttonB: "Botão Leste (B / ○ / A)",
  buttonX: "Botão Oeste (X / □ / Y)",
  buttonY: "Botão Norte (Y / △ / X)",
  paddle1: "Paddle L4 / P1",
  paddle2: "Paddle R4 / P2",
  paddle3: "Paddle L5 / P3",
  paddle4: "Paddle R5 / P4",
};

const BASE_LOGICAL_TITLES: Record<SwitchButton, string> = {
  ZL: "LT / ZL Trigger",
  L: "LB / L Bumper",
  Minus: "Select / −",
  Capture: "Share / Capture",
  L3: "Stick Esq (L3)",
  Up: "D-Pad Cima",
  Left: "D-Pad Esq",
  Down: "D-Pad Baixo",
  Right: "D-Pad Dir",
  ZR: "RT / ZR Trigger",
  R: "RB / R Bumper",
  Plus: "Start / +",
  Home: "Home / Guide",
  X: "Norte (Y / △ / X)",
  Y: "Oeste (X / □ / Y)",
  A: "Leste / Confirmar",
  B: "Sul / Voltar",
  R3: "Stick Dir (R3)",
};

export const CONTROLLER_MODELS: Record<ConcreteControllerModelId, ControllerModelSpec> = {
  xbox: {
    id: "xbox",
    label: "Xbox Series X|S / One",
    subtitle: "Assimétrico · A/B/X/Y",
    isSymmetrical: false,
    labels: {
      ...DEFAULT_PHYSICAL_LABELS,
      buttonA: "A (Sul)",
      buttonB: "B (Leste)",
      buttonX: "X (Oeste)",
      buttonY: "Y (Norte)",
      leftShoulder: "LB",
      rightShoulder: "RB",
      leftTrigger: "LT",
      rightTrigger: "RT",
      buttonOptions: "View (⧉)",
      buttonMenu: "Menu (☰)",
      buttonGuide: "Xbox Guide",
      buttonShare: "Share",
    },
    logicalTitles: {
      ...BASE_LOGICAL_TITLES,
      ZL: "LT Trigger",
      L: "LB Bumper",
      ZR: "RT Trigger",
      R: "RB Bumper",
      Minus: "View (⧉)",
      Plus: "Menu (☰)",
      Capture: "Share",
      Home: "Xbox Guide",
      A: "A (Confirmar)",
      B: "B (Voltar)",
      X: "Y (Norte)",
      Y: "X (Oeste)",
    },
  },
  dualsense: {
    id: "dualsense",
    label: "PS5 DualSense",
    subtitle: "Simétrico · ✕ ○ □ △ · Touchpad",
    isSymmetrical: true,
    labels: {
      ...DEFAULT_PHYSICAL_LABELS,
      buttonA: "✕ Cruz (Sul)",
      buttonB: "○ Círculo (Leste)",
      buttonX: "□ Quadrado (Oeste)",
      buttonY: "△ Triângulo (Norte)",
      leftShoulder: "L1",
      rightShoulder: "R1",
      leftTrigger: "L2",
      rightTrigger: "R2",
      buttonOptions: "Create",
      buttonMenu: "Options",
      buttonGuide: "Botão PS",
      buttonShare: "Touchpad / Mute",
    },
    logicalTitles: {
      ...BASE_LOGICAL_TITLES,
      ZL: "L2 Trigger",
      L: "L1 Bumper",
      ZR: "R2 Trigger",
      R: "R1 Bumper",
      Minus: "Create",
      Plus: "Options",
      Capture: "Touchpad",
      Home: "Botão PS",
      A: "○ / Confirmar",
      B: "✕ / Voltar",
      X: "△ Triângulo",
      Y: "□ Quadrado",
    },
  },
  dualshock4: {
    id: "dualshock4",
    label: "PS4 DualShock 4",
    subtitle: "Simétrico · Share / Options",
    isSymmetrical: true,
    labels: {
      ...DEFAULT_PHYSICAL_LABELS,
      buttonA: "✕ Cruz",
      buttonB: "○ Círculo",
      buttonX: "□ Quadrado",
      buttonY: "△ Triângulo",
      leftShoulder: "L1",
      rightShoulder: "R1",
      leftTrigger: "L2",
      rightTrigger: "R2",
      buttonOptions: "Share",
      buttonMenu: "Options",
      buttonGuide: "Botão PS",
      buttonShare: "Touchpad",
    },
    logicalTitles: {
      ...BASE_LOGICAL_TITLES,
      ZL: "L2 Trigger",
      L: "L1 Bumper",
      ZR: "R2 Trigger",
      R: "R1 Bumper",
      Minus: "Share",
      Plus: "Options",
      Capture: "Touchpad",
      Home: "Botão PS",
      A: "○ / Confirmar",
      B: "✕ / Voltar",
      X: "△ Triângulo",
      Y: "□ Quadrado",
    },
  },
  switch_pro: {
    id: "switch_pro",
    label: "Nintendo Switch Pro",
    subtitle: "Layout Nativo Nintendo A/B/X/Y",
    isSymmetrical: false,
    labels: {
      ...DEFAULT_PHYSICAL_LABELS,
      buttonA: "B (Sul)",
      buttonB: "A (Leste)",
      buttonX: "Y (Oeste)",
      buttonY: "X (Norte)",
      leftShoulder: "L",
      rightShoulder: "R",
      leftTrigger: "ZL",
      rightTrigger: "ZR",
      buttonOptions: "− Minus",
      buttonMenu: "+ Plus",
      buttonGuide: "Home (⌂)",
      buttonShare: "Capture (⊡)",
    },
    logicalTitles: {
      ...BASE_LOGICAL_TITLES,
      ZL: "ZL Trigger",
      L: "L Bumper",
      ZR: "ZR Trigger",
      R: "R Bumper",
      Minus: "− Minus",
      Plus: "+ Plus",
      Capture: "Capture",
      Home: "Home",
      A: "A Button",
      B: "B Button",
      X: "X Button",
      Y: "Y Button",
    },
  },
  eightbitdo: {
    id: "eightbitdo",
    label: "8BitDo Ultimate / Pro",
    subtitle: "Assimétrico · Paddles P1/P2",
    isSymmetrical: false,
    labels: {
      ...DEFAULT_PHYSICAL_LABELS,
      buttonA: "A (Sul)",
      buttonB: "B (Leste)",
      buttonX: "X (Oeste)",
      buttonY: "Y (Norte)",
      leftShoulder: "LB",
      rightShoulder: "RB",
      leftTrigger: "LT",
      rightTrigger: "RT",
      buttonOptions: "− / Select",
      buttonMenu: "+ / Start",
      buttonGuide: "8BitDo Home",
      buttonShare: "Star / Capture",
      paddle1: "Paddle P1 (Esq)",
      paddle2: "Paddle P2 (Dir)",
    },
    logicalTitles: {
      ...BASE_LOGICAL_TITLES,
      ZL: "LT Trigger",
      L: "LB Bumper",
      ZR: "RT Trigger",
      R: "RB Bumper",
      Capture: "Star / Capture",
      Home: "8BitDo Home",
    },
  },
  steam_new: {
    id: "steam_new",
    label: "Steam / Genérico HID",
    subtitle: "Universal · Todos os Botões",
    isSymmetrical: false,
    labels: DEFAULT_PHYSICAL_LABELS,
    logicalTitles: BASE_LOGICAL_TITLES,
  },
};

export const MODEL_SELECTOR_OPTIONS: Array<{ value: ControllerModelId; label: string }> = [
  { value: "auto", label: "Auto (Detectar Controle)" },
  { value: "xbox", label: "Xbox Series X|S / One" },
  { value: "dualsense", label: "PS5 DualSense" },
  { value: "dualshock4", label: "PS4 DualShock 4" },
  { value: "switch_pro", label: "Nintendo Switch Pro" },
  { value: "eightbitdo", label: "8BitDo Ultimate / Pro" },
  { value: "steam_new", label: "Steam / Genérico HID" },
];

export function resolveControllerModel(
  selected: ControllerModelId | undefined,
  connectedName: string | null
): ConcreteControllerModelId {
  if (selected && selected !== "auto" && selected in CONTROLLER_MODELS) {
    return selected;
  }
  const name = (connectedName ?? "").toLowerCase();
  if (name.includes("dualsense") || name.includes("ps5")) return "dualsense";
  if (name.includes("dualshock") || name.includes("ps4") || name.includes("054c")) return "dualshock4";
  if (name.includes("8bitdo") || name.includes("2dc8")) return "eightbitdo";
  if (name.includes("nintendo") || name.includes("pro controller") || name.includes("joy-con")) return "switch_pro";
  if (name.includes("xbox") || name.includes("xinput") || name.includes("045e")) return "xbox";
  return "xbox";
}

export function formatPhysicalLabel(
  phys: string | undefined,
  modelId: ConcreteControllerModelId
): string {
  if (!phys || phys === "none") return "Nenhum";
  const spec = CONTROLLER_MODELS[modelId];
  if (spec.labels[phys]) return spec.labels[phys];
  if (phys.startsWith("extraButton_")) {
    return `Botão Extra #${phys.replace("extraButton_", "")}`;
  }
  return phys;
}

export function getAllPhysicalOptions(
  modelId: ConcreteControllerModelId,
  extraDetected: string[] = []
): Array<{ value: string; label: string }> {
  const orderedKeys = [
    "none",
    "buttonA",
    "buttonB",
    "buttonX",
    "buttonY",
    "leftShoulder",
    "rightShoulder",
    "leftTrigger",
    "rightTrigger",
    "buttonOptions",
    "buttonMenu",
    "buttonGuide",
    "buttonShare",
    "leftThumbstickButton",
    "rightThumbstickButton",
    "dpad.up",
    "dpad.down",
    "dpad.left",
    "dpad.right",
    "paddle1",
    "paddle2",
    "paddle3",
    "paddle4",
  ];

  const extras = Array.from(new Set(extraDetected)).filter(
    (k) => !orderedKeys.includes(k)
  );

  return [...orderedKeys, ...extras].map((key) => ({
    value: key,
    label: formatPhysicalLabel(key, modelId),
  }));
}

export const LEFT_COLUMN_BUTTONS: readonly SwitchButton[] = [
  "ZL",
  "L",
  "Minus",
  "Capture",
  "L3",
  "Up",
  "Left",
  "Down",
  "Right",
];

export const RIGHT_COLUMN_BUTTONS: readonly SwitchButton[] = [
  "ZR",
  "R",
  "Plus",
  "Home",
  "X",
  "Y",
  "A",
  "B",
  "R3",
];

export const DEFAULT_PHYSICAL_FOR_LOGICAL: Record<SwitchButton, string> = {
  A: "buttonB",
  B: "buttonA",
  X: "buttonY",
  Y: "buttonX",
  L: "leftShoulder",
  R: "rightShoulder",
  ZL: "leftTrigger",
  ZR: "rightTrigger",
  Plus: "buttonMenu",
  Minus: "buttonOptions",
  L3: "leftThumbstickButton",
  R3: "rightThumbstickButton",
  Up: "dpad.up",
  Down: "dpad.down",
  Left: "dpad.left",
  Right: "dpad.right",
  Home: "buttonGuide",
  Capture: "buttonShare",
};
