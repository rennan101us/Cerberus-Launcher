import type { GamepadAxisButtonMapping, GamepadAxisTriggerMapping, GamepadPhysicalAxisMapping } from "../../helpers";
import { GamepadAxisType, GamepadButtonType } from "../../types";
import type { GamepadInputDescriptor, GamepadRawState, StickPositions } from "../gamepad/gamepad-types";
import { GamepadServiceLayer3 } from "./gamepad.service-layer-3";

export class GamepadServiceLayer4 extends GamepadServiceLayer3 {
  protected releaseRepeatOwnership(
    gamepadIndex: number,
    input: GamepadInputDescriptor
  ): void {
    const lane = this.getRepeatLane(input);

    if (!lane) return;

    const owners = this.repeatOwnersByGamepad.get(gamepadIndex);
    const candidates = this.repeatCandidatesByGamepad.get(gamepadIndex);

    if (!owners) return;

    const laneCandidates = candidates?.get(lane) ?? [];
    const nextLaneCandidates = laneCandidates.filter(
      (candidate) => !this.isSameInputDescriptor(candidate, input)
    );

    if (nextLaneCandidates.length > 0) {
      candidates?.set(lane, nextLaneCandidates);
    } else {
      candidates?.delete(lane);
    }

    if (candidates?.size === 0) {
      this.repeatCandidatesByGamepad.delete(gamepadIndex);
    }

    const currentOwner = owners.get(lane);

    if (!currentOwner || !this.isSameInputDescriptor(currentOwner, input)) {
      return;
    }

    const restoredOwner = [...nextLaneCandidates]
      .reverse()
      .find((candidate) => this.isInputStillActive(gamepadIndex, candidate));

    if (restoredOwner) {
      owners.set(lane, restoredOwner);
      this.resumeRepeatForInput(gamepadIndex, restoredOwner);
    } else {
      owners.delete(lane);
    }

    if (owners.size === 0) {
      this.repeatOwnersByGamepad.delete(gamepadIndex);
    }
  }

  protected updateButtonState(
    gamepadState: GamepadRawState,
    type: GamepadButtonType,
    buttonState: Pick<GamepadButton, "pressed" | "value">,
    index: number,
    now: number
  ) {
    const prevState = gamepadState.buttons.get(type);

    if (
      prevState?.pressed === buttonState.pressed &&
      prevState?.value === buttonState.value
    )
      return;

    gamepadState.buttons.set(type, {
      pressed: buttonState.pressed,
      value: buttonState.value,
      lastUpdated: now,
    });

    if (
      type === GamepadButtonType.HOME &&
      buttonState.pressed &&
      !prevState?.pressed
    ) {
      void window.electron?.returnToLauncherFromGame?.().catch(() => {});
    }

    if (!this.inputEnabled) return;

    if (buttonState.pressed && !prevState?.pressed) {
      const input = {
        kind: "button" as const,
        button: type,
      };
      const inputMeta = this.resolveGamepadInput(index, {
        allowSwitch: true,
        input,
        now,
      });

      this.triggerButtonPressCallbacks(index, type, inputMeta);

      if (inputMeta.accepted) {
        this.markGamepadActivity(now);
        this.claimRepeatOwnership(index, input);
        this.setupButtonRepeat(index, type);
      }
    }

    if (!buttonState.pressed && prevState?.pressed) {
      this.releaseRepeatOwnership(index, {
        kind: "button",
        button: type,
      });
      this.clearButtonRepeatTimer(index, type);
    }
  }

  protected updateMappedButtonState(
    gamepadState: GamepadRawState,
    type: GamepadButtonType,
    buttonState: Pick<GamepadButton, "pressed" | "value">,
    gamepadIndex: number,
    now: number
  ): boolean {
    const prevState = gamepadState.buttons.get(type);

    if (
      prevState?.pressed === buttonState.pressed &&
      Math.abs((prevState?.value ?? 0) - buttonState.value) < 0.05
    ) {
      return false;
    }

    this.updateButtonState(gamepadState, type, buttonState, gamepadIndex, now);
    return true;
  }

  protected getAxisButtonState(
    gamepad: Gamepad,
    mapping: GamepadAxisButtonMapping
  ): Pick<GamepadButton, "pressed" | "value"> | null {
    const axisState = gamepad.axes[mapping.axis];

    if (axisState === undefined) return null;

    const threshold = mapping.threshold ?? this.axisButtonThreshold;
    const directionalValue =
      mapping.direction === "negative" ? -axisState : axisState;
    const value = Math.max(0, Math.min(1, directionalValue));

    return {
      pressed: directionalValue >= threshold,
      value,
    };
  }

  protected normalizeAxisValue(value: number, min: number, max: number): number {
    if (max === min) return 0;

    const normalized = (value - min) / (max - min);
    return Math.max(0, Math.min(1, normalized));
  }

  protected getAxisTriggerState(
    gamepad: Gamepad,
    mapping: GamepadAxisTriggerMapping
  ): Pick<GamepadButton, "pressed" | "value"> | null {
    const axisState = gamepad.axes[mapping.axis];

    if (axisState === undefined) return null;

    const min = mapping.min ?? -1;
    const max = mapping.max ?? 1;
    const threshold = mapping.threshold ?? this.axisTriggerThreshold;
    const value = this.normalizeAxisValue(axisState, min, max);

    return {
      pressed: value >= threshold,
      value,
    };
  }

  protected getPhysicalAxisValue(
    gamepad: Gamepad,
    mapping: GamepadPhysicalAxisMapping
  ): number | null {
    let axisState = gamepad.axes[mapping.index];

    if (axisState === undefined) return null;

    if (mapping.invert) {
      axisState = -axisState;
    }

    if (Math.abs(axisState) < this.sticksDeadzone) {
      axisState = 0;
    }

    return axisState;
  }

  protected setStickPositionAxis(
    stickPositions: StickPositions,
    type: GamepadAxisType,
    axisState: number
  ): void {
    switch (type) {
      case GamepadAxisType.LEFT_STICK_X:
        stickPositions.left.x = axisState;
        break;
      case GamepadAxisType.LEFT_STICK_Y:
        stickPositions.left.y = axisState;
        break;
      case GamepadAxisType.RIGHT_STICK_X:
        stickPositions.right.x = axisState;
        break;
      case GamepadAxisType.RIGHT_STICK_Y:
        stickPositions.right.y = axisState;
        break;
    }
  }

  protected updateMappedAxisState(
    gamepadState: GamepadRawState,
    type: GamepadAxisType,
    axisState: number,
    now: number
  ): boolean {
    const prevState = gamepadState.axes.get(type);

    if (prevState && Math.abs(prevState.value - axisState) <= 0.05) {
      return false;
    }

    gamepadState.axes.set(type, {
      value: axisState,
      lastUpdated: now,
    });

    return true;
  }
}
