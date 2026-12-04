import { type ReactNode } from "react";
import type { SwitchButton } from "@types";
import type { ModelDefinition, ControllerModelId } from "./controller-visual-diagram-part-1";

export const MODEL_DEFINITIONS: ModelDefinition[] = [
  {
    id: "xbox",
    label: "Xbox Series X|S",
    subtitle: "Layout Assimétrico · Impulse Triggers",
    lStick: { x: 332, y: 174 },
    rStick: { x: 500, y: 246 },
    hotspots: {
      leftTrigger: { x: 330, y: 80, chip: "LT" },
      leftShoulder: { x: 330, y: 112, chip: "LB" },
      buttonOptions: { x: 405, y: 170, chip: "≡" },
      leftThumbstickButton: { x: 332, y: 174, chip: "LS" },
      "dpad.up": { x: 376, y: 224, chip: "↑" },
      "dpad.left": { x: 356, y: 244, chip: "←" },
      "dpad.down": { x: 376, y: 264, chip: "↓" },
      "dpad.right": { x: 396, y: 244, chip: "→" },

      rightTrigger: { x: 550, y: 80, chip: "RT" },
      rightShoulder: { x: 550, y: 112, chip: "RB" },
      buttonMenu: { x: 475, y: 170, chip: "☰" },
      buttonY: { x: 552, y: 146, chip: "Y" },
      buttonX: { x: 526, y: 172, chip: "X" },
      buttonB: { x: 578, y: 172, chip: "B" },
      buttonA: { x: 552, y: 198, chip: "A" },
      rightThumbstickButton: { x: 500, y: 246, chip: "RS" },
      buttonShare: { x: 440, y: 170, chip: "⤴" },
      buttonGuide: { x: 440, y: 134, chip: "X" },
    },
  },
  {
    id: "dualsense",
    label: "PS5 DualSense",
    subtitle: "Analógicos Simétricos · Touchpad",
    lStick: { x: 382, y: 244 },
    rStick: { x: 498, y: 244 },
    hotspots: {
      leftTrigger: { x: 332, y: 82, chip: "L2" },
      leftShoulder: { x: 332, y: 112, chip: "L1" },
      buttonOptions: { x: 368, y: 138, chip: "CRT" },
      leftThumbstickButton: { x: 382, y: 244, chip: "L3" },
      "dpad.up": { x: 326, y: 162, chip: "↑" },
      "dpad.left": { x: 306, y: 182, chip: "←" },
      "dpad.down": { x: 326, y: 202, chip: "↓" },
      "dpad.right": { x: 346, y: 182, chip: "→" },

      rightTrigger: { x: 548, y: 82, chip: "R2" },
      rightShoulder: { x: 548, y: 112, chip: "R1" },
      buttonMenu: { x: 512, y: 138, chip: "OPT" },
      buttonY: { x: 554, y: 154, chip: "△" },
      buttonX: { x: 528, y: 180, chip: "□" },
      buttonB: { x: 580, y: 180, chip: "○" },
      buttonA: { x: 554, y: 206, chip: "✕" },
      rightThumbstickButton: { x: 498, y: 244, chip: "R3" },
      buttonShare: { x: 368, y: 138, chip: "⧉" },
      buttonGuide: { x: 440, y: 218, chip: "PS" },
    },
  },
  {
    id: "dualshock4",
    label: "PS4 DualShock 4",
    subtitle: "Simétrico Clássico · Share / Options",
    lStick: { x: 384, y: 242 },
    rStick: { x: 496, y: 242 },
    hotspots: {
      leftTrigger: { x: 334, y: 84, chip: "L2" },
      leftShoulder: { x: 334, y: 112, chip: "L1" },
      buttonOptions: { x: 372, y: 140, chip: "SHR" },
      leftThumbstickButton: { x: 384, y: 242, chip: "L3" },
      "dpad.up": { x: 326, y: 164, chip: "↑" },
      "dpad.left": { x: 306, y: 184, chip: "←" },
      "dpad.down": { x: 326, y: 204, chip: "↓" },
      "dpad.right": { x: 346, y: 184, chip: "→" },

      rightTrigger: { x: 546, y: 84, chip: "R2" },
      rightShoulder: { x: 546, y: 112, chip: "R1" },
      buttonMenu: { x: 508, y: 140, chip: "OPT" },
      buttonY: { x: 554, y: 156, chip: "△" },
      buttonX: { x: 528, y: 182, chip: "□" },
      buttonB: { x: 580, y: 182, chip: "○" },
      buttonA: { x: 554, y: 208, chip: "✕" },
      rightThumbstickButton: { x: 496, y: 242, chip: "R3" },
      buttonShare: { x: 372, y: 140, chip: "SHR" },
      buttonGuide: { x: 440, y: 218, chip: "PS" },
    },
  },
  {
    id: "switch_pro",
    label: "Switch Pro",
    subtitle: "Layout Nativo Nintendo A/B/X/Y",
    lStick: { x: 334, y: 170 },
    rStick: { x: 500, y: 244 },
    hotspots: {
      leftTrigger: { x: 332, y: 82, chip: "ZL" },
      leftShoulder: { x: 332, y: 112, chip: "L" },
      buttonOptions: { x: 404, y: 156, chip: "−" },
      leftThumbstickButton: { x: 334, y: 170, chip: "L3" },
      "dpad.up": { x: 376, y: 222, chip: "↑" },
      "dpad.left": { x: 356, y: 242, chip: "←" },
      "dpad.down": { x: 376, y: 262, chip: "↓" },
      "dpad.right": { x: 396, y: 242, chip: "→" },

      rightTrigger: { x: 548, y: 82, chip: "ZR" },
      rightShoulder: { x: 548, y: 112, chip: "R" },
      buttonMenu: { x: 476, y: 156, chip: "+" },
      buttonY: { x: 552, y: 144, chip: "X" },
      buttonX: { x: 526, y: 170, chip: "Y" },
      buttonB: { x: 578, y: 170, chip: "A" },
      buttonA: { x: 552, y: 196, chip: "B" },
      rightThumbstickButton: { x: 500, y: 244, chip: "R3" },
      buttonShare: { x: 414, y: 186, chip: "▣" },
      buttonGuide: { x: 466, y: 186, chip: "⌂" },
    },
  },
  {
    id: "steam_new",
    label: "Steam Controller (Novo)",
    subtitle: "Trackpads Quadrados Duplos + Analógicos Simétricos",
    lStick: { x: 348, y: 194 },
    rStick: { x: 532, y: 194 },
    hotspots: {
      leftTrigger: { x: 318, y: 84, chip: "L2" },
      leftShoulder: { x: 318, y: 112, chip: "L1" },
      buttonOptions: { x: 400, y: 192, chip: "◫" },
      leftThumbstickButton: { x: 348, y: 194, chip: "L3" },
      "dpad.up": { x: 284, y: 158, chip: "↑" },
      "dpad.left": { x: 266, y: 176, chip: "←" },
      "dpad.down": { x: 284, y: 194, chip: "↓" },
      "dpad.right": { x: 302, y: 176, chip: "→" },

      rightTrigger: { x: 562, y: 84, chip: "R2" },
      rightShoulder: { x: 562, y: 112, chip: "R1" },
      buttonMenu: { x: 480, y: 192, chip: "☰" },
      buttonY: { x: 596, y: 154, chip: "Y" },
      buttonX: { x: 572, y: 176, chip: "X" },
      buttonB: { x: 620, y: 176, chip: "B" },
      buttonA: { x: 596, y: 198, chip: "A" },
      rightThumbstickButton: { x: 532, y: 194, chip: "R3" },
      buttonShare: { x: 400, y: 192, chip: "◫" },
      buttonGuide: { x: 440, y: 196, chip: "S" },
    },
  },
];

export interface ControllerVisualDiagramProps {
  renderModelSelector?: (value: ControllerModelId, options: { value: ControllerModelId; label: string }[], onChange: (value: ControllerModelId) => void) => ReactNode;
  connectedGamepadName?: string | null;
  gamepadBindings?: Record<string, SwitchButton>;
  analogDeadzone?: number;
  pressedElements?: ReadonlySet<string>;
  stickAxes?: { lx: number; ly: number; rx: number; ry: number };
  listeningFor:
    | SwitchButton
    | "move_up"
    | "move_down"
    | "move_left"
    | "move_right"
    | null;
  onStartListening: (
    targetSwitch:
      | SwitchButton
      | "move_up"
      | "move_down"
      | "move_left"
      | "move_right"
      | null
  ) => void;
  onAssignPhysicalBinding?: (
    physicalElement: string,
    nextSwitchButton: SwitchButton
  ) => void;
  onSwapFaceButtons?: () => void;
  onResetDefaults?: () => void;
  isKeyboardMode?: boolean;
  keyboardLabels?: Record<string, string>;
  activeKeyboardMovement?: {
    up: number;
    down: number;
    left: number;
    right: number;
  };
}

export function detectInitialModel(gamepadName: string | null): ControllerModelId {
  const lower = (gamepadName || "").toLowerCase();
  if (lower.includes("dualsense") || lower.includes("ps5")) return "dualsense";
  if (lower.includes("dualshock") || lower.includes("ps4")) return "dualshock4";
  if (
    lower.includes("pro controller") ||
    lower.includes("nintendo") ||
    lower.includes("switch")
  ) {
    return "switch_pro";
  }
  if (lower.includes("steam") || lower.includes("valve")) return "steam_new";
  return "xbox";
}
