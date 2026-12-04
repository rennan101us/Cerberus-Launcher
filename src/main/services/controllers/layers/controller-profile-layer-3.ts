import type { SwitchButton } from "@types";
import { ControllerProfileServiceLayer2 } from "./controller-profile-layer-2";

export class ControllerProfileServiceLayer3 extends ControllerProfileServiceLayer2 {
  public static async buildCrossOverControllerEnv(gameOverride?: {
    controllerProfileId?: string | null;
    playerProfileIds?: Record<string, string> | null;
  }): Promise<Record<string, string>> {
    const state = await this.getState();
    const profile = this.resolveProfileForSlot(state, 0, gameOverride);

    // Determine whether face buttons use Nintendo (East=A, South=B) or Xbox/PC (South=A, East=B)
    const isNintendoFaceLayout =
      profile.gamepadBindings.buttonB === "A" &&
      profile.gamepadBindings.buttonA === "B";

    // Map physical SDL buttons (b0=South, b1=East, b2=West, b3=North, etc.) based on profile bindings
    const physicalToSdl = (elem: string): string => {
      switch (elem) {
        case "buttonA":
          return "b0";
        case "buttonB":
          return "b1";
        case "buttonX":
          return "b2";
        case "buttonY":
          return "b3";
        case "leftShoulder":
          return "b9";
        case "rightShoulder":
          return "b10";
        case "buttonMenu":
          return "b6";
        case "buttonOptions":
          return "b4";
        case "leftThumbstickButton":
          return "b7";
        case "rightThumbstickButton":
          return "b8";
        case "dpad.up":
          return "b11";
        case "dpad.down":
          return "b12";
        case "dpad.left":
          return "b13";
        case "dpad.right":
          return "b14";
        case "buttonGuide":
          return "b5";
        case "buttonShare":
          return "b15";
        case "leftTrigger":
          return "a4";
        case "rightTrigger":
          return "a5";
        case "paddle1":
          return "b16";
        case "paddle2":
          return "b17";
        case "paddle3":
          return "b18";
        case "paddle4":
          return "b19";
        default:
          return "";
      }
    };

    const switchToSdlLogical: Partial<Record<SwitchButton, string>> = {
      A: isNintendoFaceLayout ? "b" : "a",
      B: isNintendoFaceLayout ? "a" : "b",
      X: isNintendoFaceLayout ? "y" : "x",
      Y: isNintendoFaceLayout ? "x" : "y",
      L: "leftshoulder",
      R: "rightshoulder",
      ZL: "lefttrigger",
      ZR: "righttrigger",
      Plus: "start",
      Minus: "back",
      L3: "leftstick",
      R3: "rightstick",
      Up: "dpup",
      Down: "dpdown",
      Left: "dpleft",
      Right: "dpright",
      Home: "guide",
      Capture: "misc1",
    };

    const bindingPairs: Array<[string, SwitchButton]> = [];
    if (profile.logicalBindings && Object.keys(profile.logicalBindings).length > 0) {
      for (const [swBtn, physList] of Object.entries(profile.logicalBindings)) {
        if (!Array.isArray(physList)) continue;
        for (const phys of physList) {
          bindingPairs.push([phys, swBtn as SwitchButton]);
        }
      }
    } else {
      for (const [phys, swBtn] of Object.entries(profile.gamepadBindings)) {
        bindingPairs.push([phys, swBtn]);
      }
    }

    const mappings: string[] = [
      "leftx:a0",
      "lefty:a1",
      "rightx:a2",
      "righty:a3",
    ];

    const emittedLogical = new Set<string>();
    for (const [phys, swBtn] of bindingPairs) {
      const sdlPhys = physicalToSdl(phys);
      const sdlLog = switchToSdlLogical[swBtn];
      if (sdlPhys && sdlLog) {
        mappings.push(`${sdlLog}:${sdlPhys}`);
        emittedLogical.add(sdlLog);
      }
    }
    if (!emittedLogical.has("lefttrigger")) mappings.push("lefttrigger:a4");
    if (!emittedLogical.has("righttrigger")) mappings.push("righttrigger:a5");

    const mappingTail = `${mappings.join(",")},platform:Mac OS X,`;

    // 8BitDo Ultimate MGX (VID 0x2DC8, PID 0x200B) uses a non-standard raw HID button layout
    // because back paddles P1/P2 occupy indices 2 and 5 and triggers are on Brake(a5)/Accel(a4).
    const mgxPhysicalToSdl = (elem: string): string => {
      switch (elem) {
        case "buttonA":
          return "b0";
        case "buttonB":
          return "b1";
        case "buttonX":
          return "b3";
        case "buttonY":
          return "b4";
        case "leftShoulder":
          return "b6";
        case "rightShoulder":
          return "b7";
        case "buttonOptions":
          return "b10";
        case "buttonMenu":
          return "b11";
        case "leftThumbstickButton":
          return "b13";
        case "rightThumbstickButton":
          return "b14";
        case "dpad.up":
          return "h0.1";
        case "dpad.down":
          return "h0.4";
        case "dpad.left":
          return "h0.8";
        case "dpad.right":
          return "h0.2";
        default:
          return "";
      }
    };

    const mgxMappings: string[] = [
      "leftx:a0",
      "lefty:a1",
      "rightx:a2",
      "righty:a3",
      "lefttrigger:a5",
      "righttrigger:a4",
      "guide:b12",
      "paddle1:b2",
      "paddle2:b5",
    ];
    for (const [phys, swBtn] of bindingPairs) {
      const sdlPhys = mgxPhysicalToSdl(phys);
      const sdlLog = switchToSdlLogical[swBtn];
      if (sdlPhys && sdlLog) {
        mgxMappings.push(`${sdlLog}:${sdlPhys}`);
      }
    }
    const mgxMappingTail = `${mgxMappings.join(",")},platform:Mac OS X,`;

    // Apply to common macOS SDL HID & BLE GUIDs (Xbox Series/One, DualSense, DualShock 4, Switch Pro & 8BitDo family)
    const commonGuids = [
      "030000005e040000130b000017050000,Xbox Wireless Controller",
      "050000005e040000e002000003090000,Xbox Wireless Controller (Bluetooth)",
      "050000005e040000fd02000003090000,Xbox One Controller (Bluetooth)",
      "030000004c050000e60c000000010000,PS5 DualSense Controller",
      "030000004c050000cc09000000010000,PS4 DualShock 4 Controller",
      "030000007e0500000920000001000000,Nintendo Switch Pro Controller",
      // Other 8BitDo Controllers (Ultimate 2C, Pro 2, SN30 Pro, 2.4G)
      "03000000c82d00001b30000001000000,8BitDo Ultimate 2C Wireless",
      "03000000c82d00000620000000010000,8BitDo Pro 2",
      "03000000c82d00000220000000010000,8BitDo SN30 Pro",
      "03000000c82d00001020000000010000,8BitDo Ultimate Bluetooth",
      "03000000c82d00001220000000010000,8BitDo Ultimate 2.4G",
    ];
    // 8BitDo Ultimate MGX GUIDs (SDL 2.26+/SDL3 CRC16=0x7940 -> 4079 + legacy 0000, BLE & HID)
    const mgxGuids = [
      "05004079c82d00000b20000001000000,8BitDo Ultimate MGX",
      "03004079c82d00000b20000001000000,8BitDo Ultimate MGX",
      "05000000c82d00000b20000001000000,8BitDo Ultimate MGX (Bluetooth)",
      "05000000c82d00000b20000000010000,8BitDo Ultimate MGX (Bluetooth)",
      "03000000c82d00000b20000001000000,8BitDo Ultimate MGX (USB)",
      "03000000c82d00000b20000000010000,8BitDo Ultimate MGX (USB)",
    ];
    const sdlConfig = [
      ...commonGuids.map((g) => `${g},${mappingTail}`),
      ...mgxGuids.map((g) => `${g},${mgxMappingTail}`),
    ].join("\n");

    const result: Record<string, string> = {
      SDL_GAMECONTROLLERCONFIG: sdlConfig,
      SDL_GAMECONTROLLER_USE_BUTTON_LABELS: isNintendoFaceLayout ? "1" : "0",
      CERBERUS_CONTROLLER_PROFILE: profile.name,
      CERBERUS_CONTROLLER_DEADZONE: profile.analogDeadzone.toFixed(2),
    };

    if (process.platform === "darwin") {
      const targetLower = (profile.targetDeviceName ?? "").toLowerCase();
      const nameLower = profile.name.toLowerCase();
      const is8BitDoMgx =
        targetLower.includes("mgx") || nameLower.includes("mgx");
      const isOther8BitDo =
        !is8BitDoMgx &&
        (nameLower.includes("8bitdo") || targetLower.includes("8bitdo"));

      const useHidapi =
        profile.sdlDriverBackend === "hidapi" ||
        (profile.sdlDriverBackend !== "mfi" && isOther8BitDo);

      if (useHidapi) {
        result.SDL_JOYSTICK_HIDAPI = "1";
        result.SDL_JOYSTICK_HIDAPI_XBOX = "1";
        result.SDL_JOYSTICK_MFI = "0";
      } else {
        result.SDL_JOYSTICK_HIDAPI = "0";
        result.SDL_JOYSTICK_HIDAPI_XBOX = "0";
        result.SDL_JOYSTICK_MFI = "1";
      }
      result.SDL_HINT_JOYSTICK_ALLOW_BACKGROUND_EVENTS = "1";
    }

    return result;
  }
}
