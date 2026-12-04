import type { ControllerProfile, SwitchButton } from "@types";

export const DEFAULT_GAMEPAD_BINDINGS: Record<string, SwitchButton> = {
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
};

export const DEFAULT_KEYBOARD_BINDINGS: Record<string, SwitchButton> = {
  "14": "A", // E
  "49": "B", // Space
  "12": "X", // Q
  "15": "Y", // R
  "48": "L", // Tab
  "3": "R", // F
  "56": "ZL", // Shift
  "59": "ZR", // Control
  "36": "Plus", // Return
  "53": "Minus", // Escape
  "8": "L3", // C
  "9": "R3", // V
  "126": "Up", // Up Arrow
  "125": "Down", // Down Arrow
  "123": "Left", // Left Arrow
  "124": "Right", // Right Arrow
};

export function createBaseProfile(
  overrides: Partial<ControllerProfile> & { id: string; name: string }
): ControllerProfile {
  return {
    id: overrides.id,
    name: overrides.name,
    isDefault: overrides.isDefault ?? false,
    targetDeviceName: overrides.targetDeviceName ?? "All Gamepads",
    gamepadBindings: {
      ...DEFAULT_GAMEPAD_BINDINGS,
      ...(overrides.gamepadBindings || {}),
    },
    keyboardBindings: {
      ...DEFAULT_KEYBOARD_BINDINGS,
      ...(overrides.keyboardBindings || {}),
    },
    keyboardMovement: overrides.keyboardMovement ?? {
      up: 13, // W
      left: 0, // A
      down: 1, // S
      right: 2, // D
    },
    analogDeadzone: overrides.analogDeadzone ?? 0.1,
    mouseMode: overrides.mouseMode ?? "auto",
    mouseAsRightStick: overrides.mouseAsRightStick ?? true,
    mouseSensitivity: overrides.mouseSensitivity ?? 5.0,
    mouseInvertX: overrides.mouseInvertX ?? false,
    mouseInvertY: overrides.mouseInvertY ?? false,
    mouseRightStickMode: overrides.mouseRightStickMode ?? "cursorLock",
    mouseSwitch2Enabled: overrides.mouseSwitch2Enabled ?? true,
    mouseSwitch2PointerSpeed: overrides.mouseSwitch2PointerSpeed ?? 1.0,
    mouseSwitch2LockCursor: overrides.mouseSwitch2LockCursor ?? true,
    mouseSwitch2PrimaryButton: overrides.mouseSwitch2PrimaryButton ?? "left",
    mouseSwitch2Side: overrides.mouseSwitch2Side ?? "right",
    mouseSwitch2InvertY: overrides.mouseSwitch2InvertY ?? false,
    enableRumble: overrides.enableRumble ?? true,
    rumbleStrength: overrides.rumbleStrength ?? 1.0,
    rumbleFloorBoost: overrides.rumbleFloorBoost ?? true,
    sdlDriverBackend: overrides.sdlDriverBackend ?? "auto",
  };
}

export function createFactoryProfiles(): ControllerProfile[] {
  const nintendo = createBaseProfile({
    id: "00000000-0000-0000-0000-000000000001",
    name: "Nintendo Switch (Default)",
    isDefault: true,
    targetDeviceName: "Nintendo Switch Pro Controller",
  });

  const xbox = createBaseProfile({
    id: "00000000-0000-0000-0000-000000000002",
    name: "Xbox / PC Controller",
    isDefault: false,
    targetDeviceName: "Xbox Wireless Controller",
    gamepadBindings: {
      ...DEFAULT_GAMEPAD_BINDINGS,
      buttonA: "A",
      buttonB: "B",
      buttonX: "Y",
      buttonY: "X",
    },
  });

  const playstation = createBaseProfile({
    id: "00000000-0000-0000-0000-000000000003",
    name: "PlayStation DualSense",
    isDefault: false,
    targetDeviceName: "DualSense / DualShock 4",
    gamepadBindings: {
      ...DEFAULT_GAMEPAD_BINDINGS,
      buttonA: "B",
      buttonB: "A",
      buttonX: "Y",
      buttonY: "X",
    },
  });

  const eightbitdo = createBaseProfile({
    id: "00000000-0000-0000-0000-000000000004",
    name: "8BitDo Ultimate / Xbox",
    isDefault: false,
    targetDeviceName: "8BitDo Ultimate MGX / Xbox Controller",
    sdlDriverBackend: "mfi",
    gamepadBindings: {
      ...DEFAULT_GAMEPAD_BINDINGS,
      buttonA: "A",
      buttonB: "B",
      buttonX: "Y",
      buttonY: "X",
    },
  });

  return [nintendo, xbox, playstation, eightbitdo];
}

export function profileToExportDict(
  profile: ControllerProfile,
  enableGamepadProfile = true
): Record<string, unknown> {
  return {
    name: profile.name,
    analogDeadzone: profile.analogDeadzone,
    mouseMode: profile.mouseMode,
    mouseAsRightStick:
      typeof profile.mouseAsRightStick === "boolean"
        ? profile.mouseAsRightStick
        : profile.mouseMode === "rightStick" || profile.mouseMode === "auto",
    mouseSensitivity: profile.mouseSensitivity,
    mouseInvertX: profile.mouseInvertX,
    mouseInvertY: profile.mouseInvertY,
    mouseRightStickMode: profile.mouseRightStickMode,
    mouseSwitch2Enabled: profile.mouseSwitch2Enabled,
    mouseSwitch2PointerSpeed: profile.mouseSwitch2PointerSpeed,
    mouseSwitch2LockCursor: profile.mouseSwitch2LockCursor,
    mouseSwitch2PrimaryButton: profile.mouseSwitch2PrimaryButton,
    mouseSwitch2Side: profile.mouseSwitch2Side,
    mouseSwitch2InvertY: profile.mouseSwitch2InvertY,
    enableRumble: profile.enableRumble,
    rumbleStrength: profile.rumbleStrength,
    rumbleFloorBoost: profile.rumbleFloorBoost,
    sdlDriverBackend: profile.sdlDriverBackend || "auto",
    enableGamepadProfile,
    gamepad: enableGamepadProfile ? profile.gamepadBindings : {},
    logicalBindings: enableGamepadProfile ? profile.logicalBindings || {} : {},
    keyboard: profile.keyboardBindings,
    keyboardMovement: profile.keyboardMovement,
    mouseBindings: profile.mouseBindings || {},
    extraButtons: profile.extraButtons || [],
  };
}
