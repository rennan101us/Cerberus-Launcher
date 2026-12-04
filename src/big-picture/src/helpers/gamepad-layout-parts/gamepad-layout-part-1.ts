import { GamepadAxisType, GamepadButtonType } from "../../types";

export type GamepadAxisButtonDirection = "negative" | "positive";

export type GamepadPlatform = "linux" | "windows" | "mac" | "unknown";

export interface GamepadPhysicalButtonMapping {
  index: number;
  source: "button";
  type: GamepadButtonType;
}

export interface GamepadPhysicalAxisMapping {
  index: number;
  source: "axis";
  type: GamepadAxisType;
  invert?: boolean;
}

export interface GamepadAxisButtonMapping {
  axis: number;
  source: "axis-button";
  direction: GamepadAxisButtonDirection;
  type: GamepadButtonType;
  threshold?: number;
}

export interface GamepadAxisTriggerMapping {
  axis: number;
  source: "axis-trigger";
  type: GamepadButtonType;
  min?: number;
  max?: number;
  threshold?: number;
}

export type GamepadInputMapping =
  | GamepadPhysicalButtonMapping
  | GamepadPhysicalAxisMapping
  | GamepadAxisButtonMapping
  | GamepadAxisTriggerMapping;

export interface GamepadLayout {
  name: string;
  mappings: GamepadInputMapping[];
  idPatterns: RegExp[];
  platforms?: GamepadPlatform[];
}

export const STANDARD_GAMEPAD_MAPPINGS: GamepadInputMapping[] = [
  { index: 0, source: "button", type: GamepadButtonType.BUTTON_A },
  { index: 1, source: "button", type: GamepadButtonType.BUTTON_B },
  { index: 2, source: "button", type: GamepadButtonType.BUTTON_X },
  { index: 3, source: "button", type: GamepadButtonType.BUTTON_Y },
  { index: 4, source: "button", type: GamepadButtonType.LEFT_BUMPER },
  { index: 5, source: "button", type: GamepadButtonType.RIGHT_BUMPER },
  { index: 6, source: "button", type: GamepadButtonType.LEFT_TRIGGER },
  { index: 7, source: "button", type: GamepadButtonType.RIGHT_TRIGGER },
  { index: 8, source: "button", type: GamepadButtonType.BACK },
  { index: 9, source: "button", type: GamepadButtonType.START },
  { index: 10, source: "button", type: GamepadButtonType.LEFT_STICK_PRESS },
  { index: 11, source: "button", type: GamepadButtonType.RIGHT_STICK_PRESS },
  { index: 12, source: "button", type: GamepadButtonType.DPAD_UP },
  { index: 13, source: "button", type: GamepadButtonType.DPAD_DOWN },
  { index: 14, source: "button", type: GamepadButtonType.DPAD_LEFT },
  { index: 15, source: "button", type: GamepadButtonType.DPAD_RIGHT },
  { index: 16, source: "button", type: GamepadButtonType.HOME },
  { index: 0, source: "axis", type: GamepadAxisType.LEFT_STICK_X },
  { index: 1, source: "axis", type: GamepadAxisType.LEFT_STICK_Y },
  { index: 2, source: "axis", type: GamepadAxisType.RIGHT_STICK_X },
  { index: 3, source: "axis", type: GamepadAxisType.RIGHT_STICK_Y },
];

export const PLAYSTATION_GAMEPAD_MAPPINGS: GamepadInputMapping[] = [
  ...STANDARD_GAMEPAD_MAPPINGS,
  { index: 17, source: "button", type: GamepadButtonType.TRACKPAD },
];

export const LINUX_XINPUT_MAPPINGS: GamepadInputMapping[] = [
  { index: 0, source: "button", type: GamepadButtonType.BUTTON_A },
  { index: 1, source: "button", type: GamepadButtonType.BUTTON_B },
  { index: 2, source: "button", type: GamepadButtonType.BUTTON_X },
  { index: 3, source: "button", type: GamepadButtonType.BUTTON_Y },
  { index: 4, source: "button", type: GamepadButtonType.LEFT_BUMPER },
  { index: 5, source: "button", type: GamepadButtonType.RIGHT_BUMPER },
  { axis: 2, source: "axis-trigger", type: GamepadButtonType.LEFT_TRIGGER },
  { axis: 5, source: "axis-trigger", type: GamepadButtonType.RIGHT_TRIGGER },
  { index: 6, source: "button", type: GamepadButtonType.BACK },
  { index: 7, source: "button", type: GamepadButtonType.START },
  { index: 8, source: "button", type: GamepadButtonType.HOME },
  { index: 9, source: "button", type: GamepadButtonType.LEFT_STICK_PRESS },
  { index: 10, source: "button", type: GamepadButtonType.RIGHT_STICK_PRESS },
  {
    axis: 7,
    source: "axis-button",
    direction: "negative",
    type: GamepadButtonType.DPAD_UP,
  },
  {
    axis: 7,
    source: "axis-button",
    direction: "positive",
    type: GamepadButtonType.DPAD_DOWN,
  },
  {
    axis: 6,
    source: "axis-button",
    direction: "negative",
    type: GamepadButtonType.DPAD_LEFT,
  },
  {
    axis: 6,
    source: "axis-button",
    direction: "positive",
    type: GamepadButtonType.DPAD_RIGHT,
  },
  { index: 0, source: "axis", type: GamepadAxisType.LEFT_STICK_X },
  { index: 1, source: "axis", type: GamepadAxisType.LEFT_STICK_Y },
  { index: 3, source: "axis", type: GamepadAxisType.RIGHT_STICK_X },
  { index: 4, source: "axis", type: GamepadAxisType.RIGHT_STICK_Y },
];

export const LINUX_IBUFFALO_MAPPINGS: GamepadInputMapping[] = [
  { index: 1, source: "button", type: GamepadButtonType.BUTTON_A },
  { index: 0, source: "button", type: GamepadButtonType.BUTTON_B },
  { index: 3, source: "button", type: GamepadButtonType.BUTTON_X },
  { index: 2, source: "button", type: GamepadButtonType.BUTTON_Y },
  { index: 4, source: "button", type: GamepadButtonType.LEFT_TRIGGER },
  { index: 5, source: "button", type: GamepadButtonType.RIGHT_TRIGGER },
  { index: 6, source: "button", type: GamepadButtonType.BACK },
  { index: 7, source: "button", type: GamepadButtonType.START },
  {
    axis: 1,
    source: "axis-button",
    direction: "negative",
    type: GamepadButtonType.DPAD_UP,
  },
  {
    axis: 1,
    source: "axis-button",
    direction: "positive",
    type: GamepadButtonType.DPAD_DOWN,
  },
  {
    axis: 0,
    source: "axis-button",
    direction: "negative",
    type: GamepadButtonType.DPAD_LEFT,
  },
  {
    axis: 0,
    source: "axis-button",
    direction: "positive",
    type: GamepadButtonType.DPAD_RIGHT,
  },
];

export const LINUX_XGEAR_MAPPINGS: GamepadInputMapping[] = [
  { index: 2, source: "button", type: GamepadButtonType.BUTTON_A },
  { index: 1, source: "button", type: GamepadButtonType.BUTTON_B },
  { index: 3, source: "button", type: GamepadButtonType.BUTTON_X },
  { index: 0, source: "button", type: GamepadButtonType.BUTTON_Y },
  { index: 6, source: "button", type: GamepadButtonType.LEFT_BUMPER },
  { index: 7, source: "button", type: GamepadButtonType.RIGHT_BUMPER },
  { index: 4, source: "button", type: GamepadButtonType.LEFT_TRIGGER },
  { index: 5, source: "button", type: GamepadButtonType.RIGHT_TRIGGER },
  {
    axis: 5,
    source: "axis-button",
    direction: "negative",
    type: GamepadButtonType.DPAD_UP,
  },
  {
    axis: 5,
    source: "axis-button",
    direction: "positive",
    type: GamepadButtonType.DPAD_DOWN,
  },
  {
    axis: 4,
    source: "axis-button",
    direction: "negative",
    type: GamepadButtonType.DPAD_LEFT,
  },
  {
    axis: 4,
    source: "axis-button",
    direction: "positive",
    type: GamepadButtonType.DPAD_RIGHT,
  },
  { index: 0, source: "axis", type: GamepadAxisType.LEFT_STICK_X },
  { index: 1, source: "axis", type: GamepadAxisType.LEFT_STICK_Y },
  { index: 3, source: "axis", type: GamepadAxisType.RIGHT_STICK_X },
  { index: 2, source: "axis", type: GamepadAxisType.RIGHT_STICK_Y },
];

export const LINUX_DRAGONRISE_MAPPINGS: GamepadInputMapping[] = [
  ...STANDARD_GAMEPAD_MAPPINGS,
  {
    axis: 6,
    source: "axis-button",
    direction: "negative",
    type: GamepadButtonType.DPAD_UP,
  },
  {
    axis: 6,
    source: "axis-button",
    direction: "positive",
    type: GamepadButtonType.DPAD_DOWN,
  },
  {
    axis: 5,
    source: "axis-button",
    direction: "negative",
    type: GamepadButtonType.DPAD_LEFT,
  },
  {
    axis: 5,
    source: "axis-button",
    direction: "positive",
    type: GamepadButtonType.DPAD_RIGHT,
  },
  { index: 0, source: "axis", type: GamepadAxisType.LEFT_STICK_X },
  { index: 1, source: "axis", type: GamepadAxisType.LEFT_STICK_Y },
  { index: 3, source: "axis", type: GamepadAxisType.RIGHT_STICK_X },
  { index: 4, source: "axis", type: GamepadAxisType.RIGHT_STICK_Y },
];
