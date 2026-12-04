import type { ControllerProfile, SwitchButton } from "../../../../types/nxnative.types.js";

export function parseRamRequirementGB(reqText: string): number {
  const match = /(\d+)\s*GB/i.exec(reqText);
  if (!match) return 0;
  return Number.parseInt(match[1], 10) || 0;
}

export function buildSdlGameControllerEnvForProfile(
  profile: ControllerProfile
): Record<string, string> {
  const isNintendoFaceLayout =
    profile.gamepadBindings.buttonB === "A" &&
    profile.gamepadBindings.buttonA === "B";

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
    Plus: "start",
    Minus: "back",
    L3: "leftstick",
    R3: "rightstick",
    Up: "dpup",
    Down: "dpdown",
    Left: "dpleft",
    Right: "dpright",
  };

  const mappings: string[] = [
    "leftx:a0",
    "lefty:a1",
    "rightx:a2",
    "righty:a3",
    "lefttrigger:a4",
    "righttrigger:a5",
  ];

  for (const [phys, swBtn] of Object.entries(profile.gamepadBindings)) {
    const sdlPhys = physicalToSdl(phys);
    const sdlLog = switchToSdlLogical[swBtn];
    if (sdlPhys && sdlLog) {
      mappings.push(`${sdlLog}:${sdlPhys}`);
    }
  }

  const mappingTail = `${mappings.join(",")},platform:Mac OS X,`;
  const commonGuids = [
    "030000005e040000130b000017050000,Xbox Wireless Controller",
    "050000005e040000e002000003090000,Xbox Wireless Controller (Bluetooth)",
    "050000005e040000fd02000003090000,Xbox One Controller (Bluetooth)",
    "030000004c050000e60c000000010000,PS5 DualSense Controller",
    "030000004c050000cc09000000010000,PS4 DualShock 4 Controller",
    "030000007e0500000920000001000000,Nintendo Switch Pro Controller",
    // 8BitDo Controllers (Ultimate MGX, Ultimate 2C, Pro 2, SN30 Pro, 2.4G)
    "05000000c82d00000b20000000010000,8BitDo Ultimate MGX (Bluetooth)",
    "03000000c82d00000b20000000010000,8BitDo Ultimate MGX (USB)",
    "03000000c82d00001b30000001000000,8BitDo Ultimate 2C Wireless",
    "03000000c82d00000620000000010000,8BitDo Pro 2",
    "03000000c82d00000220000000010000,8BitDo SN30 Pro",
    "03000000c82d00001020000000010000,8BitDo Ultimate Bluetooth",
    "03000000c82d00001220000000010000,8BitDo Ultimate 2.4G",
  ];
  const sdlConfig = commonGuids.map((g) => `${g},${mappingTail}`).join("\n");

  const result: Record<string, string> = {
    SDL_GAMECONTROLLERCONFIG: sdlConfig,
    SDL_GAMECONTROLLER_USE_BUTTON_LABELS: isNintendoFaceLayout ? "1" : "0",
    CERBERUS_CONTROLLER_PROFILE: profile.name,
    CERBERUS_CONTROLLER_DEADZONE: profile.analogDeadzone.toFixed(2),
  };

  if (process.platform === "darwin") {
    const is8BitDo =
      profile.name.toLowerCase().includes("8bitdo") ||
      (Boolean(profile.targetDeviceName) &&
        profile.targetDeviceName.toLowerCase().includes("8bitdo"));

    const useHidapi =
      profile.sdlDriverBackend === "hidapi" ||
      (profile.sdlDriverBackend !== "mfi" && is8BitDo);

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

export function baseApplicationTitleId(tid: string): string | null {
  const trimmed = tid.trim().toUpperCase();
  if (!/^[0-9A-F]{16}$/.test(trimmed)) return null;
  try {
    const val = BigInt(`0x${trimmed}`);
    const low = val & 0xfffn;
    let baseVal: bigint;
    if (low === 0n) {
      baseVal = val;
    } else if (low === 0x800n) {
      baseVal = val & ~0xfffn;
    } else {
      baseVal = (val & ~0xfffn) - 0x1000n;
    }
    return baseVal.toString(16).toUpperCase().padStart(16, "0");
  } catch {
    return null;
  }
}

export function extractArtworkUrls(
  entry: Record<string, unknown> | null | undefined
): { icon: string | null; banner: string | null } {
  if (!entry || typeof entry !== "object") {
    return { icon: null, banner: null };
  }
  const pickStr = (...keys: string[]): string | null => {
    for (const k of keys) {
      const val = entry[k];
      if (typeof val === "string" && val.trim().length > 0) {
        return val.trim();
      }
    }
    return null;
  };
  return {
    icon: pickStr("icon", "iconUrl"),
    banner: pickStr("banner", "bannerUrl"),
  };
}

export const TITLE_STOP_WORDS = new Set([
  "the",
  "of",
  "a",
  "an",
  "and",
  "to",
  "in",
  "for",
  "on",
  "edition",
  "nintendo",
  "switch",
  "deluxe",
  "hd",
  "remastered",
  "remake",
  "definitive",
  "complete",
  "collection",
  "version",
  "bundle",
  "pack",
  "asian",
  "japanese",
  "chinese",
  "base",
  "update",
  "dlc",
  "nsp",
  "xci",
  "nsz",
  "nup",
  "rom",
  "roms",
  "usa",
  "eur",
  "jpn",
  "game",
  "release",
]);
