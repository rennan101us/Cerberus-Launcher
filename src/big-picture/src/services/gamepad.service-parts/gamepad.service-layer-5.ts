import { normalizeGamepad } from "@shared";
import type { GamepadInputMapping } from "../../helpers";
import { GamepadAxisDirection, GamepadStickSide } from "../../types";
import type { GamepadRawState, StickPositions } from "../gamepad/gamepad-types";
import { GamepadServiceLayer4 } from "./gamepad.service-layer-4";
import { Vector2D } from "./gamepad.service-shared";

export class GamepadServiceLayer5 extends GamepadServiceLayer4 {
  protected applyGamepadMapping(
    gamepadState: GamepadRawState,
    mapping: GamepadInputMapping,
    gamepad: Gamepad,
    gamepadIndex: number,
    now: number,
    stickPositions: StickPositions
  ): boolean {
    switch (mapping.source) {
      case "button": {
        const buttonState = gamepad.buttons[mapping.index];
        if (!buttonState) return false;

        return this.updateMappedButtonState(
          gamepadState,
          mapping.type,
          buttonState,
          gamepadIndex,
          now
        );
      }
      case "axis-button": {
        const buttonState = this.getAxisButtonState(gamepad, mapping);
        if (!buttonState) return false;

        return this.updateMappedButtonState(
          gamepadState,
          mapping.type,
          buttonState,
          gamepadIndex,
          now
        );
      }
      case "axis-trigger": {
        const buttonState = this.getAxisTriggerState(gamepad, mapping);
        if (!buttonState) return false;

        return this.updateMappedButtonState(
          gamepadState,
          mapping.type,
          buttonState,
          gamepadIndex,
          now
        );
      }
      case "axis": {
        const axisState = this.getPhysicalAxisValue(gamepad, mapping);
        if (axisState === null) return false;

        this.setStickPositionAxis(stickPositions, mapping.type, axisState);
        return this.updateMappedAxisState(
          gamepadState,
          mapping.type,
          axisState,
          now
        );
      }
    }
  }

  protected setupStickRepeat(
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

    stickState.repeatTimer = globalThis.window.setTimeout(() => {
      if (
        this.inputEnabled &&
        stickState.direction === direction &&
        this.isRepeatOwner(gamepadIndex, input)
      ) {
        const inputMeta = this.resolveGamepadInput(gamepadIndex, {
          allowSwitch: false,
          input,
          now: Date.now(),
        });

        this.triggerStickCallbacks(gamepadIndex, side, direction, inputMeta);

        if (inputMeta.accepted) {
          this.markGamepadActivity();
          this.repeatStickCallback(gamepadIndex, side, direction);
        } else {
          stickState.repeatTimer = null;
        }
      } else {
        stickState.repeatTimer = null;
      }
    }, this.sticksInitialRepeatDelay);
  }

  protected updateStickState(
    gamepadIndex: number,
    side: GamepadStickSide,
    position: Vector2D,
    now: number
  ) {
    const stickState = this.getStickState(gamepadIndex, side);

    const prevDirection = stickState.direction;

    stickState.position = position;
    stickState.lastMoveTime = now;

    const magnitude = position.magnitude();

    const newDirection =
      magnitude > this.sticksDirectionThreshold
        ? position.dominantDirection()
        : null;

    if (newDirection === prevDirection) return;

    if (stickState.repeatTimer !== null) {
      globalThis.window.clearTimeout(stickState.repeatTimer);
      stickState.repeatTimer = null;
    }

    if (prevDirection) {
      this.releaseRepeatOwnership(gamepadIndex, {
        kind: "stick",
        side,
        direction: prevDirection,
      });
    }

    stickState.direction = newDirection;

    if (newDirection) {
      if (!this.inputEnabled) return;

      const input = {
        kind: "stick" as const,
        side,
        direction: newDirection,
      };
      const inputMeta = this.resolveGamepadInput(gamepadIndex, {
        allowSwitch: true,
        input,
        now,
      });

      this.triggerStickCallbacks(gamepadIndex, side, newDirection, inputMeta);

      if (inputMeta.accepted) {
        this.markGamepadActivity(now);
        this.claimRepeatOwnership(gamepadIndex, input);
        this.setupStickRepeat(gamepadIndex, side, newDirection);
      }
    }
  }

  protected updateGamepadState(index: number, gamepad: Gamepad) {
    const layout = this.getNewLayoutOrCached(gamepad);
    const now = Date.now();

    if (!this.gamepadStates.has(index)) {
      this.gamepadStates.set(index, {
        name: gamepad.id,
        layout: layout.name,
        buttons: new Map(),
        axes: new Map(),
      });

      this.notifyStateChange();
    }

    const gamepadState = this.gamepadStates.get(index);
    if (!gamepadState) return;

    const gamepadIndex = index;

    let hasStateChanged = false;

    const stickPositions: StickPositions = {
      left: { x: 0, y: 0 },
      right: { x: 0, y: 0 },
    };

    for (const mapping of layout.mappings) {
      hasStateChanged =
        this.applyGamepadMapping(
          gamepadState,
          mapping,
          gamepad,
          gamepadIndex,
          now,
          stickPositions
        ) || hasStateChanged;
    }

    this.updateStickState(
      gamepadIndex,
      "left",
      new Vector2D(stickPositions.left.x, stickPositions.left.y),
      now
    );
    this.updateStickState(
      gamepadIndex,
      "right",
      new Vector2D(stickPositions.right.x, stickPositions.right.y),
      now
    );

    if (hasStateChanged || this.hasPendingActiveGamepadChange) {
      this.hasPendingActiveGamepadChange = false;
      this.notifyStateChange();
    }
  }

  protected pollGamepads() {
    if (!(globalThis as Record<string, unknown>).__CERBERUS_MODAL_GAMEPAD_TRAP__) {
      const gamepads = globalThis.navigator.getGamepads();

      for (const rawGamepad of gamepads) {
        if (!rawGamepad) continue;

        const gamepad = normalizeGamepad(rawGamepad);
        this.gamepads.set(gamepad.index, gamepad);
        this.updateGamepadState(gamepad.index, gamepad);
      }
    }

    this.animationFrameId = globalThis.requestAnimationFrame(() =>
      this.pollGamepads()
    );
  }
}
