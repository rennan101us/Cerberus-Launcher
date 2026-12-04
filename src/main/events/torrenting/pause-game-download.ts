import { registerEvent } from "../register-event";
import { DownloadOrchestrator } from "@main/services";
import { DownloadManager } from "@main/services/download/download-manager";
import { EpicDownloadService } from "@main/services/stores/epic-download-service";
import { downloadsSublevel, levelKeys } from "@main/level";
import { Downloader } from "@shared";
import type { GameShop } from "@types";

const pauseGameDownload = async (
  _event: Electron.IpcMainInvokeEvent,
  shop: GameShop,
  objectId: string,
  confirmed = false
) => {
  if (process.platform === "darwin" && shop === "epic") {
    const gameKey = levelKeys.game(shop, objectId);
    const existing = await downloadsSublevel.get(gameKey).catch(() => null);
    if (existing?.downloader === Downloader.Epic && !existing.epic) {
      await EpicDownloadService.cancelDownload(objectId);
      await downloadsSublevel
        .put(gameKey, { ...existing, status: "paused", queued: false })
        .catch(() => {});
      return;
    }
  }

  return DownloadOrchestrator.pauseDownloadById(shop, objectId, confirmed);
};

registerEvent("pauseGameDownload", pauseGameDownload);
registerEvent(
  "getDownloadPauseWarning",
  (_event: Electron.IpcMainInvokeEvent, shop: GameShop, objectId: string) =>
    DownloadManager.requiresPauseConfirmation(levelKeys.game(shop, objectId))
);
