import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { NxIosDevice } from "@types";
import { NxHubServiceLayer1 } from "./nx-hub-layer-1";
import { execFileAsync } from "./nx-hub-shared";

export class NxHubServiceLayer2 extends NxHubServiceLayer1 {
  public static async discoverConnectedIosDevices(): Promise<NxIosDevice[]> {
    const byId = new Map<string, NxIosDevice>();

    // Layer 1: xcrun devicectl list devices --json-output
    const tmpJson = path.join(
      os.tmpdir(),
      `cerberus_devicectl_${process.pid}_${Date.now()}.json`
    );
    try {
      const { stdout } = await execFileAsync(
        "/usr/bin/xcrun",
        [
          "devicectl",
          "list",
          "devices",
          "--timeout",
          "5",
          "--json-output",
          tmpJson,
        ],
        { encoding: "utf8", timeout: 6500 }
      ).catch((err: { stdout?: string }) => ({
        stdout: err?.stdout || "",
      }));

      if (fs.existsSync(tmpJson)) {
        const parsed = JSON.parse(await fsp.readFile(tmpJson, "utf8")) as {
          result?: { devices?: Array<Record<string, any>> };
        };
        const list = parsed?.result?.devices ?? [];
        for (const d of list) {
          const devProps =
            d.deviceProperties ??
            d.properties?.state ??
            ({} as Record<string, any>);
          const hwProps =
            d.hardwareProperties ??
            d.properties?.hardware ??
            ({} as Record<string, any>);
          const platformStr = String(
            hwProps.platform || hwProps.deviceType || ""
          ).toLowerCase();
          if (
            platformStr.includes("macos") ||
            platformStr.includes("watchos") ||
            platformStr.includes("tvos")
          ) {
            continue;
          }

          const name = String(devProps.name || "iPhone").trim();
          const hwUdid = String(hwProps.udid || "").trim();
          const coreId = String(d.identifier || hwUdid).trim();
          const udid = hwUdid || coreId;
          if (!udid) continue;

          const marketingName = String(
            hwProps.marketingName ||
              (name.toLowerCase().includes("ipad") ? "iPad" : "iPhone")
          ).trim();
          let osVersion = "iOS";
          if (typeof devProps.osVersionNumber === "string") {
            osVersion = devProps.osVersionNumber;
          } else if (
            devProps.osVersionNumber &&
            typeof devProps.osVersionNumber.stringValue === "string"
          ) {
            osVersion = devProps.osVersionNumber.stringValue;
          }

          const connState = String(
            d.connectionProperties?.tunnelState ||
              d.connectionProperties?.pairingState ||
              d.state ||
              ""
          ).toLowerCase();
          const transportType = String(
            d.connectionProperties?.transportType || ""
          ).toLowerCase();
          const isAvailable =
            !connState.includes("unavailable") &&
            !connState.includes("offline") &&
            !connState.includes("disconnected");

          byId.set(udid.toUpperCase(), {
            id: udid,
            name,
            model: marketingName,
            osVersion,
            isAvailable,
            isUsb: transportType === "wired",
          });
        }
      } else if (stdout) {
        for (const rawLine of stdout.split(/\r?\n/)) {
          const trimmed = rawLine.trim();
          if (
            !trimmed ||
            trimmed.startsWith("Name") ||
            trimmed.startsWith("---")
          ) {
            continue;
          }
          const parts = trimmed.split(/\s+/);
          if (parts.length < 3) continue;
          const idPart = parts.find(
            (p) => p.length >= 16 && /^[0-9A-Fa-f-]+$/.test(p)
          );
          if (!idPart) continue;
          const isAvailable =
            !trimmed.toLowerCase().includes("unavailable") &&
            !trimmed.toLowerCase().includes("offline");
          if (!byId.has(idPart.toUpperCase())) {
            byId.set(idPart.toUpperCase(), {
              id: idPart,
              name: parts[0],
              model: parts[0].toLowerCase().includes("ipad")
                ? "iPad"
                : "iPhone",
              osVersion: "iOS",
              isAvailable,
            });
          }
        }
      }
    } catch {
      // ignore devicectl error
    } finally {
      await fsp.rm(tmpJson, { force: true }).catch(() => {});
    }

    // Layer 2: libimobiledevice (idevice_id -l & ideviceinfo) for direct USB devices
    try {
      const ideviceIdBin = await this.resolveBundledOrSystemTool("idevice_id");
      const ideviceInfoBin =
        await this.resolveBundledOrSystemTool("ideviceinfo");
      if (ideviceIdBin) {
        const { stdout } = await execFileAsync(ideviceIdBin, ["-l"], {
          encoding: "utf8",
          timeout: 3000,
        });
        const usbUdids = stdout
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);

        for (const usbUdid of usbUdids) {
          const key = usbUdid.toUpperCase();
          const existing = byId.get(key);
          if (existing) {
            existing.isAvailable = true;
            existing.isUsb = true;
            continue;
          }

          let devName = "iPhone / iPad (USB)";
          let devModel = "iOS Device";
          let devOs = "iOS";

          if (ideviceInfoBin) {
            const infoOut = await execFileAsync(
              ideviceInfoBin,
              ["-u", usbUdid],
              { encoding: "utf8", timeout: 3000 }
            )
              .then((r) => r.stdout)
              .catch(() => "");
            for (const line of infoOut.split(/\r?\n/)) {
              if (line.startsWith("DeviceName:")) {
                devName = line.slice("DeviceName:".length).trim() || devName;
              } else if (line.startsWith("ProductType:")) {
                const pt = line.slice("ProductType:".length).trim();
                devModel = pt.toLowerCase().includes("ipad")
                  ? `iPad (${pt})`
                  : `iPhone (${pt})`;
              } else if (line.startsWith("ProductVersion:")) {
                devOs = line.slice("ProductVersion:".length).trim() || devOs;
              }
            }
          }

          byId.set(key, {
            id: usbUdid,
            name: devName,
            model: devModel,
            osVersion: devOs,
            isAvailable: true,
            isUsb: true,
          });
        }
      }
    } catch {
      // ignore libimobiledevice absence
    }

    // Layer 3: xcrun xctrace list devices fallback
    try {
      const { stdout } = await execFileAsync(
        "/usr/bin/xcrun",
        ["xctrace", "list", "devices"],
        { encoding: "utf8", timeout: 4500 }
      );
      let section: "none" | "devices" | "offline" = "none";
      for (const rawLine of stdout.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line === "== Devices ==") {
          section = "devices";
          continue;
        }
        if (line === "== Devices Offline ==") {
          section = "offline";
          continue;
        }
        if (line.startsWith("== ")) {
          section = "none";
          continue;
        }
        if (section === "none" || !line) continue;

        const m = /^(.+?)\s+\(([^)]+)\)\s+\(([0-9A-Fa-f-]{16,})\)/.exec(line);
        if (!m) continue;
        const name = m[1].trim();
        const osVer = m[2].trim();
        const id = m[3].trim();
        if (
          name.toLowerCase().includes("mac") ||
          name.toLowerCase().includes("apple tv") ||
          name.toLowerCase().includes("apple watch")
        ) {
          continue;
        }
        const key = id.toUpperCase();
        const existing = byId.get(key);
        if (existing) {
          if (section === "devices") {
            existing.isAvailable = true;
          }
          if (existing.osVersion === "iOS" && osVer) {
            existing.osVersion = osVer;
          }
        } else {
          byId.set(key, {
            id,
            name,
            model: name.toLowerCase().includes("ipad") ? "iPad" : "iPhone",
            osVersion: osVer,
            isAvailable: section === "devices",
          });
        }
      }
    } catch {
      // ignore xctrace error
    }

    return Array.from(byId.values()).sort((a, b) => {
      const aScore = (a.isAvailable ? 2 : 0) + (a.isUsb ? 1 : 0);
      const bScore = (b.isAvailable ? 2 : 0) + (b.isUsb ? 1 : 0);
      return bScore - aScore;
    });
  }
}
