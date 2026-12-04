import fs from "node:fs";
import path from "node:path";
import { Downloader } from "@shared";
import type { Download } from "@types";
import { downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { EpicDownloadProgressParser } from "@main/services/epic/download";
import { CrossOverDetector, CrossOverDiscovery, DEFAULT_BOTTLE_NAME } from "@main/services/crossover";
import { LocalNotificationManager } from "@main/services/notifications/local-notifications";
import { WindowManager } from "@main/services/window-manager";
import { logger } from "@main/services/logger";
import { runLegendary } from "../legendary-cli";
import { EpicStoreService } from "../epic-store-service";
import { EpicDownloadServiceImplLayer1 } from "./epic-download-service-layer-1";
import type { ActiveEpicDownload } from "./epic-download-service-shared";

export class EpicDownloadServiceImplLayer2 extends EpicDownloadServiceImplLayer1 {
  public async startDownload(params: {
    appName: string;
    title: string;
    installBaseDir?: string;
  }): Promise<{ ok: boolean; error?: string }> {
    const { appName, title } = params;
    if (this.activeDownloads.has(appName)) {
      return { ok: true };
    }

    const account = EpicStoreService.getAccount();
    if (!account.connected) {
      return { ok: false, error: "Conta Epic Games não conectada" };
    }

    const bottlesDir = await CrossOverDetector.getBottlesDirectory();
    const baseDir =
      params.installBaseDir?.trim() ||
      path.join(bottlesDir, DEFAULT_BOTTLE_NAME, "drive_c", "Games", "Epic");
    await fs.promises.mkdir(baseDir, { recursive: true });

    const gameKey = levelKeys.game("epic", appName);
    let downloadRecord: Download = {
      shop: "epic",
      objectId: appName,
      uri: `epic://${appName}`,
      folderName: appName,
      downloadPath: baseDir,
      progress: 0,
      downloader: Downloader.Epic,
      bytesDownloaded: 0,
      fileSize: null,
      shouldSeed: false,
      status: "active",
      queued: false,
      timestamp: Date.now(),
      extracting: false,
      automaticallyExtract: false,
      automaticallyDeleteArchiveFiles: false,
    };
    await downloadsSublevel.put(gameKey, downloadRecord);

    const abortController = new AbortController();
    const entry: ActiveEpicDownload = {
      appName,
      title,
      abortController,
      cancelled: false,
      progress: {
        provider: "epic",
        storeId: appName,
        title,
        status: "preparing",
        progress: 0,
        message: "Preparando download na Epic Games...",
      },
    };
    this.activeDownloads.set(appName, entry);
    this.emitProgress(entry, downloadRecord);

    const parser = new EpicDownloadProgressParser(0, 0, 0);
    let lastPersistTime = 0;

    void runLegendary(
      [
        "-y",
        "install",
        appName,
        "--platform",
        "Windows",
        "--base-path",
        baseDir,
        "--skip-sdl",
        "--skip-dlcs",
      ],
      {
        signal: abortController.signal,
        onLine: (line) => {
          parser.line(line);
          const s = parser.state;
          entry.progress = {
            ...entry.progress,
            status: s.preparing ? "preparing" : "downloading",
            progress: s.progress,
            bytesDownloaded: s.bytesDownloaded,
            fileSize: s.fileSize > 0 ? s.fileSize : undefined,
            speedBytesPerSecond: s.downloadSpeed,
            message: line.trim(),
          };
          downloadRecord = {
            ...downloadRecord,
            progress: s.progress,
            bytesDownloaded: s.bytesDownloaded,
            fileSize: s.fileSize > 0 ? s.fileSize : downloadRecord.fileSize,
            status: "active",
          };
          const now = Date.now();
          if (now - lastPersistTime > 1_000) {
            lastPersistTime = now;
            void downloadsSublevel.put(gameKey, downloadRecord).catch(() => {});
          }
          this.emitProgress(entry, downloadRecord);
        },
      }
    )
      .then(async (res) => {
        this.activeDownloads.delete(appName);

        if (entry.cancelled) {
          await downloadsSublevel.del(gameKey).catch(() => {});
          entry.progress = { ...entry.progress, status: "cancelled" };
          this.emitProgress(entry);
          return;
        }

        if (res.code === 0 && !parser.state.failed) {
          const installed = EpicStoreService.readInstalledMap()[appName];
          let resolvedExe: string | null = null;
          if (installed?.install_path && installed?.executable) {
            const fullExe = path.join(
              installed.install_path,
              installed.executable.replace(/\\/g, path.sep)
            );
            if (fs.existsSync(fullExe)) {
              resolvedExe = fullExe;
            }
          }
          if (!resolvedExe && installed?.install_path) {
            const exes = await CrossOverDiscovery.findExecutablesInDir(
              installed.install_path,
              0,
              4
            );
            if (exes.length > 0) {
              resolvedExe = CrossOverDiscovery.pickPrimaryExecutable(
                title,
                exes
              );
            }
          }

          downloadRecord = {
            ...downloadRecord,
            progress: 1,
            bytesDownloaded:
              parser.state.fileSize || downloadRecord.bytesDownloaded,
            fileSize: parser.state.fileSize || downloadRecord.fileSize,
            folderName: installed?.install_path
              ? path.basename(installed.install_path)
              : appName,
            status: "complete",
          };
          await downloadsSublevel.put(gameKey, downloadRecord).catch(() => {});

          const existingGame = await gamesSublevel
            .get(gameKey)
            .catch(() => null);
          if (existingGame) {
            await gamesSublevel.put(gameKey, {
              ...existingGame,
              executablePath:
                resolvedExe ?? existingGame.executablePath ?? null,
              executablePathUpdatedAt: resolvedExe
                ? new Date()
                : (existingGame.executablePathUpdatedAt ?? null),
              installedSizeInBytes:
                installed?.install_size ??
                (parser.state.fileSize || existingGame.installedSizeInBytes),
              macOSCompatibility: existingGame.macOSCompatibility ?? {
                bottleName: DEFAULT_BOTTLE_NAME,
                graphicsBackend: "d3dmetal",
                syncMode: "msync",
              },
            });
          }

          entry.progress = {
            ...entry.progress,
            status: "completed",
            progress: 1,
            installPath: installed?.install_path,
            message: "Download Epic concluído!",
          };
          this.emitProgress(entry, downloadRecord);
          await LocalNotificationManager.createNotification(
            "DOWNLOAD_COMPLETE",
            `${title} baixado da Epic Games`,
            "Jogo instalado e pronto para jogar no Red Wine."
          ).catch(() => {});
          WindowManager.sendToAppWindows("on-library-batch-complete");
        } else {
          const errMsg = `Download Epic falhou (código ${res.code})`;
          downloadRecord = { ...downloadRecord, status: "error" };
          await downloadsSublevel.put(gameKey, downloadRecord).catch(() => {});
          entry.progress = {
            ...entry.progress,
            status: "error",
            error: errMsg,
            message: errMsg,
          };
          this.emitProgress(entry, downloadRecord);
        }
      })
      .catch(async (err) => {
        this.activeDownloads.delete(appName);
        const msg =
          err instanceof Error ? err.message : "Erro ao baixar da Epic";
        logger.error("[EpicDownload] Failed", err);
        downloadRecord = { ...downloadRecord, status: "error" };
        await downloadsSublevel.put(gameKey, downloadRecord).catch(() => {});
        entry.progress = {
          ...entry.progress,
          status: "error",
          error: msg,
          message: msg,
        };
        this.emitProgress(entry, downloadRecord);
      });

    return { ok: true };
  }
}
