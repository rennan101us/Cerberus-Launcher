import { GAMEPAD_REPEAT_INITIAL_DELAY, GamepadLayout, getGamepadLayout } from "../../helpers";
import { GamepadInputEventMeta } from "../../types";
import type { ButtonPressCallbacks, ButtonRepeatTimers, GamepadEchoRecord, GamepadInputDescriptor, GamepadRawState, GamepadRegistry, GamepadStickStateSet, RepeatLaneCandidates, RepeatLaneOwners, StickMoveCallbacks } from "../gamepad/gamepad-types";

export class GamepadServiceLayer1 {

  protected readonly sticksDeadzone = 0.1;

  protected readonly sticksDirectionThreshold = 0.5;

  protected readonly sticksInitialRepeatDelay = GAMEPAD_REPEAT_INITIAL_DELAY;

  protected readonly gamepadSwitchDuplicateWindow = 40;

  protected readonly buttonEchoSuppressionWindow = 35;

  protected readonly stickEchoSuppressionWindow = 50;

  protected readonly recentGamepadActivityWindow = 100;

  protected readonly axisButtonThreshold = 0.5;

  protected readonly axisTriggerThreshold = 0.5;

  protected isPolling = false;

  protected animationFrameId: number | null = null;

  protected activeGamepadIndex: number | null = null;

  protected lastActiveGamepadSwitchTime = 0;

  protected lastGamepadActivityTime = 0;

  protected hasPendingActiveGamepadChange = false;

  protected inputEnabled = true;

  protected readonly gamepads: GamepadRegistry = new Map();

  protected readonly gamepadStates = new Map<number, GamepadRawState>();

  protected readonly buttonPressCallbacks: ButtonPressCallbacks = new Map();

  protected readonly stickMoveCallbacks: StickMoveCallbacks = new Map();

  protected readonly layoutCache = new Map<string, GamepadLayout>();

  protected readonly stateChangeCallbacks = new Set<() => void>();

  protected readonly anyButtonPressCallbacks = new Set<() => void>();

  protected readonly stickStatesByGamepad = new Map<
    number,
    GamepadStickStateSet
  >();

  protected readonly buttonRepeatTimersByGamepad = new Map<
    number,
    ButtonRepeatTimers
  >();

  protected readonly repeatOwnersByGamepad = new Map<number, RepeatLaneOwners>();

  protected readonly repeatCandidatesByGamepad = new Map<
    number,
    RepeatLaneCandidates
  >();

  protected recentAcceptedInputs: GamepadEchoRecord[] = [];

  protected isWindowAvailable() {
    return globalThis.window !== undefined;
  }

  protected getNewLayoutOrCached(gamepad: Gamepad) {
    if (!this.layoutCache.has(gamepad.id)) {
      const layout = getGamepadLayout(gamepad);
      this.layoutCache.set(gamepad.id, layout);
      return layout;
    }

    return this.layoutCache.get(gamepad.id) ?? getGamepadLayout(gamepad);
  }

  protected notifyStateChange(): void {
    this.stateChangeCallbacks.forEach((callback) => {
      try {
        callback();
      } catch (error) {
        console.error("Error in state change callback:", error);
      }
    });
  }

  protected getGamepadHardwareKey(gamepadIndex: number): string | null {
    const id =
      this.gamepads.get(gamepadIndex)?.id ??
      this.gamepadStates.get(gamepadIndex)?.name;
    const match = /Vendor:\s*([0-9a-f]{4})\s+Product:\s*([0-9a-f]{4})/i.exec(
      id ?? ""
    );

    if (!match) return null;

    return `${match[1].toLowerCase()}:${match[2].toLowerCase()}`;
  }

  protected pruneRecentAcceptedInputs(now: number): void {
    const maxWindow = Math.max(
      this.buttonEchoSuppressionWindow,
      this.stickEchoSuppressionWindow
    );

    this.recentAcceptedInputs = this.recentAcceptedInputs.filter(
      (input) => now - input.acceptedAt <= maxWindow
    );
  }

  protected getInputSignatureKey(input: GamepadInputDescriptor): string {
    if (input.kind === "button") {
      return `button:${input.button}`;
    }

    return `stick:${input.side}:${input.direction}`;
  }

  protected recordAcceptedInput(
    gamepadIndex: number,
    input: GamepadInputDescriptor,
    now: number
  ): void {
    const hardwareKey = this.getGamepadHardwareKey(gamepadIndex);
    if (!hardwareKey) return;

    this.pruneRecentAcceptedInputs(now);
    this.recentAcceptedInputs.push({
      gamepadIndex,
      hardwareKey,
      signatureKey: this.getInputSignatureKey(input),
      acceptedAt: now,
    });
  }

  protected getEchoSuppressionWindow(input: GamepadInputDescriptor): number {
    return input.kind === "button"
      ? this.buttonEchoSuppressionWindow
      : this.stickEchoSuppressionWindow;
  }

  protected findEchoInput(
    gamepadIndex: number,
    input: GamepadInputDescriptor,
    now: number
  ): { gamepadIndex: number; elapsedMs: number } | null {
    const hardwareKey = this.getGamepadHardwareKey(gamepadIndex);
    if (!hardwareKey) return null;

    this.pruneRecentAcceptedInputs(now);

    const signatureKey = this.getInputSignatureKey(input);
    const suppressionWindow = this.getEchoSuppressionWindow(input);

    for (let i = this.recentAcceptedInputs.length - 1; i >= 0; i -= 1) {
      const recentInput = this.recentAcceptedInputs[i];
      const elapsedMs = now - recentInput.acceptedAt;

      if (
        recentInput.gamepadIndex !== gamepadIndex &&
        recentInput.hardwareKey === hardwareKey &&
        recentInput.signatureKey === signatureKey &&
        elapsedMs <= suppressionWindow
      ) {
        return {
          gamepadIndex: recentInput.gamepadIndex,
          elapsedMs,
        };
      }
    }

    return null;
  }

  protected resolveGamepadInput(
    gamepadIndex: number,
    options: {
      allowSwitch: boolean;
      input: GamepadInputDescriptor;
      now: number;
    }
  ): GamepadInputEventMeta {
    const previousActiveGamepadIndex = this.activeGamepadIndex;

    if (previousActiveGamepadIndex === gamepadIndex) {
      this.recordAcceptedInput(gamepadIndex, options.input, options.now);

      return {
        status: "accepted",
        accepted: true,
        activeGamepadIndex: this.activeGamepadIndex,
        previousActiveGamepadIndex,
      };
    }

    if (!options.allowSwitch) {
      return {
        status: "ignored-inactive",
        accepted: false,
        activeGamepadIndex: this.activeGamepadIndex,
        previousActiveGamepadIndex,
      };
    }

    const isWithinDuplicateWindow =
      previousActiveGamepadIndex !== null &&
      options.now - this.lastActiveGamepadSwitchTime <
        this.gamepadSwitchDuplicateWindow;

    if (isWithinDuplicateWindow) {
      return {
        status: "ignored-duplicate-window",
        accepted: false,
        activeGamepadIndex: this.activeGamepadIndex,
        previousActiveGamepadIndex,
      };
    }

    const echoInput =
      previousActiveGamepadIndex === null
        ? null
        : this.findEchoInput(gamepadIndex, options.input, options.now);

    if (echoInput) {
      return {
        status: "ignored-echo",
        accepted: false,
        activeGamepadIndex: this.activeGamepadIndex,
        previousActiveGamepadIndex,
        echoOfGamepadIndex: echoInput.gamepadIndex,
        echoSuppressionMs: echoInput.elapsedMs,
      };
    }

    this.activeGamepadIndex = gamepadIndex;
    this.lastActiveGamepadSwitchTime = options.now;
    this.hasPendingActiveGamepadChange = true;
    this.recordAcceptedInput(gamepadIndex, options.input, options.now);

    return {
      status: "accepted",
      accepted: true,
      activeGamepadIndex: this.activeGamepadIndex,
      previousActiveGamepadIndex,
    };
  }
}
