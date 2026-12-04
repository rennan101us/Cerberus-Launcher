import { NxHubServiceLayer4 } from "./nx-hub-layer-4";
import { execFileAsync } from "./nx-hub-shared";

export class NxHubServiceLayer5 extends NxHubServiceLayer4 {
  protected static async resolveHardwareUdid(
    deviceId: string,
    ideviceIdBin?: string | null
  ): Promise<string | null> {
    const bin =
      ideviceIdBin || (await this.resolveBundledOrSystemTool("idevice_id"));
    if (!bin) return null;
    const usbOut = await execFileAsync(bin, ["-l"], {
      encoding: "utf8",
      timeout: 3000,
    })
      .then((r) => r.stdout)
      .catch(() => "");
    const list = usbOut
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (list.includes(deviceId)) return deviceId;
    if (list.length === 1) return list[0];

    // Try resolving CoreDevice UUID to hardware UDID via devicectl
    try {
      const details = await execFileAsync(
        "/usr/bin/xcrun",
        [
          "devicectl",
          "device",
          "info",
          "details",
          "--device",
          deviceId,
          "--json-output",
          "-",
        ],
        { timeout: 8000 }
      );
      const json = JSON.parse(details.stdout);
      const udid =
        json?.result?.hardwareProperties?.udid ||
        json?.result?.deviceProperties?.udid;
      if (udid && (list.includes(udid) || list.length === 0)) {
        return udid;
      }
    } catch {
      // fallback
    }

    return deviceId.includes("-") ? null : deviceId;
  }
}
