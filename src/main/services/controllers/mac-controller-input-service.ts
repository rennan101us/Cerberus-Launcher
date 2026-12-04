import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { MacOSControllerTransportMode } from "@types";

const execFileAsync = promisify(execFile);

/** 8BitDo USB Vendor ID (0x2dc8 / 11720) */
export const EIGHTBITDO_VENDOR_ID = "0x2dc8";

export interface DetectedMacController {
  name: string;
  vendorId: string;
  productId?: string;
  connection: "usb_or_dongle" | "bluetooth";
  is8BitDo: boolean;
}

export interface ControllerEnvResolution {
  mode: Exclude<MacOSControllerTransportMode, "auto">;
  env: Record<string, string>;
  steamIgnoreDevices: string | null;
  detected8BitDoUsb: boolean;
}

export class MacControllerInputService {
  private static cachedUsb8BitDo: { value: boolean; checkedAt: number } | null =
    null;

  /**
   * Detects if an 8BitDo controller (VID 0x2dc8) is connected via USB or 2.4GHz dongle.
   * Cached for 5s to keep game launches instantaneous.
   */
  public static async has8BitDoUsbOrDongle(forceRefresh = false): Promise<boolean> {
    if (process.platform !== "darwin") return false;
    const now = Date.now();
    if (
      !forceRefresh &&
      this.cachedUsb8BitDo &&
      now - this.cachedUsb8BitDo.checkedAt < 5_000
    ) {
      return this.cachedUsb8BitDo.value;
    }

    try {
      const { stdout } = await execFileAsync(
        "/usr/sbin/ioreg",
        ["-p", "IOUSB", "-l", "-w", "0"],
        { timeout: 2500, maxBuffer: 4 * 1024 * 1024 }
      );
      const found =
        /idVendor"\s*=\s*11720\b/i.test(stdout) ||
        /8BitDo/i.test(stdout);
      this.cachedUsb8BitDo = { value: found, checkedAt: now };
      return found;
    } catch {
      this.cachedUsb8BitDo = { value: false, checkedAt: now };
      return false;
    }
  }

  /**
   * Resolves SDL joystick/HIDAPI environment variables for macOS Wine/CrossOver.
   *
   * - `hidapi_direct`: Enables direct HIDAPI polling (up to 1,000 Hz on 8BitDo USB/2.4GHz XInput)
   *   and disables MFi throttling. Also returns `SDL_HIDAPI_IGNORE_DEVICES` for Steam Bridge.
   * - `mfi_native`: Routes controllers through Apple's GameController framework (ideal for
   *   official Xbox Series S/X & DualSense over Bluetooth).
   * - `auto`: Uses `hidapi_direct` when an 8BitDo USB/2.4GHz controller is detected, otherwise `mfi_native`.
   */
  public static resolveControllerEnvSync(
    requestedMode: MacOSControllerTransportMode = "auto",
    detected8BitDoUsb = false
  ): ControllerEnvResolution {
    const resolvedMode: Exclude<MacOSControllerTransportMode, "auto"> =
      requestedMode === "auto"
        ? detected8BitDoUsb
          ? "hidapi_direct"
          : "mfi_native"
        : requestedMode;

    if (resolvedMode === "hidapi_direct") {
      return {
        mode: "hidapi_direct",
        detected8BitDoUsb,
        steamIgnoreDevices: `${EIGHTBITDO_VENDOR_ID}/0x0000`,
        env: {
          SDL_JOYSTICK_HIDAPI: "1",
          SDL_JOYSTICK_HIDAPI_XBOX: "1",
          SDL_JOYSTICK_HIDAPI_XBOX_360: "1",
          SDL_JOYSTICK_HIDAPI_XBOX_ONE: "1",
          SDL_JOYSTICK_HIDAPI_SWITCH: "1",
          SDL_JOYSTICK_MFI: "0",
          SDL_HINT_JOYSTICK_ALLOW_BACKGROUND_EVENTS: "1",
        },
      };
    }

    return {
      mode: "mfi_native",
      detected8BitDoUsb,
      steamIgnoreDevices: null,
      env: {
        SDL_JOYSTICK_HIDAPI: "0",
        SDL_JOYSTICK_HIDAPI_XBOX: "0",
        SDL_JOYSTICK_MFI: "1",
        SDL_HINT_JOYSTICK_ALLOW_BACKGROUND_EVENTS: "1",
      },
    };
  }

  public static async resolveControllerEnv(
    requestedMode: MacOSControllerTransportMode = "auto"
  ): Promise<ControllerEnvResolution> {
    const detected8BitDoUsb =
      requestedMode === "auto" ? await this.has8BitDoUsbOrDongle() : false;
    return this.resolveControllerEnvSync(requestedMode, detected8BitDoUsb);
  }
}
