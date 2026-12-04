import type { BuildLocalGameSnapshotInput, BuildLocalGameSnapshotPipelineInput, BuildSnapshotAggregateHashInput, DeleteLocalSaveTarget, GetSaveRulesForGameInput, ReplaceRestoreTarget, ResolveRestoreTargetsInput, ShouldSkipRestoreFileInput, CheckCloudSaveCustomPathOverlapInput } from "@types";
import { logger } from "./logger";
import { NativeAddonLayer1 } from "./native-addon-parts/native-addon-layer-1";
import type { NativeBgraScreenshotOptions, InPlaceExtractionOptions, SystemProcessMap } from "./native-addon-parts/native-addon-shared";
export * from "./native-addon-parts/native-addon-shared";

export class NativeAddon extends NativeAddonLayer1 {
  public static getWindowsWindowBounds(windowHandle: string) {
    if (process.platform !== "win32") return null;

    try {
      return this.load().getWindowsWindowBounds?.(windowHandle) ?? null;
    } catch (error) {
      logger.error("Failed to read the Windows window bounds", error);
      return null;
    }
  }

  public static prepareWindowsDesktopCapture() {
    if (process.platform !== "win32") return;

    try {
      void this.load()
        .prepareWindowsDesktopCapture?.()
        .catch((error) => {
          logger.warn("Failed to prepare desktop duplication", error);
        });
    } catch (error) {
      logger.warn("Failed to prepare desktop duplication", error);
    }
  }

  public static releaseWindowsDesktopCapture() {
    if (process.platform !== "win32") return;

    try {
      void this.load()
        .releaseWindowsDesktopCapture?.()
        .catch((error) => {
          logger.warn("Failed to release desktop duplication", error);
        });
    } catch (error) {
      logger.warn("Failed to release desktop duplication", error);
    }
  }

  public static async captureWindowsDesktopFrame(windowHandle: string) {
    if (process.platform !== "win32") return null;

    try {
      return (
        (await this.load().captureWindowsDesktopFrame?.(windowHandle)) ?? null
      );
    } catch (error) {
      logger.warn("Desktop duplication failed, using window capture", error);
      return null;
    }
  }

  public static encodeBgraScreenshot(options: NativeBgraScreenshotOptions) {
    return this.load().encodeBgraScreenshot(options);
  }

  public static getLinuxWindowClientPid(windowId: string) {
    if (process.platform !== "linux") return null;

    try {
      return this.load().getLinuxWindowClientPid?.(windowId) ?? null;
    } catch (error) {
      logger.error("Failed to resolve the Linux window client process", error);
      return null;
    }
  }

  public static getKdeFocusedProcessId() {
    if (process.platform !== "linux") return undefined;

    try {
      const getFocusedProcessId = this.load().getKdeFocusedProcessId;
      if (!getFocusedProcessId) return undefined;
      return getFocusedProcessId() ?? null;
    } catch (error) {
      logger.warn("Failed to read the KWin active window", error);
      return undefined;
    }
  }

  public static startKdeFocusWatch() {
    if (process.platform !== "linux") return;

    try {
      this.load().startKdeFocusWatch?.();
    } catch (error) {
      logger.warn("Failed to start the KWin focus watch", error);
    }
  }

  public static stopKdeFocusWatch() {
    this.nativeModule?.stopKdeFocusWatch?.();
  }

  public static getSystemProcessMap(): Promise<SystemProcessMap | null> {
    return new Promise((resolve) => {
      try {
        const worker = this.getWorker();
        this.pendingResolvers.push({ type: "map", resolve });
        worker.postMessage("map");
      } catch {
        resolve(null);
      }
    });
  }

  public static extractArchiveInPlace(
    options: InPlaceExtractionOptions,
    onProgress: (fraction: number) => void
  ) {
    return this.load().extractArchiveInPlace(options, onProgress);
  }

  public static inPlaceJournalExists(archivePath: string) {
    return this.load().inPlaceJournalExists(archivePath);
  }

  public static buildLocalGameSnapshotPipeline(
    input: BuildLocalGameSnapshotPipelineInput
  ) {
    return this.load().buildLocalGameSnapshotPipeline(input);
  }

  public static buildLocalGameSnapshot(input: BuildLocalGameSnapshotInput) {
    return this.load().buildLocalGameSnapshot(input);
  }

  public static getSaveRulesForGame(input: GetSaveRulesForGameInput) {
    return this.load().getSaveRulesForGame(input);
  }

  public static checkCloudSaveCustomPathOverlap(
    input: CheckCloudSaveCustomPathOverlapInput
  ) {
    return this.load().checkCloudSaveCustomPathOverlap(input);
  }

  public static buildSnapshotAggregateHash(
    input: BuildSnapshotAggregateHashInput
  ) {
    return this.load().buildSnapshotAggregateHash(input);
  }

  public static uploadLocalSaveBlob(
    absolutePath: string,
    uploadUrl: string,
    contentLength: string,
    checksumSha256: string
  ) {
    return this.load().uploadLocalSaveBlob(
      absolutePath,
      uploadUrl,
      contentLength,
      checksumSha256
    );
  }

  public static resolveRestoreTargets(input: ResolveRestoreTargetsInput) {
    return this.load().resolveRestoreTargets(input);
  }

  public static downloadRestoreBlobToTemp(
    snapshotId: string,
    hash: string,
    expectedSizeBytes: number,
    downloadUrl: string,
    tempRoot: string
  ) {
    return this.load().downloadRestoreBlobToTemp(
      snapshotId,
      hash,
      expectedSizeBytes,
      downloadUrl,
      tempRoot
    );
  }

  public static verifyDownloadedRestoreFile(
    tempPath: string,
    expectedHash: string
  ) {
    return this.load().verifyDownloadedRestoreFile(tempPath, expectedHash);
  }

  public static shouldSkipRestoreFile(input: ShouldSkipRestoreFileInput) {
    return this.load().shouldSkipRestoreFile(
      input.localPath,
      input.expectedHash
    );
  }

  public static replaceRestoreTargets(files: ReplaceRestoreTarget[]) {
    return this.load().replaceRestoreTargets(files);
  }

  public static deleteLocalSaveTargets(
    files: DeleteLocalSaveTarget[],
    cleanupRootPaths?: string[]
  ) {
    return this.load().deleteLocalSaveTargets(files, cleanupRootPaths);
  }

  public static cleanupRestoreTempSnapshot(
    snapshotId: string,
    tempRoot: string
  ) {
    return this.load().cleanupRestoreTempSnapshot(snapshotId, tempRoot);
  }
}
