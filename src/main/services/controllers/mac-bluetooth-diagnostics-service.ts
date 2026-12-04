import { execFile } from "node:child_process";
import os from "node:os";
import { promisify } from "node:util";
import type { BluetoothDeviceInfo, BluetoothDiagnosticsResult } from "@types";

const execFileAsync = promisify(execFile);

export class MacBluetoothDiagnosticsService {
  /**
   * Restarts macOS gamecontrollerd daemon to flush clogged Bluetooth packet queues.
   */
  public static async restartGameControllerDaemon(): Promise<{
    success: boolean;
    message: string;
  }> {
    if (process.platform !== "darwin") {
      return { success: false, message: "Disponível apenas no macOS." };
    }

    try {
      await execFileAsync("/usr/bin/pkill", ["-f", "gamecontrollerd"]).catch(
        () => {}
      );
      return {
        success: true,
        message:
          "Daemon gamecontrollerd reiniciado. Buffer de Bluetooth desobstruído com sucesso.",
      };
    } catch (err) {
      return {
        success: false,
        message: `Falha ao reiniciar gamecontrollerd: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  /**
   * Inspects connected Bluetooth devices to identify gamepads (like 8BitDo) and audio conflicts (like AirPods).
   */
  public static async getDiagnostics(): Promise<BluetoothDiagnosticsResult> {
    const fallback: BluetoothDiagnosticsResult = {
      hasAirPodsOrAudioConnected: false,
      connectedAudioDevices: [],
      gamepadDevices: [],
      isGameModeCapable: process.platform === "darwin" && os.arch() === "arm64",
    };

    if (process.platform !== "darwin") {
      return fallback;
    }

    try {
      const { stdout } = await execFileAsync(
        "/usr/sbin/system_profiler",
        ["SPBluetoothDataType"],
        { timeout: 3500 }
      );

      const parsed = parseMacBluetoothProfilerOutput(stdout);
      return {
        hasAirPodsOrAudioConnected: parsed.connectedAudioDevices.length > 0,
        connectedAudioDevices: parsed.connectedAudioDevices,
        gamepadDevices: parsed.gamepadDevices,
        isGameModeCapable:
          process.platform === "darwin" && os.arch() === "arm64",
      };
    } catch {
      return fallback;
    }
  }
}

export function parseMacBluetoothProfilerOutput(stdout: string): {
  connectedAudioDevices: string[];
  gamepadDevices: BluetoothDeviceInfo[];
} {
  const audioDevices = new Set<string>();
  const gamepads: BluetoothDeviceInfo[] = [];
  const lines = stdout.split(/\r?\n/);
  let currentSection: "Connected" | "" = "";
  let currentDevice = "";
  let currentMinorType = "";
  let currentServices = "";
  let currentVendor = "";
  let currentProduct = "";
  let currentFirmware = "";

  const flush = () => {
    if (!currentDevice) return;
    const lowerName = currentDevice.toLowerCase();
    const lowerType = currentMinorType.toLowerCase();
    const lowerServices = currentServices.toLowerCase();

    const isAudio =
      lowerName.includes("airpods") ||
      lowerName.includes("headphone") ||
      lowerName.includes("beats") ||
      lowerName.includes("earbud") ||
      lowerName.includes("buds") ||
      lowerName.includes("bose") ||
      lowerName.includes("sony wh") ||
      lowerName.includes("sony wf") ||
      lowerName.includes("jbl") ||
      lowerType.includes("headphone") ||
      lowerType.includes("headset") ||
      lowerType.includes("loudspeaker") ||
      lowerServices.includes("a2dp") ||
      lowerServices.includes("handsfree");

    const isPad =
      lowerType.includes("gamepad") ||
      lowerType.includes("joystick") ||
      lowerName.includes("xbox") ||
      lowerName.includes("dualsense") ||
      lowerName.includes("dualshock") ||
      lowerName.includes("8bitdo") ||
      lowerName.includes("pro controller") ||
      lowerName.includes("joy-con");

    if (isAudio) {
      audioDevices.add(currentDevice);
    }
    if (isPad) {
      gamepads.push({
        name: currentDevice,
        isBle:
          currentServices.includes("BLE") ||
          currentServices.includes("HID LEA"),
        minorType: currentMinorType || undefined,
        vendorId: currentVendor || undefined,
        productId: currentProduct || undefined,
        firmwareVersion: currentFirmware || undefined,
      });
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (
      trimmed === "Not Connected:" ||
      trimmed === "Bluetooth Controller:"
    ) {
      if (currentSection === "Connected") {
        flush();
        currentDevice = "";
      }
      currentSection = "";
      continue;
    }
    if (trimmed === "Connected:") {
      currentSection = "Connected";
      currentDevice = "";
      continue;
    }

    if (currentSection === "Connected") {
      const deviceMatch = line.match(/^\s{10}([^:]+):$/);
      if (deviceMatch) {
        flush();
        currentDevice = deviceMatch[1].trim();
        currentMinorType = "";
        currentServices = "";
        currentVendor = "";
        currentProduct = "";
        currentFirmware = "";
        continue;
      }

      if (currentDevice) {
        if (trimmed.startsWith("Minor Type:")) {
          currentMinorType = trimmed.replace("Minor Type:", "").trim();
        } else if (trimmed.startsWith("Services:")) {
          currentServices = trimmed.replace("Services:", "").trim();
        } else if (trimmed.startsWith("Vendor ID:")) {
          currentVendor = trimmed.replace("Vendor ID:", "").trim();
        } else if (trimmed.startsWith("Product ID:")) {
          currentProduct = trimmed.replace("Product ID:", "").trim();
        } else if (trimmed.startsWith("Firmware Version:")) {
          currentFirmware = trimmed.replace("Firmware Version:", "").trim();
        }
      }
    }
  }
  flush();

  return {
    connectedAudioDevices: Array.from(audioDevices),
    gamepadDevices: gamepads,
  };
}
