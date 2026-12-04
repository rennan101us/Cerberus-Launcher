import { GamepadButtonType, GamepadAxisDirection, GamepadStickSide, GamepadInputEventMeta } from "../../types";
import type { ButtonRepeatTimers, GamepadInputDescriptor, GamepadStickState, GamepadStickStateSet, RepeatLane, RepeatLaneCandidates, RepeatLaneOwners } from "../gamepad/gamepad-types";
import { GamepadServiceLayer1 } from "./gamepad.service-layer-1";
import { Vector2D } from "./gamepad.service-shared";

export class GamepadServiceLayer2 extends GamepadServiceLayer1 {
  protected triggerButtonPressCallbacks(
    gamepadIndex: number,
    type: GamepadButtonType,
    meta: GamepadInputEventMeta
  ): void {
    this.anyButtonPressCallbacks.forEach((callback) => {
      try {
        callback();
      } catch (error) {
        console.error("Error in any-button-press callback:", error);
      }
    });

    const callbacks = this.buttonPressCallbacks.get(type);
    if (!callbacks) return;

    callbacks.forEach((callback) => {
      try {
        callback({
          gamepadIndex,
          button: type,
          ...meta,
        });
      } catch (error) {
        console.error(`Error in button press callback for ${type}:`, error);
      }
    });
  }

  public markGamepadActivity(now = Date.now()): void {
    this.lastGamepadActivityTime = now;
  }

  protected getRepeatLane(input: GamepadInputDescriptor): RepeatLane | null {
    if (input.kind === "button") {
      switch (input.button) {
        case GamepadButtonType.DPAD_LEFT:
        case GamepadButtonType.DPAD_RIGHT:
        case GamepadButtonType.LEFT_BUMPER:
        case GamepadButtonType.RIGHT_BUMPER:
          return "horizontal";
        case GamepadButtonType.DPAD_UP:
        case GamepadButtonType.DPAD_DOWN:
          return "vertical";
        default:
          return null;
      }
    }

    switch (input.direction) {
      case GamepadAxisDirection.LEFT:
      case GamepadAxisDirection.RIGHT:
        return "horizontal";
      case GamepadAxisDirection.UP:
      case GamepadAxisDirection.DOWN:
        return "vertical";
      default:
        return null;
    }
  }

  protected getRepeatOwners(gamepadIndex: number): RepeatLaneOwners {
    let owners = this.repeatOwnersByGamepad.get(gamepadIndex);

    if (!owners) {
      owners = new Map();
      this.repeatOwnersByGamepad.set(gamepadIndex, owners);
    }

    return owners;
  }

  protected getRepeatCandidates(gamepadIndex: number): RepeatLaneCandidates {
    let candidates = this.repeatCandidatesByGamepad.get(gamepadIndex);

    if (!candidates) {
      candidates = new Map();
      this.repeatCandidatesByGamepad.set(gamepadIndex, candidates);
    }

    return candidates;
  }

  protected isSameInputDescriptor(
    left: GamepadInputDescriptor,
    right: GamepadInputDescriptor
  ): boolean {
    if (left.kind !== right.kind) return false;

    if (left.kind === "button" && right.kind === "button") {
      return left.button === right.button;
    }

    if (left.kind === "stick" && right.kind === "stick") {
      return left.side === right.side && left.direction === right.direction;
    }

    return false;
  }

  protected clearButtonRepeatTimer(
    gamepadIndex: number,
    type: GamepadButtonType
  ): void {
    const timers = this.buttonRepeatTimersByGamepad.get(gamepadIndex);

    if (!timers) return;

    const timer = timers.get(type);

    if (timer === undefined) return;

    globalThis.window.clearTimeout(timer);
    timers.delete(type);

    if (timers.size === 0) {
      this.buttonRepeatTimersByGamepad.delete(gamepadIndex);
    }
  }

  protected clearStickTimer(stickState: GamepadStickState) {
    if (stickState.repeatTimer !== null) {
      globalThis.window.clearTimeout(stickState.repeatTimer);
      stickState.repeatTimer = null;
    }
  }

  protected createInitialStickState(): GamepadStickState {
    return {
      position: new Vector2D(0, 0),
      direction: null,
      repeatTimer: null,
      lastMoveTime: Date.now(),
    };
  }

  protected createInitialStickStateSet(): GamepadStickStateSet {
    return {
      left: this.createInitialStickState(),
      right: this.createInitialStickState(),
    };
  }

  protected getStickState(
    gamepadIndex: number,
    side: GamepadStickSide
  ): GamepadStickState {
    let stickStateSet = this.stickStatesByGamepad.get(gamepadIndex);

    if (!stickStateSet) {
      stickStateSet = this.createInitialStickStateSet();
      this.stickStatesByGamepad.set(gamepadIndex, stickStateSet);
    }

    return stickStateSet[side];
  }

  protected clearRepeatForInput(
    gamepadIndex: number,
    input: GamepadInputDescriptor
  ): void {
    if (input.kind === "button") {
      this.clearButtonRepeatTimer(gamepadIndex, input.button);
      return;
    }

    this.clearStickTimer(this.getStickState(gamepadIndex, input.side));
  }

  protected claimRepeatOwnership(
    gamepadIndex: number,
    input: GamepadInputDescriptor
  ): void {
    const lane = this.getRepeatLane(input);

    if (!lane) return;

    const owners = this.getRepeatOwners(gamepadIndex);
    const candidates = this.getRepeatCandidates(gamepadIndex);
    const previousOwner = owners.get(lane);
    const laneCandidates = candidates.get(lane) ?? [];
    const nextLaneCandidates = laneCandidates.filter(
      (candidate) => !this.isSameInputDescriptor(candidate, input)
    );

    nextLaneCandidates.push(input);
    candidates.set(lane, nextLaneCandidates);

    if (previousOwner && !this.isSameInputDescriptor(previousOwner, input)) {
      this.clearRepeatForInput(gamepadIndex, previousOwner);
    }

    owners.set(lane, input);
  }

  protected isRepeatableButton(type: GamepadButtonType): boolean {
    return (
      type === GamepadButtonType.DPAD_UP ||
      type === GamepadButtonType.DPAD_DOWN ||
      type === GamepadButtonType.DPAD_LEFT ||
      type === GamepadButtonType.DPAD_RIGHT ||
      type === GamepadButtonType.LEFT_BUMPER ||
      type === GamepadButtonType.RIGHT_BUMPER
    );
  }

  protected getButtonRepeatTimers(gamepadIndex: number): ButtonRepeatTimers {
    let timers = this.buttonRepeatTimersByGamepad.get(gamepadIndex);

    if (!timers) {
      timers = new Map();
      this.buttonRepeatTimersByGamepad.set(gamepadIndex, timers);
    }

    return timers;
  }

  protected isButtonPressed(
    gamepadIndex: number,
    type: GamepadButtonType
  ): boolean {
    return (
      this.gamepadStates.get(gamepadIndex)?.buttons.get(type)?.pressed === true
    );
  }

  protected isRepeatOwner(
    gamepadIndex: number,
    input: GamepadInputDescriptor
  ): boolean {
    const lane = this.getRepeatLane(input);

    if (!lane) return false;

    const owners = this.repeatOwnersByGamepad.get(gamepadIndex);

    if (!owners) return false;

    const owner = owners.get(lane);

    if (!owner) return false;

    return this.isSameInputDescriptor(owner, input);
  }
}
