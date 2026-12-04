import { LINUX_XINPUT_MAPPINGS, LINUX_DRAGONRISE_MAPPINGS, LINUX_IBUFFALO_MAPPINGS, LINUX_XGEAR_MAPPINGS, STANDARD_GAMEPAD_MAPPINGS, PLAYSTATION_GAMEPAD_MAPPINGS } from "./gamepad-layout-part-1";
import type { GamepadLayout, GamepadPlatform } from "./gamepad-layout-part-1";

export const GAMEPAD_LAYOUTS: GamepadLayout[] = [
  {
    name: "Linux XInput Controller",
    platforms: ["linux"],
    idPatterns: [
      /xinput/i,
      /x[-\s]?box/i,
      /xbox/i,
      /xbox 360/i,
      /Vendor:\s*045e\s+Product:\s*(028e|028f|0719)/i,
      /Vendor:\s*046d\s+Product:\s*(c21d|c21e|c21f)/i,
      /Vendor:\s*3537\s+Product:\s*100b/i,
    ],
    mappings: LINUX_XINPUT_MAPPINGS,
  },
  {
    name: "Linux DragonRise Generic USB",
    platforms: ["linux"],
    idPatterns: [/Vendor:\s*0079\s+Product:\s*0006/i],
    mappings: LINUX_DRAGONRISE_MAPPINGS,
  },
  {
    name: "Linux iBuffalo Classic",
    platforms: ["linux"],
    idPatterns: [/Vendor:\s*0583\s+Product:\s*2060/i],
    mappings: LINUX_IBUFFALO_MAPPINGS,
  },
  {
    name: "Linux XGEAR PS2 Controller",
    platforms: ["linux"],
    idPatterns: [/Vendor:\s*0e8f\s+Product:\s*0003/i],
    mappings: LINUX_XGEAR_MAPPINGS,
  },
  {
    name: "Linux 8BitDo Ultimate Wireless Controller",
    platforms: ["linux"],
    idPatterns: [/Vendor:\s*2dc8\s+Product:\s*3106/i],
    mappings: STANDARD_GAMEPAD_MAPPINGS,
  },
  {
    name: "Standard Gamepad",
    idPatterns: [],
    mappings: STANDARD_GAMEPAD_MAPPINGS,
  },
  {
    name: "Linux Standard Gamepad",
    platforms: ["linux"],
    idPatterns: [],
    mappings: LINUX_XINPUT_MAPPINGS,
  },
  {
    name: "Xbox Controller",
    idPatterns: [/xbox/i, /xinput/i, /microsoft/i, /xbox 360/i],
    mappings: STANDARD_GAMEPAD_MAPPINGS,
  },
  {
    name: "PlayStation Controller",
    idPatterns: [
      /playstation/i,
      /dualshock/i,
      /dualsense/i,
      /sony/i,
      /054c/i,
      /09cc/i,
      /0ce6/i,
    ],
    mappings: PLAYSTATION_GAMEPAD_MAPPINGS,
  },
  {
    name: "Nintendo Switch Pro Controller",
    idPatterns: [/switch/i, /pro controller/i, /057e/i, /2009/i],
    mappings: STANDARD_GAMEPAD_MAPPINGS,
  },
];

export const gamepadLayouts = GAMEPAD_LAYOUTS;

export function getGamepadPlatform(): GamepadPlatform {
  const platformText = getNavigatorPlatformText();

  if (platformText.includes("linux")) return "linux";
  if (platformText.includes("mac")) return "mac";
  if (platformText.includes("win")) return "windows";

  return "unknown";
}

export function isLayoutAvailableForPlatform(
  layout: GamepadLayout,
  platform: GamepadPlatform
) {
  return !layout.platforms || layout.platforms.includes(platform);
}

export const STANDARD_GAMEPAD_LAYOUT = GAMEPAD_LAYOUTS.find(
  (layout) => layout.name === "Standard Gamepad"
);

export const LINUX_STANDARD_GAMEPAD_LAYOUT = GAMEPAD_LAYOUTS.find(
  (layout) => layout.name === "Linux Standard Gamepad"
);

export function getNavigatorPlatformText() {
  if (typeof navigator === "undefined") return "";

  const userAgentDataPlatform =
    "userAgentData" in navigator
      ? (navigator as Navigator & { userAgentData?: { platform?: string } })
          .userAgentData?.platform
      : undefined;

  return `${userAgentDataPlatform ?? ""} ${navigator.userAgent}`.toLowerCase();
}

export const getGamepadLayout = (gamepad: globalThis.Gamepad) => {
  const platform = getGamepadPlatform();

  for (const layout of GAMEPAD_LAYOUTS) {
    if (
      isLayoutAvailableForPlatform(layout, platform) &&
      layout.idPatterns.some((pattern: RegExp) => pattern.test(gamepad.id))
    ) {
      return layout;
    }
  }

  if (platform === "linux" && LINUX_STANDARD_GAMEPAD_LAYOUT) {
    return LINUX_STANDARD_GAMEPAD_LAYOUT;
  }

  return STANDARD_GAMEPAD_LAYOUT ?? GAMEPAD_LAYOUTS[0];
};
