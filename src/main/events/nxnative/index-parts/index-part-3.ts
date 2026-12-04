import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { dialog } from "electron";
import type { NxGameRuntimeConfig, NxPortBuildOptions, NxRomFileItem, NxRomGame } from "@types";
import { registerEvent } from "../../register-event";
import { levelKeys } from "@main/level";
import { updateGameRecord } from "@main/services/game-record-updater";
import { NxScannerService } from "@main/services/nxnative/nx-scanner-service";
import { NxBuildService } from "@main/services/nxnative/nx-build-service";
import { NxRuntimeConfigService } from "@main/services/nxnative/nx-runtime-config-service";
import { NxHubService } from "@main/services/nxnative/nx-hub-service";

registerEvent(
  "nxSelectRomForGameDialog",
  async (_e, shop: "switch1" | "switch2", objectId: string) => {
    const res = await dialog.showOpenDialog({
      title:
        "Selecionar ROM ou Pasta de Origem (.nsp, .nsz, .xci, .nup, .ipa ou Pasta)",
      properties: ["openFile", "openDirectory"],
      filters: [
        {
          name: "ROMs & Pacotes Switch",
          extensions: ["nsp", "nsz", "nzs", "xci", "xcz", "nup", "ipa", "app"],
        },
        { name: "Todos os arquivos", extensions: ["*"] },
      ],
    });
    const picked = res.filePaths?.[0];
    if (res.canceled || !picked) return null;

    const isFile =
      fs.existsSync(picked) &&
      !fs.statSync(picked).isDirectory() &&
      !picked.toLowerCase().endsWith(".ipa") &&
      !picked.toLowerCase().endsWith(".nup");
    const sourceFolder = isFile ? path.dirname(picked) : picked;

    const gameKey = levelKeys.game(shop, objectId);
    const updatedGame = await updateGameRecord(gameKey, (current) => ({
      ...current,
      switchRomPath: isFile ? picked : sourceFolder,
    })).catch(() => null);

    const tid = (updatedGame?.switchTitleId || objectId).toUpperCase();
    let sizeBytes = 0;
    try {
      const st = fs.statSync(picked);
      if (!st.isDirectory()) sizeBytes = st.size;
    } catch {
      // ignore
    }

    const files: NxRomFileItem[] = [];

    if (isFile) {
      files.push({
        path: picked,
        name: path.basename(picked),
        sizeBytes,
        type: "base",
        titleId: tid,
        versionString: null,
      });
      try {
        const siblingNames = fs.readdirSync(sourceFolder);
        const prefix = tid.length >= 13 ? tid.slice(0, 13) : tid;
        for (const name of siblingNames) {
          const full = path.join(sourceFolder, name);
          if (full === picked) continue;
          const ext = path.extname(name).toLowerCase();
          if (![".nsp", ".nsz", ".xci", ".xcz"].includes(ext)) continue;
          const upper = name.toUpperCase();
          if (prefix && upper.includes(prefix)) {
            const st = fs.statSync(full);
            const isUpdate =
              upper.includes("UPD") ||
              upper.includes("[UPD]") ||
              (upper.includes("[0100") && upper.endsWith("800]"));
            const isDlc = upper.includes("DLC") || upper.includes("[DLC]");
            const type: "base" | "update" | "dlc" = isUpdate
              ? "update"
              : isDlc
                ? "dlc"
                : "update";
            files.push({
              path: full,
              name,
              sizeBytes: st.size,
              type,
              titleId: tid,
              versionString: null,
            });
          }
        }
      } catch {
        // ignore
      }
    } else {
      try {
        const entries = fs.readdirSync(sourceFolder);
        for (const name of entries) {
          const full = path.join(sourceFolder, name);
          const ext = path.extname(name).toLowerCase();
          if ([".nsp", ".nsz", ".xci", ".xcz", ".nup"].includes(ext)) {
            const st = fs.statSync(full);
            const upper = name.toUpperCase();
            const isUpdate = upper.includes("UPD") || upper.includes("[UPD]");
            const isDlc = upper.includes("DLC") || upper.includes("[DLC]");
            files.push({
              path: full,
              name,
              sizeBytes: st.size,
              type: isUpdate ? "update" : isDlc ? "dlc" : "base",
              titleId: tid,
              versionString: null,
            });
          }
        }
      } catch {
        // ignore
      }
    }

    const updateCount = files.filter((f) => f.type === "update").length;
    const dlcCount = files.filter((f) => f.type === "dlc").length;
    const totalSizeBytes = files.reduce(
      (acc, f) => acc + f.sizeBytes,
      isFile ? 0 : sizeBytes
    );

    const rom: NxRomGame = {
      id: tid,
      name: updatedGame?.title || path.basename(picked),
      titleId: tid,
      baseFilePath: isFile
        ? picked
        : files.find((f) => f.type === "base")?.path || picked,
      folderPath: sourceFolder,
      files,
      updateCount,
      dlcCount,
      totalSizeBytes: totalSizeBytes || sizeBytes,
      isNup: picked.toLowerCase().endsWith(".nup"),
      isDumpFolder:
        picked.toLowerCase().endsWith(".ipa") ||
        picked.toUpperCase().endsWith("_BUILD") ||
        fs.existsSync(path.join(sourceFolder, "base", "exefs", "main.npdm")) ||
        fs.existsSync(path.join(sourceFolder, "exefs", "main.npdm")),
      generation: shop,
    };

    return { rom, game: updatedGame };
  }
);

registerEvent("nxGetHubStatus", async () => NxHubService.getHubStatus());

registerEvent(
  "nxDeployToIosHub",
  async (
    _e,
    params: {
      titleId: string;
      gameTitle: string;
      gameDirectory?: string | null;
      deviceId: string;
      teamId?: string | null;
    }
  ) => NxHubService.deployRegisteredGameToDevice(params)
);

registerEvent("nxOpenXcodeAccounts", async () => {
  execFile("/usr/bin/open", ["-a", "Xcode"], () => {});
  return { ok: true };
});

registerEvent(
  "nxGetBuildEstimate",
  async (
    _e,
    params: {
      titleId?: string | null;
      gameName: string;
      totalSizeBytes: number;
      gameDirectory: string;
      isSwitch2: boolean;
    }
  ) => NxBuildService.estimateBuild(params)
);

registerEvent("nxGetMetalToolchainInfo", async () =>
  NxBuildService.detectMetalToolchain()
);

registerEvent("nxListIosDevicesAndTeams", async (_e, force = false) =>
  NxBuildService.listIosDevicesAndTeams(Boolean(force))
);

registerEvent("nxStartPortBuild", async (_e, options: NxPortBuildOptions) =>
  NxBuildService.startBuild(options)
);

registerEvent("nxCancelPortBuild", async () => NxBuildService.cancelBuild());

registerEvent("nxGetActiveBuildJob", async () => NxBuildService.getActiveJob());

registerEvent(
  "nxGetGameRuntimeConfig",
  async (_e, shop: "switch1" | "switch2", objectId: string) =>
    NxRuntimeConfigService.loadRuntimeConfig(shop, objectId)
);

registerEvent(
  "nxSaveGameRuntimeConfig",
  async (
    _e,
    shop: "switch1" | "switch2",
    objectId: string,
    config: NxGameRuntimeConfig
  ) => NxRuntimeConfigService.saveRuntimeConfig(shop, objectId, config)
);

registerEvent("nxGetGameLanguages", async (_e, appPath: string) =>
  NxScannerService.getSupportedLanguages(appPath)
);

registerEvent(
  "nxLaunchSwitchGame",
  async (_e, shop: "switch1" | "switch2", objectId: string) =>
    NxRuntimeConfigService.launchSwitchGame(shop, objectId)
);

registerEvent(
  "nxListPresets",
  async (_e, titleId: string, gameTitle?: string) =>
    NxRuntimeConfigService.listPresets(titleId, gameTitle)
);

registerEvent(
  "nxSavePreset",
  async (
    _e,
    titleId: string,
    name: string,
    config: NxGameRuntimeConfig,
    gameTitle?: string
  ) => NxRuntimeConfigService.saveCustomPreset(titleId, name, config, gameTitle)
);
