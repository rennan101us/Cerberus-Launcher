import { GamepadAxisDirection, GamepadStickSide } from "../types";
import type { StickMoveCallback } from "./gamepad/gamepad-types";
import { GamepadServiceLayer6 } from "./gamepad.service-parts/gamepad.service-layer-6";
export * from "./gamepad.service-parts/gamepad.service-shared";

export class GamepadService extends GamepadServiceLayer6 {
  private static instance: GamepadService;

  constructor() {
    super();
    if (!this.isWindowAvailable()) return;
    this.setupListeners();
  }

  public static getInstance(): GamepadService {
    if (!this.instance) {
      this.instance = new GamepadService();
    }
    return this.instance;
  }
  public onStickMove(
    side: GamepadStickSide,
    direction: GamepadAxisDirection,
    callback: StickMoveCallback
  ): () => void {
    if (!this.stickMoveCallbacks.has(side)) {
      this.stickMoveCallbacks.set(side, new Map());
    }

    const sideCallbacks = this.stickMoveCallbacks.get(side) ?? new Map();
    this.stickMoveCallbacks.set(side, sideCallbacks);

    if (!sideCallbacks.has(direction)) {
      sideCallbacks.set(direction, new Set());
    }

    const callbacks = sideCallbacks.get(direction) ?? new Set();
    sideCallbacks.set(direction, callbacks);
    callbacks.add(callback);

    return () => {
      const sideMap = this.stickMoveCallbacks.get(side);
      if (sideMap) {
        const callbackSet = sideMap.get(direction);
        if (callbackSet) {
          callbackSet.delete(callback);
          if (callbackSet.size === 0) {
            sideMap.delete(direction);
            if (sideMap.size === 0) {
              this.stickMoveCallbacks.delete(side);
            }
          }
        }
      }
    };
  }

  public vibrate(
    duration: number,
    weakMagnitude: number,
    strongMagnitude: number,
    gamepadIndex: number
  ): void {
    const activeGamepad = this.gamepads.get(gamepadIndex);

    if (!activeGamepad?.vibrationActuator) return;

    try {
      activeGamepad.vibrationActuator.playEffect("dual-rumble", {
        startDelay: 0,
        duration: duration,
        weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
        strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
      });
    } catch (error) {
      console.error("Error ao tentar vibrar o controle:", error);
    }
  }

  public dispose(): void {
    this.stopPolling();
    globalThis.window.removeEventListener(
      "gamepadconnected",
      this.handleNewGamepadConnection
    );
    globalThis.window.removeEventListener(
      "gamepaddisconnected",
      this.handleGamepadDisconnection
    );
    this.gamepads.clear();
    this.gamepadStates.clear();
    this.buttonPressCallbacks.clear();
    this.stickMoveCallbacks.clear();
    this.stateChangeCallbacks.clear();
    this.activeGamepadIndex = null;
    this.lastActiveGamepadSwitchTime = 0;
    this.hasPendingActiveGamepadChange = false;
    this.recentAcceptedInputs = [];
    this.clearAllTimers();
  }
}
