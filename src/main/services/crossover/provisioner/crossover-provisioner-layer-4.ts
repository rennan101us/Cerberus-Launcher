import fs from "node:fs";
import path from "node:path";
import type {
  CrossOverGraphicsBackend,
  CrossOverSyncMode,
  HeadBottleDependenciesStatus,
  RedWineBottleConfig,
} from "@types";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "../crossover-detector";
import { CrossOverProvisionerLayer3 } from "./crossover-provisioner-layer-3";
import { upsertRegSection } from "./crossover-provisioner-shared";

export class CrossOverProvisionerLayer4 extends CrossOverProvisionerLayer3 {
  public static async saveBottleConfig(
    partial: Partial<RedWineBottleConfig>,
    _bottleName = DEFAULT_BOTTLE_NAME
  ): Promise<RedWineBottleConfig> {
    const bottleDir = await this.ensureBottle(DEFAULT_BOTTLE_NAME);
    const current = await this.getBottleConfig(DEFAULT_BOTTLE_NAME);
    const merged: RedWineBottleConfig = {
      ...current,
      ...partial,
      audioDriver: "coreaudio",
    };

    const confPath = path.join(bottleDir, "cxbottle.conf");
    if (fs.existsSync(confPath)) {
      let content = await fs.promises.readFile(confPath, "utf-8");
      if (!content.includes("[Bottle]")) {
        content = `[Bottle]\n${content}`;
      }
      if (!content.includes("[EnvironmentVariables]")) {
        content += "\n[EnvironmentVariables]\n";
      }

      const setConfKey = (
        section: "[Bottle]" | "[EnvironmentVariables]",
        key: string,
        val: string
      ) => {
        const regex = new RegExp(`^"${key}"\\s*=.*$`, "m");
        const entry = `"${key}" = "${val}"`;
        if (regex.test(content)) {
          content = content.replace(regex, entry);
        } else {
          content = content.replace(section, `${section}\n${entry}`);
        }
      };

      setConfKey("[Bottle]", "WindowsVersion", merged.windowsVersion);

      const backend: CrossOverGraphicsBackend = merged.graphicsBackend;
      const sync: CrossOverSyncMode = merged.syncMode;

      setConfKey("[EnvironmentVariables]", "CX_GRAPHICS_BACKEND", backend);
      setConfKey(
        "[EnvironmentVariables]",
        "WINED3DMETAL",
        backend === "d3dmetal" ? "1" : "0"
      );
      setConfKey(
        "[EnvironmentVariables]",
        "D3DM_MTL4",
        backend === "d3dmetal" ? "1" : "0"
      );
      setConfKey(
        "[EnvironmentVariables]",
        "D3DM_ENABLE_METALFX",
        backend === "d3dmetal" ? "1" : "0"
      );
      setConfKey(
        "[EnvironmentVariables]",
        "DXVK",
        backend === "dxvk" ? "1" : "0"
      );
      setConfKey(
        "[EnvironmentVariables]",
        "WINEMSYNC",
        sync === "msync" ? "1" : "0"
      );
      setConfKey(
        "[EnvironmentVariables]",
        "WINEESYNC",
        sync === "esync" ? "1" : "0"
      );
      setConfKey(
        "[EnvironmentVariables]",
        "ROSETTA_ADVERTISE_AVX",
        merged.rosettaAvx ? "1" : "0"
      );
      setConfKey(
        "[EnvironmentVariables]",
        "MTL_HUD_ENABLED",
        merged.metalHud ? "1" : "0"
      );
      setConfKey(
        "[EnvironmentVariables]",
        "RETINA_MODE",
        merged.highResolutionMode ? "1" : "0"
      );

      await fs.promises.writeFile(confPath, content, "utf-8");
    }

    const userRegPath = path.join(bottleDir, "user.reg");
    if (fs.existsSync(userRegPath)) {
      let reg = await fs.promises.readFile(userRegPath, "utf-8");
      const ctrlRes = upsertRegSection(
        reg,
        "[System\\\\CurrentControlSet\\\\Services\\\\winebus]",
        [
          {
            key: "Enable SDL",
            formattedValue: merged.sdlGamepadEnabled
              ? "dword:00000001"
              : "dword:00000000",
          },
          {
            key: "Map Controllers",
            formattedValue: merged.sdlGamepadEnabled
              ? "dword:00000001"
              : "dword:00000000",
          },
        ]
      );
      reg = ctrlRes.nextContent;
      const tlsRes = upsertRegSection(
        reg,
        "[Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Internet Settings]",
        [
          {
            key: "SecureProtocols",
            formattedValue: merged.tlsModernEnabled
              ? "dword:00000a80"
              : "dword:00000000",
          },
        ]
      );
      reg = tlsRes.nextContent;
      await fs.promises.writeFile(userRegPath, reg, "utf-8");
    }

    await this.ensureUserRegSettings(bottleDir);
    return await this.getBottleConfig(DEFAULT_BOTTLE_NAME);
  }

  public static async getHeadBottleDependenciesStatus(): Promise<HeadBottleDependenciesStatus> {
    if (process.platform !== "darwin") {
      return {
        bottleReady: false,
        bottleDir: null,
        vcredist: false,
        directx: false,
        steam: false,
        epic: false,
      };
    }

    await this.migrateLegacyBottlesToHeadBottle().catch(() => {});
    const bottlesDir = await CrossOverDetector.getBottlesDirectory();
    const bottleDir = path.join(bottlesDir, DEFAULT_BOTTLE_NAME);
    const bottleReady = fs.existsSync(path.join(bottleDir, "cxbottle.conf"));

    if (!bottleReady) {
      return {
        bottleReady: false,
        bottleDir,
        vcredist: false,
        directx: false,
        steam: false,
        epic: false,
      };
    }

    const vcredist =
      fs.existsSync(
        path.join(bottleDir, "drive_c/windows/system32/vcruntime140_1.dll")
      ) &&
      fs.existsSync(
        path.join(bottleDir, "drive_c/windows/syswow64/vcruntime140.dll")
      );

    const directx =
      fs.existsSync(
        path.join(bottleDir, "drive_c/windows/system32/d3dx9_43.dll")
      ) ||
      fs.existsSync(
        path.join(bottleDir, "drive_c/windows/system32/d3dcompiler_47.dll")
      );

    const steam =
      fs.existsSync(
        path.join(bottleDir, "drive_c/Program Files (x86)/Steam/steam.exe")
      ) ||
      fs.existsSync(
        path.join(bottleDir, "drive_c/Program Files/Steam/steam.exe")
      );

    const epic =
      fs.existsSync(
        path.join(
          bottleDir,
          "drive_c/Program Files (x86)/Epic Games/Launcher/Portal/Binaries/Win64/EpicGamesLauncher.exe"
        )
      ) ||
      fs.existsSync(
        path.join(
          bottleDir,
          "drive_c/Program Files (x86)/Epic Games/Launcher/Portal/Binaries/Win32/EpicGamesLauncher.exe"
        )
      ) ||
      fs.existsSync(
        path.join(
          bottleDir,
          "drive_c/Program Files/Epic Games/Launcher/Portal/Binaries/Win64/EpicGamesLauncher.exe"
        )
      );

    return {
      bottleReady,
      bottleDir,
      vcredist,
      directx,
      steam,
      epic,
    };
  }
}
