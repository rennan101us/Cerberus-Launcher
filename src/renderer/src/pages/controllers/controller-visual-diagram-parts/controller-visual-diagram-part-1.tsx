import type { SwitchButton } from "@types";

export const PHYS_TO_SWITCH_PRO_BUTTON: Record<string, SwitchButton> = {
  leftTrigger: "ZL",
  leftShoulder: "L",
  buttonOptions: "Minus",
  leftThumbstickButton: "L3",
  "dpad.up": "Up",
  "dpad.left": "Left",
  "dpad.down": "Down",
  "dpad.right": "Right",
  rightTrigger: "ZR",
  rightShoulder: "R",
  buttonMenu: "Plus",
  buttonY: "X",
  buttonX: "Y",
  buttonB: "A",
  buttonA: "B",
  rightThumbstickButton: "R3",
  buttonShare: "Capture",
  buttonGuide: "Home",
};

export type ControllerModelId =
  | "xbox"
  | "dualsense"
  | "dualshock4"
  | "switch_pro"
  | "steam_new";

export interface ModelDefinition {
  id: ControllerModelId;
  label: string;
  subtitle: string;
  lStick: { x: number; y: number };
  rStick: { x: number; y: number };
  hotspots: Record<string, { x: number; y: number; chip: string }>;
}

export interface CalloutSpec {
  phys: string;
  side: "left" | "right";
  slotY: number;
  title: string;
}

export const SWITCH_ACTION_OPTIONS: Array<{ value: SwitchButton; label: string }> = [
  { value: "A", label: "Switch A (Leste)" },
  { value: "B", label: "Switch B (Sul)" },
  { value: "X", label: "Switch X (Norte)" },
  { value: "Y", label: "Switch Y (Oeste)" },
  { value: "L", label: "L" },
  { value: "R", label: "R" },
  { value: "ZL", label: "ZL" },
  { value: "ZR", label: "ZR" },
  { value: "L3", label: "L3 (Stick Esq)" },
  { value: "R3", label: "R3 (Stick Dir)" },
  { value: "Up", label: "D-Pad Cima" },
  { value: "Down", label: "D-Pad Baixo" },
  { value: "Left", label: "D-Pad Esquerda" },
  { value: "Right", label: "D-Pad Direita" },
  { value: "Plus", label: "+ (Start)" },
  { value: "Minus", label: "- (Select)" },
  { value: "Home", label: "Home / PS / Steam" },
  { value: "Capture", label: "Share / Capture" },
];

export const BODY_SCALE = 0.72;

export const BODY_OLD_CX = 440;

export const BODY_OLD_CY = 215;

export const BODY_NEW_CX = 480;

export const BODY_NEW_CY = 255;

export function projectHotspot(x: number, y: number) {
  return {
    x: BODY_NEW_CX + (x - BODY_OLD_CX) * BODY_SCALE,
    y: BODY_NEW_CY + (y - BODY_OLD_CY) * BODY_SCALE,
  };
}

export const CALLOUT_SPECS: CalloutSpec[] = [
  { phys: "leftTrigger", side: "left", slotY: 32, title: "LT / L2" },
  { phys: "leftShoulder", side: "left", slotY: 87, title: "LB / L1" },
  { phys: "buttonOptions", side: "left", slotY: 142, title: "Select / -" },
  { phys: "leftThumbstickButton", side: "left", slotY: 197, title: "L3" },
  { phys: "dpad.up", side: "left", slotY: 252, title: "D-Pad ↑" },
  { phys: "dpad.left", side: "left", slotY: 307, title: "D-Pad ←" },
  { phys: "dpad.down", side: "left", slotY: 362, title: "D-Pad ↓" },
  { phys: "dpad.right", side: "left", slotY: 417, title: "D-Pad →" },
  { phys: "buttonShare", side: "left", slotY: 472, title: "Share / Capture" },

  { phys: "rightTrigger", side: "right", slotY: 32, title: "RT / R2" },
  { phys: "rightShoulder", side: "right", slotY: 87, title: "RB / R1" },
  { phys: "buttonMenu", side: "right", slotY: 142, title: "Menu / +" },
  { phys: "buttonY", side: "right", slotY: 197, title: "Norte (Y/△)" },
  { phys: "buttonX", side: "right", slotY: 252, title: "Oeste (X/□)" },
  { phys: "buttonB", side: "right", slotY: 307, title: "Leste (B/○)" },
  { phys: "buttonA", side: "right", slotY: 362, title: "Sul (A/✕)" },
  { phys: "rightThumbstickButton", side: "right", slotY: 417, title: "R3" },
  { phys: "buttonGuide", side: "right", slotY: 472, title: "Guide / PS / Steam" },
];
