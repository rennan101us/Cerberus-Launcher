import { GamepadButtonType } from "../../types";
import type { ButtonPressCallback, GamepadRawState } from "../gamepad/gamepad-types";
import { GamepadServiceLayer5 } from "./gamepad.service-layer-5";

export class GamepadServiceLayer6 extends GamepadServiceLayer5 {
  protected startPolling() {
    if (this.isPolling) return;

    this.isPolling = true;
    this.pollGamepads();
  }

  protected readonly handleNewGamepadConnection = (event: GamepadEvent) => {
    const gamepad = event.gamepad;

    this.gamepads.set(gamepad.index, gamepad);

    if (!this.isPolling) {
      this.startPolling();
    }

    this.notifyStateChange();
  };

  protected clearButtonRepeatTimersForGamepad(gamepadIndex: number): void {
    const timers = this.buttonRepeatTimersByGamepad.get(gamepadIndex);

    if (!timers) return;

    timers.forEach((timer) => globalThis.window.clearTimeout(timer));
    this.buttonRepeatTimersByGamepad.delete(gamepadIndex);
  }

  protected clearTimersForGamepad(gamepadIndex: number) {
    const stickStateSet = this.stickStatesByGamepad.get(gamepadIndex);

    if (stickStateSet) {
      this.clearStickTimer(stickStateSet.left);
      this.clearStickTimer(stickStateSet.right);
    }

    this.clearButtonRepeatTimersForGamepad(gamepadIndex);
    this.repeatOwnersByGamepad.delete(gamepadIndex);
    this.repeatCandidatesByGamepad.delete(gamepadIndex);
  }

  protected clearAllButtonRepeatTimers(): void {
    this.buttonRepeatTimersByGamepad.forEach((timers) => {
      timers.forEach((timer) => globalThis.window.clearTimeout(timer));
    });
    this.buttonRepeatTimersByGamepad.clear();
  }

  protected clearAllTimers() {
    this.stickStatesByGamepad.forEach((stickStateSet) => {
      this.clearStickTimer(stickStateSet.left);
      this.clearStickTimer(stickStateSet.right);
    });
    this.stickStatesByGamepad.clear();
    this.clearAllButtonRepeatTimers();
    this.repeatOwnersByGamepad.clear();
    this.repeatCandidatesByGamepad.clear();
  }

  protected stopPolling() {
    if (!this.isPolling) return;

    if (this.animationFrameId !== null) {
      globalThis.cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    this.isPolling = false;
    this.clearAllTimers();
  }

  protected readonly handleGamepadDisconnection = (event: GamepadEvent) => {
    const gamepad = event.gamepad;

    this.gamepads.delete(gamepad.index);
    this.gamepadStates.delete(gamepad.index);

    if (this.activeGamepadIndex === gamepad.index) {
      this.activeGamepadIndex = null;
    }

    this.clearTimersForGamepad(gamepad.index);
    this.stickStatesByGamepad.delete(gamepad.index);
    this.recentAcceptedInputs = this.recentAcceptedInputs.filter(
      (input) => input.gamepadIndex !== gamepad.index
    );

    if (this.gamepads.size === 0) {
      this.stopPolling();
    }

    this.notifyStateChange();
  };

  protected setupListeners() {
    globalThis.window.addEventListener(
      "gamepadconnected",
      this.handleNewGamepadConnection
    );

    globalThis.window.addEventListener(
      "gamepaddisconnected",
      this.handleGamepadDisconnection
    );
  }


  public onButtonPress(
    type: GamepadButtonType,
    callback: ButtonPressCallback
  ): () => void {
    if (!this.buttonPressCallbacks.has(type)) {
      this.buttonPressCallbacks.set(type, new Set());
    }

    const callbacks = this.buttonPressCallbacks.get(type) ?? new Set();
    this.buttonPressCallbacks.set(type, callbacks);
    callbacks.add(callback);

    return () => {
      const callbackSet = this.buttonPressCallbacks.get(type);
      if (!callbackSet) return;

      callbackSet.delete(callback);
      if (callbackSet.size === 0) {
        this.buttonPressCallbacks.delete(type);
      }
    };
  }

  public onAnyButtonPress(callback: () => void): () => void {
    this.anyButtonPressCallbacks.add(callback);

    return () => {
      this.anyButtonPressCallbacks.delete(callback);
    };
  }

  public getCurrentState(
    index?: number
  ): GamepadRawState | Map<number, GamepadRawState> | null {
    if (index !== undefined) {
      const state = this.gamepadStates.get(index);
      if (!state) return null;

      return {
        name: state.name,
        layout: state.layout,
        buttons: new Map(state.buttons),
        axes: new Map(state.axes),
      };
    }

    const states = new Map<number, GamepadRawState>();
    this.gamepadStates.forEach((state, idx) => {
      states.set(idx, {
        name: state.name,
        layout: state.layout,
        buttons: new Map(state.buttons),
        axes: new Map(state.axes),
      });
    });

    return states;
  }

  public getActiveGamepadIndex(): number | null {
    return this.activeGamepadIndex;
  }

  public setInputEnabled(enabled: boolean): void {
    if (this.inputEnabled === enabled) return;

    this.inputEnabled = enabled;

    if (!enabled) {
      this.clearAllTimers();
      this.recentAcceptedInputs = [];
    }
  }

  public getLastActiveGamepad(): number | null {
    return this.getActiveGamepadIndex();
  }

  public wasGamepadRecentlyActive(
    windowMs = this.recentGamepadActivityWindow,
    now = Date.now()
  ): boolean {
    return now - this.lastGamepadActivityTime <= windowMs;
  }

  public isAnyGamepadButtonPressed(): boolean {
    for (const [, state] of this.gamepadStates) {
      for (const [, button] of state.buttons) {
        if (button.pressed) return true;
      }
    }
    return false;
  }

  public setActiveGamepadIndex(index: number | null): void {
    if (this.activeGamepadIndex === index) return;

    this.activeGamepadIndex = index;
    this.lastActiveGamepadSwitchTime = Date.now();
    this.hasPendingActiveGamepadChange = false;
    this.notifyStateChange();
  }

  public onStateChange(callback: () => void): () => void {
    this.stateChangeCallbacks.add(callback);

    return () => {
      this.stateChangeCallbacks.delete(callback);
    };
  }
}
