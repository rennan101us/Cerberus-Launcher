import { downloadsSublevel, levelKeys } from "@main/level";
import { WindowManager } from "@main/services/window-manager";
import { DepotDownloaderServiceImplLayer2 } from "./depot-downloader-service-parts/depot-downloader-service-layer-2";
export * from "./depot-downloader-service-parts/depot-downloader-service-shared";

export class DepotDownloaderServiceImpl extends DepotDownloaderServiceImplLayer2 {
  public submitInput(appId: string, value: string): boolean {
    const entry = this.activeDownloads.get(appId);
    if (!entry?.child?.stdin?.writable) return false;
    entry.child.stdin.write(`${value}\n`);
    entry.progress = {
      ...entry.progress,
      status: "downloading",
      prompt: undefined,
      qrDataUrl: undefined,
      message: "Código enviado...",
    };
    void this.emitProgress(entry);
    return true;
  }

  public async cancelDownload(appId: string): Promise<void> {
    const entry = this.activeDownloads.get(appId);
    if (entry) {
      entry.cancelled = true;
      entry.child?.kill("SIGTERM");
    }
    const gameKey = levelKeys.game("steam", appId);
    await downloadsSublevel.del(gameKey).catch(() => {});
    WindowManager.sendToAppWindows("on-library-batch-complete");
  }
}

export const DepotDownloaderService = new DepotDownloaderServiceImpl();
