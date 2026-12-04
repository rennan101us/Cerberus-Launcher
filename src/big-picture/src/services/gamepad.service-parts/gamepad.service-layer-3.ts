import { getGamepadRepeatInterval } from "../../helpers";
import { GamepadButtonType, GamepadAxisDirection, GamepadStickSide, GamepadInputEventMeta } from "../../types";
import type { GamepadInputDescriptor } from "../gamepad/gamepad-types";
import { GamepadServiceLayer2 } from "./gamepad.service-layer-2";

export class GamepadServiceLayer3 extends GamepadServiceLayer2 {
  protected repeatButtonCallback(
    gamepadIndex: number,
    type: GamepadButtonType
  ): void {
    const input = {
      kind: "button" as const,
      button: type,
    };
    const timers = this.getButtonRepeatTimers(gamepadIndex);

    const scheduleRepeat = (callback: () => void) => {
      const timer = globalThis.window.setTimeout(
        callback,
        getGamepadRepeatInterval()
      );

      timers.set(type, timer);
    };

    const repeat = () => {
      if (
        !this.inputEnabled ||
        !this.isButtonPressed(gamepadIndex, type) ||
        !this.isRepeatOwner(gamepadIndex, input)
      ) {
        this.clearButtonRepeatTimer(gamepadIndex, type);
        return;
      }

      const inputMeta = this.resolveGamepadInput(gamepadIndex, {
        allowSwitch: false,
        input,
        now: Date.now(),
      });

      this.triggerButtonPressCallbacks(gamepadIndex, type, inputMeta);

      if (!inputMeta.accepted) {
        this.clearButtonRepeatTimer(gamepadIndex, type);
        return;
      }

      this.markGamepadActivity();
      scheduleRepeat(repeat);
    };

    scheduleRepeat(repeat);
  }

  protected setupButtonRepeat(
    gamepadIndex: number,
    type: GamepadButtonType
  ): void {
    if (!this.inputEnabled) return;
    if (!this.isRepeatableButton(type)) return;

    this.clearButtonRepeatTimer(gamepadIndex, type);

    const input = {
      kind: "button" as const,
      button: type,
    };
    const timers = this.getButtonRepeatTimers(gamepadIndex);
    const timer = globalThis.window.setTimeout(() => {
      if (
        !this.inputEnabled ||
        !this.isButtonPressed(gamepadIndex, type) ||
        !this.isRepeatOwner(gamepadIndex, input)
      ) {
        this.clearButtonRepeatTimer(gamepadIndex, type);
        return;
      }

      const inputMeta = this.resolveGamepadInput(gamepadIndex, {
        allowSwitch: false,
        input,
        now: Date.now(),
      });

      this.triggerButtonPressCallbacks(gamepadIndex, type, inputMeta);

      if (inputMeta.accepted) {
        this.markGamepadActivity();
        this.repeatButtonCallback(gamepadIndex, type);
      } else {
        this.clearButtonRepeatTimer(gamepadIndex, type);
      }
    }, this.sticksInitialRepeatDelay);

    timers.set(type, timer);
  }

  protected isInputStillActive(
    gamepadIndex: number,
    input: GamepadInputDescriptor
  ): boolean {
    if (input.kind === "button") {
      return this.isButtonPressed(gamepadIndex, input.button);
    }

    return (
      this.getStickState(gamepadIndex, input.side).direction === input.direction
    );
  }

  protected triggerStickCallbacks(
    gamepadIndex: number,
    side: GamepadStickSide,
    direction: GamepadAxisDirection,
    meta: GamepadInputEventMeta
  ) {
    const sideCallbacks = this.stickMoveCallbacks.get(side);
    if (!sideCallbacks) return;

    const callbacks = sideCallbacks.get(direction);
    if (!callbacks) return;

    callbacks.forEach((callback) => {
      try {
        callback({
          gamepadIndex,
          side,
          direction,
          ...meta,
        });
      } catch (error) {
        console.error(
          `Error in stick move callback for ${side} ${direction}:`,
          error
        );
      }
    });
  }

  protected repeatStickCallback(
    gamepadIndex: number,
    side: GamepadStickSide,
    direction: GamepadAxisDirection
  ) {
    const stickState = this.getStickState(gamepadIndex, side);
    const input = {
      kind: "stick" as const,
      side,
      direction,
    };
    const scheduleRepeat = (callback: () => void) => {
      stickState.repeatTimer = globalThis.window.setTimeout(
        callback,
        getGamepadRepeatInterval()
      );
    };

    const repeat = () => {
      if (
        !this.inputEnabled ||
        stickState.direction !== direction ||
        !this.isRepeatOwner(gamepadIndex, input)
      ) {
        stickState.repeatTimer = null;
        return;
      }

      const inputMeta = this.resolveGamepadInput(gamepadIndex, {
        allowSwitch: false,
        input,
        now: Date.now(),
      });

      this.triggerStickCallbacks(gamepadIndex, side, direction, inputMeta);

      if (!inputMeta.accepted) {
        stickState.repeatTimer = null;
        return;
      }

      this.markGamepadActivity();
      scheduleRepeat(repeat);
    };

    scheduleRepeat(repeat);
  }

  protected resumeRepeatForInput(
    gamepadIndex: number,
    input: GamepadInputDescriptor
  ): void {
    if (input.kind === "button") {
      this.clearButtonRepeatTimer(gamepadIndex, input.button);
      this.repeatButtonCallback(gamepadIndex, input.button);
      return;
    }

    this.clearStickTimer(this.getStickState(gamepadIndex, input.side));
    this.repeatStickCallback(gamepadIndex, input.side, input.direction);
  }
}
