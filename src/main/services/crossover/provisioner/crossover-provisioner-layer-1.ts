import fs from "node:fs";
import path from "node:path";
import { logger } from "../../logger";
import {
  HEAD_BOTTLE_DLL_OVERRIDES,
  upsertRegSection,
} from "./crossover-provisioner-shared";

export class CrossOverProvisionerLayer1 {
  protected static migrationPromise: Promise<void> | null = null;

  protected static async ensureUserRegSettings(
    bottleDir: string
  ): Promise<void> {
    const userRegPath = path.join(bottleDir, "user.reg");
    if (!fs.existsSync(userRegPath)) return;

    try {
      let content = await fs.promises.readFile(userRegPath, "utf-8");
      let changed = false;

      const cpuResult = upsertRegSection(content, "[Software\\\\Wine\\\\CPU]", [
        { key: "ProcessorCount", formattedValue: "dword:0000000a" },
      ]);
      content = cpuResult.nextContent;
      if (cpuResult.changed) changed = true;

      const dllEntries = Object.entries(HEAD_BOTTLE_DLL_OVERRIDES).map(
        ([key, val]) => ({
          key,
          formattedValue: `"${val}"`,
        })
      );
      const dllResult = upsertRegSection(
        content,
        "[Software\\\\Wine\\\\DllOverrides]",
        dllEntries
      );
      content = dllResult.nextContent;
      if (dllResult.changed) changed = true;

      const audioResult = upsertRegSection(
        content,
        "[Software\\\\Wine\\\\Drivers]",
        [{ key: "Audio", formattedValue: '"coreaudio"' }]
      );
      content = audioResult.nextContent;
      if (audioResult.changed) changed = true;

      const controllerResult = upsertRegSection(
        content,
        "[System\\\\CurrentControlSet\\\\Services\\\\winebus]",
        [
          { key: "Enable SDL", formattedValue: "dword:00000001" },
          { key: "Map Controllers", formattedValue: "dword:00000001" },
        ]
      );
      content = controllerResult.nextContent;
      if (controllerResult.changed) changed = true;

      const inetResult = upsertRegSection(
        content,
        "[Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Internet Settings]",
        [{ key: "SecureProtocols", formattedValue: "dword:00000a80" }]
      );
      content = inetResult.nextContent;
      if (inetResult.changed) changed = true;

      if (changed) {
        await fs.promises.writeFile(userRegPath, content, "utf-8");
        logger.info(
          `[BloodWine] Applied CPU, DllOverrides, CoreAudio, SDL Controllers and TLS settings to ${userRegPath}`
        );
      }
    } catch (error) {
      logger.warn("[BloodWine] Failed to update user.reg overrides", error);
    }
  }

  public static async configureBottleOptimalDefaults(
    bottleDir: string,
    forceOverwrite = false
  ): Promise<void> {
    const confPath = path.join(bottleDir, "cxbottle.conf");
    if (!fs.existsSync(confPath)) return;

    try {
      let content = await fs.promises.readFile(confPath, "utf-8");

      const bottleSettings: Record<string, string> = {
        WindowsVersion: "win11",
        MenuMode: "install",
        AssocMode: "install",
      };

      if (!content.includes("[Bottle]")) {
        content = `[Bottle]\n${content}`;
      }

      for (const [key, val] of Object.entries(bottleSettings)) {
        const regex = new RegExp(`^"${key}"\\s*=.*$`, "m");
        const entry = `"${key}" = "${val}"`;
        if (regex.test(content)) {
          if (forceOverwrite) {
            content = content.replace(regex, entry);
          }
        } else {
          content = content.replace("[Bottle]", `[Bottle]\n${entry}`);
        }
      }

      if (!content.includes("[EnvironmentVariables]")) {
        content += "\n[EnvironmentVariables]\n";
      }

      const optimalSettings: Record<string, string> = {
        CX_GRAPHICS_BACKEND: "d3dmetal",
        WINEMSYNC: "1",
        D3DM_ENABLE_METALFX: "1",
        D3DM_SUPPORT_DXR: "1",
        ROSETTA_ADVERTISE_AVX: "1",
        DXMT_ENABLE_NVEXT: "1",
        D3DM_MTL4: "1",
      };

      for (const [key, val] of Object.entries(optimalSettings)) {
        const regex = new RegExp(`^"${key}"\\s*=.*$`, "m");
        const entry = `"${key}" = "${val}"`;
        if (regex.test(content)) {
          if (forceOverwrite) {
            content = content.replace(regex, entry);
          }
        } else {
          content = content.replace(
            "[EnvironmentVariables]",
            `[EnvironmentVariables]\n${entry}`
          );
        }
      }

      await fs.promises.writeFile(confPath, content, "utf-8");
      await this.ensureUserRegSettings(bottleDir);
      logger.info(
        `[BloodWine] Configured optimal settings for bottle at ${bottleDir}`
      );
    } catch (error) {
      logger.warn(
        "[BloodWine] Failed to write optimal settings to cxbottle.conf",
        error
      );
    }
  }
}
