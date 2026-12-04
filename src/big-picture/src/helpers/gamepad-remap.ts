import type {
  ControllerProfile,
  LogicalGamepadBindings,
  SwitchButton,
} from "@types";

export const ALL_LOGICAL_BUTTONS: readonly SwitchButton[] = [
  "ZL",
  "L",
  "Minus",
  "Capture",
  "L3",
  "Up",
  "Left",
  "Down",
  "Right",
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

/** Complete W3C + Extended HID button index map (supports Xbox, DualSense, DS4, Switch Pro, 8BitDo & Paddles). */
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
  18: "paddle1",
  19: "paddle2",
  20: "paddle3",
  21: "paddle4",
};

export function mapGamepadIndexToPhysical(index: number): string {
  return STANDARD_GAMEPAD_INDEX_TO_ELEMENT[index] ?? `extraButton_${index}`;
}

/**
 * Builds a clean LogicalGamepadBindings map from a profile, preferring `logicalBindings`
 * and seamlessly falling back to legacy `gamepadBindings` (physical -> logical).
 */
export function normalizeLogicalBindings(
  profile?: Pick<ControllerProfile, "logicalBindings" | "gamepadBindings"> | null
): LogicalGamepadBindings {
  const result: LogicalGamepadBindings = {};
  if (!profile) return result;

  if (profile.logicalBindings && Object.keys(profile.logicalBindings).length > 0) {
    for (const [btn, list] of Object.entries(profile.logicalBindings)) {
      if (!Array.isArray(list)) continue;
      const deduped = Array.from(
        new Set(list.filter((item): item is string => typeof item === "string" && item.length > 0))
      );
      result[btn as SwitchButton] = deduped;
    }
    return result;
  }

  for (const [phys, btn] of Object.entries(profile.gamepadBindings ?? {})) {
    if (!phys || !btn) continue;
    const list = result[btn] ?? [];
    if (!list.includes(phys)) {
      result[btn] = [...list, phys];
    }
  }
  return result;
}

export type LogicalRemapMode = "replace" | "append" | "remove" | "clear";

/**
 * Free-form professional remapper:
 * - "replace": assigns `physicalElement` to `target` WITHOUT removing it from other targets (enables 1-to-N).
 * - "append": adds `physicalElement` alongside existing bindings on `target` (enables N-to-1).
 * - "remove": removes a specific `physicalElement` from `target`.
 * - "clear": unbinds `target` completely (`None`).
 */
export function setLogicalBinding(
  current: LogicalGamepadBindings | undefined,
  target: SwitchButton,
  physicalElement: string | null,
  mode: LogicalRemapMode = "replace"
): LogicalGamepadBindings {
  const next: LogicalGamepadBindings = {};
  for (const [k, v] of Object.entries(current ?? {})) {
    next[k as SwitchButton] = Array.isArray(v) ? [...v] : [];
  }

  if (mode === "clear" || !physicalElement || physicalElement === "none") {
    next[target] = [];
    return next;
  }

  const existing = next[target] ?? [];

  if (mode === "remove") {
    next[target] = existing.filter((el) => el !== physicalElement);
    return next;
  }

  if (mode === "append") {
    next[target] = existing.includes(physicalElement)
      ? existing
      : [...existing, physicalElement];
    return next;
  }

  // "replace": free mode — never steals or swaps another logical target's binding
  next[target] = [physicalElement];
  return next;
}

/**
 * Synchronizes a legacy `Record<string, SwitchButton>` from `LogicalGamepadBindings`
 * for backward compatibility with older consumers.
 */
export function syncLegacyGamepadBindings(
  logical: LogicalGamepadBindings
): Record<string, SwitchButton> {
  const legacy: Record<string, SwitchButton> = {};
  for (const [btn, physList] of Object.entries(logical)) {
    if (!Array.isArray(physList)) continue;
    for (const phys of physList) {
      if (phys && !(phys in legacy)) {
        legacy[phys] = btn as SwitchButton;
      }
    }
  }
  return legacy;
}

/** Counts how many logical targets currently share each physical button (for ×2 / ×3 badges). */
export function countPhysicalUsage(
  logical: LogicalGamepadBindings | undefined
): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!logical) return counts;
  for (const physList of Object.values(logical)) {
    if (!Array.isArray(physList)) continue;
    for (const phys of physList) {
      counts[phys] = (counts[phys] ?? 0) + 1;
    }
  }
  return counts;
}

/** Swaps A↔B and X↔Y logical bindings cleanly (preserving multi-bindings). */
export function swapFaceLogicalBindings(
  logical: LogicalGamepadBindings
): LogicalGamepadBindings {
  return {
    ...logical,
    A: [...(logical.B ?? ["buttonA"])],
    B: [...(logical.A ?? ["buttonB"])],
    X: [...(logical.Y ?? ["buttonX"])],
    Y: [...(logical.X ?? ["buttonY"])],
  };
}

/**
 * Legacy 1-to-1 swap helper retained for backward compatibility.
 */
export function applyGamepadRemap(
  bindings: Record<string, SwitchButton> | undefined,
  pressedPhys: string,
  targetSwitch: SwitchButton
): Record<string, SwitchButton> {
  const next: Record<string, SwitchButton> = { ...(bindings ?? {}) };
  const prevOwner = Object.entries(next).find(
    ([phys, btn]) => btn === targetSwitch && phys !== pressedPhys
  )?.[0];
  const displacedAction = next[pressedPhys];

  next[pressedPhys] = targetSwitch;

  if (prevOwner) {
    if (displacedAction && displacedAction !== targetSwitch) {
      next[prevOwner] = displacedAction;
    } else {
      delete next[prevOwner];
    }
  }

  return next;
}
