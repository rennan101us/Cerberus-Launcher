import { findDownloadInstaller } from "@main/helpers/find-game-installer";
import { db, downloadsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { Downloader } from "@shared";
import type { Download, ExtractionFailure, GameShop, UserPreferences } from "@types";
import fs from "node:fs";
import { ExtractionProgress } from "../7zip";
import { type ArchiveExtractors } from "../archive-extraction";
import { logger } from "../logger";
import { platformToSystem } from "@main/helpers";
import { WindowManager } from "../window-manager";
import { isPs4PkgPath, readPs4PkgInfo } from "../ps4-pkg";
import { PROGRESS_THROTTLE_MS, findPs4Pkgs, PS4_PKG_KIND_ORDER, isInPlaceExtractionEnabled, archiveExtractors } from "./gfm-shared";

export class GameFilesManagerLayer1 {
  protected lastProgressUpdateTime = 0;

  protected lastProgressUpdateValue = 0;

  protected inPlaceExtractionEnabled: Promise<boolean> | null = null;

  protected readonly extractors: ArchiveExtractors = {
    ...archiveExtractors,
    inPlaceEnabled: () =>
      (this.inPlaceExtractionEnabled ??= isInPlaceExtractionEnabled()),
  };

  protected static readonly ps4Extractions = new Map<string, AbortController>();

  constructor(
    protected readonly shop: GameShop,
    protected readonly objectId: string
  ) {}

  protected updateExtractionProgress(progress: number, force = false) {
    const now = Date.now();

    if (!force && now - this.lastProgressUpdateTime < PROGRESS_THROTTLE_MS) {
      return;
    }

    if (!force && progress < this.lastProgressUpdateValue) {
      return;
    }

    this.lastProgressUpdateValue = progress;
    this.lastProgressUpdateTime = now;

    WindowManager.sendToAppWindows(
      "on-extraction-progress",
      this.shop,
      this.objectId,
      progress
    );
  }

  protected readonly handleProgress = (progress: ExtractionProgress) => {
    console.log(`handleProgress: ${progress.percent}% - ${progress.file}`);
    this.updateExtractionProgress(progress.percent / 100);
  };

  static cancelPs4Extraction(shop: GameShop, objectId: string) {
    this.ps4Extractions.get(levelKeys.game(shop, objectId))?.abort();
  }

  protected get gameKey() {
    return levelKeys.game(this.shop, this.objectId);
  }

  protected async resetExtractingState() {
    const download = await downloadsSublevel.get(this.gameKey);

    if (!download) return;

    const status =
      download.progress === 1
        ? download.shouldSeed && download.downloader === Downloader.Torrent
          ? "seeding"
          : "complete"
        : download.status;

    const hasInstaller = (await findDownloadInstaller(download)) !== null;

    await downloadsSublevel.put(this.gameKey, {
      ...download,
      status,
      queued: false,
      extracting: false,
      hasInstaller,
    });
    WindowManager.sendDownloadsUpdated();
  }

  protected async setExtractionFailedState(
    error: unknown,
    targetPath?: string,
    failure: ExtractionFailure | null = null
  ) {
    logger.error(
      `[GameFilesManager] Extraction failed for ${this.objectId}${targetPath ? ` at ${targetPath}` : ""}`,
      error
    );

    await this.resetExtractingState();

    WindowManager.sendToAppWindows(
      "on-extraction-failed",
      this.shop,
      this.objectId,
      failure
    );

    this.lastProgressUpdateTime = 0;
    this.lastProgressUpdateValue = 0;
  }

  async failExtraction(error: unknown, targetPath?: string) {
    await this.setExtractionFailedState(error, targetPath);
  }

  async failMissingExtractionSource(targetPath?: string) {
    await this.setExtractionFailedState(
      new Error("No downloaded file was found to extract"),
      targetPath,
      { reason: "file-not-found" }
    );
  }

  protected async isPs4Game() {
    const game = await gamesSublevel.get(this.gameKey);
    return (
      game?.shop === "launchbox" && platformToSystem(game.platform) === "ps4"
    );
  }

  protected async collectPs4Pkgs(sourcePath: string) {
    const stats = await fs.promises.stat(sourcePath);
    const pkgPaths = stats.isFile()
      ? [sourcePath].filter(isPs4PkgPath)
      : await findPs4Pkgs(sourcePath);

    const pkgs: {
      pkgPath: string;
      titleId: string;
      kind: "game" | "patch";
      appVersion: string;
      size: number;
    }[] = [];

    for (const pkgPath of pkgPaths) {
      const info = await readPs4PkgInfo(pkgPath).catch(() => null);
      if (
        !info ||
        info.isDeltaPatch ||
        (info.kind !== "game" && info.kind !== "patch")
      ) {
        logger.info(
          `[GameFilesManager] Keeping PS4 PKG as is: ${pkgPath}`,
          info ? { kind: info.kind, isDeltaPatch: info.isDeltaPatch } : null
        );
        continue;
      }

      pkgs.push({
        pkgPath,
        titleId: info.titleId,
        kind: info.kind,
        appVersion: info.appVersion ?? "",
        size: (await fs.promises.stat(pkgPath)).size,
      });
    }

    return pkgs.toSorted(
      (a, b) =>
        PS4_PKG_KIND_ORDER[a.kind] - PS4_PKG_KIND_ORDER[b.kind] ||
        a.appVersion.localeCompare(b.appVersion)
    );
  }

  protected async shouldDeleteArchives(download?: Download | null) {
    if (this.shop === "switch1" || this.shop === "switch2") {
      return true;
    }

    const userPreferences = await db.get<string, UserPreferences | null>(
      levelKeys.userPreferences,
      { valueEncoding: "json" }
    );

    return (
      download?.automaticallyDeleteArchiveFiles ??
      userPreferences?.deleteArchiveFilesAfterExtractionByDefault ??
      true
    );
  }
}
