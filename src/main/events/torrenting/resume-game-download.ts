import { registerEvent } from "../register-event";
import { DownloadOrchestrator, logger } from "@main/services";
import { downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { EpicDownloadService } from "@main/services/stores/epic-download-service";
import { Downloader } from "@shared";
import type { GameShop } from "@types";

const resumeGameDownload = async (
  _event: Electron.IpcMainInvokeEvent,
  shop: GameShop,
  objectId: string,
  strategy: "interruptActive" | "queueIfActive" = "interruptActive"
) => {
  logger.log(
    `[Downloads] Resume requested for ${shop}:${objectId} (strategy=${strategy})`
  );

  if (process.platform === "darwin" && shop === "epic") {
    const gameKey = levelKeys.game(shop, objectId);
    const existing = await downloadsSublevel.get(gameKey).catch(() => null);
    if (existing?.downloader === Downloader.Epic && !existing.epic) {
      const game = await gamesSublevel.get(gameKey).catch(() => null);
      const res = await EpicDownloadService.startDownload({
        appName: objectId,
        title: game?.title || objectId,
        installBaseDir: existing.downloadPath || undefined,
      });
      if (!res.ok) {
        throw new Error(res.error || "Erro ao retomar download na Epic Games");
      }
      return;
    }
  }

  return DownloadOrchestrator.resumeDownload(shop, objectId, strategy);
};

registerEvent("resumeGameDownload", resumeGameDownload);
