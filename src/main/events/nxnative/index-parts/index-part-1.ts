import fs from "node:fs";
import path from "node:path";
import { shell } from "electron";
import type { UserPreferences } from "@types";
import { registerEvent } from "../../register-event";
import { db, levelKeys } from "@main/level";
import { NxPathsService } from "@main/services/nxnative/nx-paths";
import { NxRepoService } from "@main/services/nxnative/nx-repo-service";
import { NxCompatibilityService } from "@main/services/nxnative/nx-compatibility-service";
import { NxCloudScraperService } from "@main/services/nxnative/nx-cloud-scraper-service";
import { NxDownloadService, type StartSwitchDownloadParams } from "@main/services/nxnative/nx-download-service";
import { NxScannerService } from "@main/services/nxnative/nx-scanner-service";
import { CerberusPathsService } from "@main/services/cerberus-paths";
import { checkAndroidProfileSupport } from "@main/services/nxnative/nx-build-helpers";

registerEvent("nxGetRepoStatus", async (_e, fetchRemote = false) =>
  NxRepoService.getStatus(Boolean(fetchRemote))
);

registerEvent("nxCloneRepo", async (_e, destinationPath?: string) =>
  NxRepoService.cloneNxnative(destinationPath)
);

registerEvent("nxSyncUpstreamNxnative", async () =>
  NxRepoService.syncUpstreamNxnative()
);

registerEvent("nxSyncUpstreamNx2Android", async () =>
  NxRepoService.syncUpstreamNx2Android()
);

registerEvent("nxGetResolvedPaths", async () => {
  const [
    nxnative,
    nx2android,
    outputDir,
    appSupportDir,
    stagingDir,
    tempDir,
    nx2aHome,
    pythonInfo,
    cerberusCacheRoot,
  ] = await Promise.all([
    NxPathsService.resolveNxnativePath(),
    NxPathsService.resolveNx2AndroidPath(),
    NxPathsService.getOutputDirectory(),
    NxPathsService.getAppSupportDirectory(),
    NxPathsService.getStagingDirectory(),
    NxPathsService.getTempDirectory(),
    NxPathsService.getNx2AndroidHomeDirectory(),
    NxPathsService.findBestPython(),
    CerberusPathsService.getCacheRoot(),
  ]);
  return {
    nxnativePath: nxnative.path,
    nxnativeValid: nxnative.isValid,
    nx2androidPath: nx2android.path,
    nx2androidValid: nx2android.isValid,
    outputDir,
    defaultOutputDir:
      NxPathsService.getDefaultOutputDirectory(cerberusCacheRoot),
    appSupportDir,
    defaultAppSupportDir:
      NxPathsService.getDefaultAppSupportDirectory(cerberusCacheRoot),
    stagingDir,
    defaultStagingDir:
      NxPathsService.getDefaultStagingDirectory(cerberusCacheRoot),
    cerberusCacheRoot,
    defaultCerberusCacheRoot: CerberusPathsService.getDefaultCacheRootDir(),
    appBundleDir: CerberusPathsService.getAppBundleContainerDir(),
    nx2androidHomeDir: nx2aHome,
    defaultNx2androidHomeDir:
      NxPathsService.getDefaultNx2AndroidHomeDirectory(cerberusCacheRoot),
    tempDir,
    outputFreeBytes: NxPathsService.getDiskFreeBytes(outputDir),
    stagingFreeBytes: NxPathsService.getDiskFreeBytes(stagingDir),
    cacheRootFreeBytes: NxPathsService.getDiskFreeBytes(cerberusCacheRoot),
    pythonPath: pythonInfo.path || "",
    pythonVersion: pythonInfo.version || "",
    hasAndroidModules: Boolean(pythonInfo.hasAndroidModules),
  };
});

registerEvent(
  "nxApplyCacheRootPreset",
  async (
    _e,
    mode: "app-adjacent" | "custom",
    customRoot?: string,
    includeOutput = false
  ) => {
    let rawPrefs: UserPreferences = {};
    try {
      rawPrefs =
        ((await db.get<string, UserPreferences>(levelKeys.userPreferences, {
          valueEncoding: "json",
        })) as UserPreferences) || {};
    } catch {
      rawPrefs = {};
    }

    const resolvedRoot =
      mode === "app-adjacent"
        ? CerberusPathsService.getDefaultCacheRootDir()
        : customRoot?.trim()
          ? path.resolve(customRoot.trim())
          : CerberusPathsService.getDefaultCacheRootDir();

    fs.mkdirSync(resolvedRoot, { recursive: true });

    const updatedPrefs: UserPreferences = {
      ...rawPrefs,
      cerberusCacheRoot: resolvedRoot,
      ...(includeOutput
        ? { nxPortedOutputFolder: path.join(resolvedRoot, "Ports") }
        : {}),
      nxStagingFolder: path.join(resolvedRoot, "Staging"),
      nxAppSupportFolder: path.join(resolvedRoot, "AppSupport"),
      nx2androidHomeFolder: path.join(resolvedRoot, "nx2android"),
    };

    await db.put(levelKeys.userPreferences, updatedPrefs, {
      valueEncoding: "json",
    });

    const [
      nxnative,
      nx2android,
      outputDir,
      appSupportDir,
      stagingDir,
      tempDir,
      nx2aHome,
      pythonInfo,
    ] = await Promise.all([
      NxPathsService.resolveNxnativePath(),
      NxPathsService.resolveNx2AndroidPath(),
      NxPathsService.getOutputDirectory(),
      NxPathsService.getAppSupportDirectory(),
      NxPathsService.getStagingDirectory(),
      NxPathsService.getTempDirectory(),
      NxPathsService.getNx2AndroidHomeDirectory(),
      NxPathsService.findBestPython(),
    ]);

    return {
      nxnativePath: nxnative.path,
      nxnativeValid: nxnative.isValid,
      nx2androidPath: nx2android.path,
      nx2androidValid: nx2android.isValid,
      outputDir,
      defaultOutputDir: NxPathsService.getDefaultOutputDirectory(resolvedRoot),
      appSupportDir,
      defaultAppSupportDir:
        NxPathsService.getDefaultAppSupportDirectory(resolvedRoot),
      stagingDir,
      defaultStagingDir:
        NxPathsService.getDefaultStagingDirectory(resolvedRoot),
      cerberusCacheRoot: resolvedRoot,
      defaultCerberusCacheRoot: CerberusPathsService.getDefaultCacheRootDir(),
      appBundleDir: CerberusPathsService.getAppBundleContainerDir(),
      nx2androidHomeDir: nx2aHome,
      defaultNx2androidHomeDir:
        NxPathsService.getDefaultNx2AndroidHomeDirectory(resolvedRoot),
      tempDir,
      outputFreeBytes: NxPathsService.getDiskFreeBytes(outputDir),
      stagingFreeBytes: NxPathsService.getDiskFreeBytes(stagingDir),
      cacheRootFreeBytes: NxPathsService.getDiskFreeBytes(resolvedRoot),
      pythonPath: pythonInfo.path || "",
      pythonVersion: pythonInfo.version || "",
      hasAndroidModules: Boolean(pythonInfo.hasAndroidModules),
    };
  }
);

registerEvent("nxCheckAndroidProfileSupport", async (_e, titleId: string) => {
  const nx2a = await NxPathsService.resolveNx2AndroidPath();
  return checkAndroidProfileSupport(nx2a.isValid ? nx2a.path : null, titleId);
});

registerEvent(
  "nxMigrateAppSupportFolder",
  async (_e, sourceDir: string, targetDir: string) =>
    NxPathsService.migrateDirectoryContents(sourceDir, targetDir)
);

registerEvent("nxGetSystemHardwareInfo", async () =>
  NxPathsService.getHardwareInfo()
);

registerEvent("nxRevealInFinder", async (_e, targetPath: string) => {
  if (targetPath) {
    shell.showItemInFolder(targetPath);
  }
});

registerEvent("nxGetCompatibleGames", async (_e, forceRefresh = false) =>
  NxCompatibilityService.getCompatibleGames(Boolean(forceRefresh))
);

registerEvent("nxRefreshCompatibleGames", async () =>
  NxCompatibilityService.refreshCompatibleGames()
);

registerEvent("nxSyncSwitchSources", async () =>
  NxCloudScraperService.syncAllSwitchSources()
);

registerEvent("nxResolveGameStreams", async (_e, titleId: string) =>
  NxCloudScraperService.getStreamsForTitleId(titleId)
);

registerEvent(
  "nxResolveLiveGameStreams",
  async (
    _e,
    titleId: string,
    title: string,
    generation: "switch1" | "switch2"
  ) =>
    NxCloudScraperService.resolveStreamsForSingleGame(
      titleId,
      title,
      generation
    )
);

registerEvent(
  "nxStartSwitchGameDownload",
  async (_e, params: StartSwitchDownloadParams) =>
    NxDownloadService.startSwitchGameDownload(params)
);

registerEvent("nxOpenExternalUrl", async (_e, url: string) => {
  if (url) {
    await shell.openExternal(url);
  }
});

registerEvent("nxScanLibraryAndRoms", async () =>
  NxScannerService.scanAndSyncToLibrary()
);
