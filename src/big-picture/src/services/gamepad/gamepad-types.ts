import type {
  GamepadAxisDirection,
  GamepadAxisType,
  GamepadButtonPressEvent,
  GamepadButtonType,
  GamepadStickMoveEvent,
  GamepadStickSide,
} from "../../types";

export interface ButtonRawState {
  pressed: boolean;
  value: number;
  lastUpdated: number;
}

export interface AxisRawState {
  value: number;
  lastUpdated: number;
}

export interface GamepadRawState {
  name: string;
  layout: string;
  buttons: Map<GamepadButtonType, ButtonRawState>;
  axes: Map<GamepadAxisType, AxisRawState>;
}

export interface GamepadStickState {
  position: { x: number; y: number };
  direction: GamepadAxisDirection | null;
  repeatTimer: number | null;
  lastMoveTime: number;
}

export type GamepadStickStateSet = Record<GamepadStickSide, GamepadStickState>;
export type GamepadRegistry = Map<number, globalThis.Gamepad>;
export type ButtonPressCallback = (event: GamepadButtonPressEvent) => void;
export type StickMoveCallback = (event: GamepadStickMoveEvent) => void;
export type ButtonPressCallbacks = Map<
  GamepadButtonType,
  Set<ButtonPressCallback>
>;
export type StickMoveCallbacks = Map<
  GamepadStickSide,
  Map<GamepadAxisDirection, Set<StickMoveCallback>>
>;

export type GamepadInputDescriptor =
  | {
      kind: "button";
      button: GamepadButtonType;
    }
  | {
      kind: "stick";
      side: GamepadStickSide;
      direction: GamepadAxisDirection;
    };

export type GamepadEchoRecord = {
  gamepadIndex: number;
  hardwareKey: string;
  signatureKey: string;
  acceptedAt: number;
};

export type RepeatLane = "horizontal" | "vertical";
export type ButtonRepeatTimers = Map<GamepadButtonType, number>;
export type RepeatLaneOwners = Map<RepeatLane, GamepadInputDescriptor>;
export type RepeatLaneCandidates = Map<RepeatLane, GamepadInputDescriptor[]>;
export type StickPosition = { x: number; y: number };
export type StickPositions = Record<GamepadStickSide, StickPosition>;
