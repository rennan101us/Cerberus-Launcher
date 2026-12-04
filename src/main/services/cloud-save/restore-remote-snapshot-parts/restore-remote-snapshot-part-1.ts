import { isAxiosError } from "axios";
import type { CloudSaveGameId, CloudSavePathContext, RemoteGameSnapshot, RemoteSnapshotSummary, RestoreProgressPayload } from "@types";
import { downloadRemoteSnapshotToTemp } from "../download-remote-snapshot-to-temp";
import { listRemoteGameSnapshots } from "../list-remote-game-snapshots";
import { mapWithConcurrency, MAX_CONCURRENT_RESTORE_OPERATIONS } from "../map-with-concurrency";
import { resolveRestoreManifestTargets } from "../resolve-remote-snapshot-targets";
import { verifyDownloadedRestoreFile } from "../verify-downloaded-restore-file";
import { getCloudSaveCustomPathBindings, registerCloudSaveCustomPaths } from "../custom-path-store";
import { inferCustomPathKind } from "../custom-path-kind";
import { bindCloudSaveCustomPathToLocalPath, CLOUD_SAVE_CUSTOM_PATH_PREFIX, cloudSaveCustomPathContextFromPathContext } from "../custom-path";

export interface RestoreCloudSaveContext {
  environmentId: string;
  pathContext: CloudSavePathContext;
}

export type DownloadedRestoreFile = Awaited<
  ReturnType<typeof downloadRemoteSnapshotToTemp>
>[number];

export type RestorePlanAction = Awaited<
  ReturnType<typeof resolveRestoreManifestTargets>
>["actions"][number];

export const verifyDownloadedRestoreFiles = async (
  downloadedFiles: DownloadedRestoreFile[],
  emitProgress: (
    stage: RestoreProgressPayload["stage"],
    processedFiles: number,
    totalFiles: number
  ) => void
) => {
  const downloadedFilesByContent = new Map<string, DownloadedRestoreFile[]>();
  for (const file of downloadedFiles) {
    const key = JSON.stringify([file.hash, file.sizeBytes]);
    const existing = downloadedFilesByContent.get(key) ?? [];
    if (existing.some((item) => item.tempPath !== file.tempPath)) {
      throw new Error("Downloaded restore blob is inconsistent");
    }
    downloadedFilesByContent.set(key, [...existing, file]);
  }

  let verifiedFiles = 0;
  emitProgress("verifying", 0, downloadedFiles.length);
  await mapWithConcurrency(
    [...downloadedFilesByContent.values()],
    MAX_CONCURRENT_RESTORE_OPERATIONS,
    async (group) => {
      const [file] = group;
      const integrity = await verifyDownloadedRestoreFile({
        tempPath: file.tempPath,
        expectedHash: file.hash,
      });
      if (!integrity.ok) {
        throw new Error("Restore file integrity check failed");
      }
    },
    (_result, group) => {
      verifiedFiles += group.length;
      emitProgress("verifying", verifiedFiles, downloadedFiles.length);
    }
  );
};

export const registerRestoredCustomPaths = async (
  actions: RestorePlanAction[],
  gameId: CloudSaveGameId,
  pathContext: CloudSavePathContext,
  gamePlatform?: string | null
) => {
  const actionByCustomRawPath = new Map<string, RestorePlanAction>();
  for (const action of actions) {
    if (
      action.rawPath.startsWith(CLOUD_SAVE_CUSTOM_PATH_PREFIX) &&
      !actionByCustomRawPath.has(action.rawPath)
    ) {
      actionByCustomRawPath.set(action.rawPath, action);
    }
  }
  if (actionByCustomRawPath.size === 0) return;

  const customPathContext =
    cloudSaveCustomPathContextFromPathContext(pathContext);
  const existingBindings = await getCloudSaveCustomPathBindings(
    gameId.shop,
    gameId.objectId,
    customPathContext
  );
  const existingKinds = new Map(
    [...existingBindings.ready, ...existingBindings.unresolved].map(
      ({ rawPath, kind }) => [rawPath, kind] as const
    )
  );
  const boundCustomPaths = [...actionByCustomRawPath].map(
    ([rawPath, target]) => {
      const kind = inferCustomPathKind(
        rawPath,
        actions.filter((action) => action.rawPath === rawPath),
        {
          shop: gameId.shop,
          platform: gamePlatform,
          storedKind: existingKinds.get(rawPath),
        }
      );
      return {
        ...bindCloudSaveCustomPathToLocalPath(
          rawPath,
          kind === "file" ? target.targetPath : target.restoreRootPath,
          customPathContext
        ),
        kind,
      };
    }
  );
  await registerCloudSaveCustomPaths(
    gameId.shop,
    gameId.objectId,
    boundCustomPaths
  );
};

export const assertSnapshotStillCurrent = async (
  gameId: CloudSaveGameId,
  expected: RemoteSnapshotSummary | RemoteGameSnapshot
) => {
  try {
    const current = (
      await listRemoteGameSnapshots(gameId.objectId, gameId.shop)
    )[0];
    return current?.id === expected.id && current.version === expected.version
      ? current
      : (current ?? null);
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
};
