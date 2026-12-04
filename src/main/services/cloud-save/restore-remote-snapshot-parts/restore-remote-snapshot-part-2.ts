import { logger } from "@main/services/logger";
import { SystemPath } from "@main/services/system-path";
import type { CloudSaveGameId, RemoteGameSnapshot, RemoteSnapshotSummary, ReplaceRestoreTarget, RestoreProgressPayload, RestoreRemoteSnapshotResult } from "@types";
import { NativeAddon } from "../../native-addon";
import { assertCloudSaveSubscription } from "../cloud-save-access";
import { cloudSaveFileKey } from "../cloud-save-contract";
import { getCloudSaveGameContext } from "../cloud-save-game-context";
import { downloadRemoteSnapshotToTemp } from "../download-remote-snapshot-to-temp";
import { listRemoteGameSnapshots } from "../list-remote-game-snapshots";
import { replaceRestoreTargets } from "../replace-restore-targets";
import { buildRestoreReplacements, isRestoreReplacementSuccessful, resolveRestoreDownloadSources, selectRestoreFiles } from "../restore-replacements";
import { assertRetroArchRestoreSelectionUnchanged, migrateRetroArchManifest } from "../retroarch-snapshot-migration";
import { getRestoreVersionDecision } from "../restore-version-policy";
import { getRemoteSnapshotRestoreManifest, resolveRestoreManifestTargets } from "../resolve-remote-snapshot-targets";
import { saveCloudSaveSyncAnchor } from "../sync-anchor";
import { finalizeEmulatorRestore, getEmulatorSaveProvider } from "../emulator-save-provider";
import { assertRestorePlanUnchanged } from "../emulator-restore-plan";
import { verifyDownloadedRestoreFiles, assertSnapshotStillCurrent, registerRestoredCustomPaths } from "./restore-remote-snapshot-part-1";
import type { RestoreCloudSaveContext } from "./restore-remote-snapshot-part-1";

export const restoreRemoteSnapshot = async (
  snapshotId: string,
  gameId: CloudSaveGameId,
  onProgress?: (progress: RestoreProgressPayload) => void,
  knownSnapshot?: RemoteSnapshotSummary | RemoteGameSnapshot,
  suppliedContext?: RestoreCloudSaveContext,
  requestedEntryIds?: string[],
  updateAnchor = true,
  carriedUnresolvedEntryIds: string[] = [],
  versionChangeAttempt = 0,
  assertEnvironmentCurrent?: () => Promise<void>
): Promise<RestoreRemoteSnapshotResult> => {
  assertCloudSaveSubscription();

  const emitProgress = (
    stage: RestoreProgressPayload["stage"],
    processedFiles: number,
    totalFiles: number
  ) => onProgress?.({ gameId, stage, processedFiles, totalFiles });

  const snapshot =
    knownSnapshot ??
    (await listRemoteGameSnapshots(gameId.objectId, gameId.shop)).find(
      (item) => item.id === snapshotId
    );
  if (!snapshot) throw new Error("cloud_save_restore_snapshot_not_found");
  const tempSnapshotId = `${snapshot.id}-${snapshot.version}`;

  emitProgress("starting", 0, 0);
  const originalManifest = await getRemoteSnapshotRestoreManifest(snapshot);
  if (
    originalManifest.snapshot.shop !== gameId.shop ||
    originalManifest.snapshot.objectId !== gameId.objectId
  ) {
    throw new Error("Restore snapshot does not belong to the requested game");
  }

  const resolvedGameContext = await getCloudSaveGameContext(
    gameId.objectId,
    gameId.shop
  );
  const retroArchGame =
    resolvedGameContext.game &&
    getEmulatorSaveProvider(resolvedGameContext.game) === "retroarch"
      ? resolvedGameContext.game
      : null;
  const retroArchBindingStore = retroArchGame
    ? await import("../retroarch-state-bindings")
    : null;
  const migration =
    retroArchGame && retroArchBindingStore
      ? migrateRetroArchManifest(
          retroArchGame,
          originalManifest,
          (await retroArchBindingStore.loadRetroArchBindings(retroArchGame))
            .selectedLegacyBatteryRawPath
        )
      : null;
  if (migration?.conflicts.length) {
    throw new Error("cloud_save_retroarch_legacy_battery_conflict");
  }
  const manifest = migration?.manifest ?? originalManifest;
  const selectedFiles = selectRestoreFiles(manifest.files, requestedEntryIds);
  const selectedIds = new Set(selectedFiles.map(cloudSaveFileKey));
  if (
    suppliedContext &&
    getEmulatorSaveProvider(resolvedGameContext.game) &&
    suppliedContext.environmentId !== resolvedGameContext.environmentId
  ) {
    throw new Error("cloud_save_restore_destination_changed");
  }
  const cloudSaveContext = suppliedContext ?? resolvedGameContext;
  const game = resolvedGameContext.game;
  const usedVariantIds = new Set(selectedFiles.map((file) => file.variantId));
  const selectedManifest = {
    ...manifest,
    variants: manifest.variants.filter((variant) =>
      usedVariantIds.has(variant.variantId)
    ),
    files: selectedFiles,
  };
  emitProgress("resolving", 0, selectedFiles.length);
  const plan = await resolveRestoreManifestTargets(
    selectedManifest,
    cloudSaveContext.pathContext
  );
  const applicableFileCount = selectedFiles.length - plan.deferred.length;
  emitProgress("resolving", plan.actions.length, applicableFileCount);

  const restoreTargets = plan.actions.filter(
    (target) => target.action !== "skip-identical"
  );
  try {
    emitProgress("downloading", 0, restoreTargets.length);
    const downloadedFiles = await downloadRemoteSnapshotToTemp(
      snapshot.id,
      snapshot.version,
      resolveRestoreDownloadSources(
        restoreTargets,
        migration?.sourceFilesByEntryId
      ),
      (processedFiles, totalFiles) =>
        emitProgress("downloading", processedFiles, totalFiles)
    );
    await verifyDownloadedRestoreFiles(downloadedFiles, emitProgress);

    const current = await assertSnapshotStillCurrent(gameId, snapshot);
    const versionDecision = getRestoreVersionDecision(
      snapshot,
      current,
      versionChangeAttempt
    );
    if (versionDecision !== "stable") {
      if (versionDecision === "retry" && current) {
        return restoreRemoteSnapshot(
          current.id,
          gameId,
          onProgress,
          current,
          cloudSaveContext,
          requestedEntryIds,
          updateAnchor,
          carriedUnresolvedEntryIds,
          1,
          assertEnvironmentCurrent
        );
      }
      throw new Error("cloud_save_restore_snapshot_changed_twice");
    }

    await assertEnvironmentCurrent?.();
    if (getEmulatorSaveProvider(game)) {
      const currentContext = await getCloudSaveGameContext(
        gameId.objectId,
        gameId.shop
      );
      if (currentContext.environmentId !== cloudSaveContext.environmentId) {
        throw new Error("cloud_save_restore_destination_changed");
      }
      const currentPlan = await resolveRestoreManifestTargets(
        selectedManifest,
        currentContext.pathContext
      );
      assertRestorePlanUnchanged(plan, currentPlan);
    }
    if (retroArchGame && retroArchBindingStore && migration) {
      const currentBindings =
        await retroArchBindingStore.loadRetroArchBindings(retroArchGame);
      assertRetroArchRestoreSelectionUnchanged(
        migration,
        migrateRetroArchManifest(
          retroArchGame,
          originalManifest,
          currentBindings.selectedLegacyBatteryRawPath
        )
      );
    }
    const replacements: ReplaceRestoreTarget[] = buildRestoreReplacements(
      plan.actions,
      downloadedFiles,
      migration?.sourceFilesByEntryId
    );
    emitProgress("applying_restore", 0, replacements.length);
    const result = await replaceRestoreTargets(replacements);
    if (result.restoredFiles.length > 0) {
      await finalizeEmulatorRestore(game, plan.actions).catch((error) =>
        logger.warn("[Cloud Save] Emulator restore finalization failed", error)
      );
    }
    emitProgress("applying_restore", replacements.length, replacements.length);
    logger.info("[Cloud Save] Restore metadata applied", {
      restoredFiles: result.restoredFiles.length,
      timestampedIdenticalFiles: result.skippedFiles.length,
      updatedDirectories: result.updatedDirectoryCount,
      metadataFailures: result.metadataFailures.length,
    });

    const blockedIds = plan.blocked.map(cloudSaveFileKey);
    const unresolvedRemoteEntryIds = [
      ...new Set([
        ...carriedUnresolvedEntryIds.filter(
          (entryId) => !selectedIds.has(entryId)
        ),
        ...blockedIds,
      ]),
    ].sort((left, right) => left.localeCompare(right));

    const restoreSucceeded = isRestoreReplacementSuccessful(
      result,
      replacements.length
    );
    if (restoreSucceeded) {
      await assertEnvironmentCurrent?.();
      await assertEnvironmentCurrent?.();
      await registerRestoredCustomPaths(
        plan.actions,
        gameId,
        cloudSaveContext.pathContext,
        game?.platform
      );
    }
    if (restoreSucceeded && updateAnchor) {
      await assertEnvironmentCurrent?.();
      await saveCloudSaveSyncAnchor(
        manifest.snapshot.shop,
        manifest.snapshot.objectId,
        cloudSaveContext.environmentId,
        {
          schemaVersion: 4,
          environmentId: cloudSaveContext.environmentId,
          baseSnapshotId: manifest.snapshot.id,
          baseVersion: manifest.snapshot.version,
          baseAggregateHash: snapshot.aggregateHash,
          entries: manifest.files.map((file) => ({
            variantId: file.variantId,
            rawPath: file.rawPath,
            relativePath: file.relativePath,
            hash: file.hash,
            sizeBytes: file.sizeBytes,
            ...(file.stateMetadata
              ? { stateMetadata: file.stateMetadata }
              : {}),
          })),
          unresolvedRemoteEntryIds,
          updatedAt: new Date().toISOString(),
        }
      );
    }

    const partial =
      unresolvedRemoteEntryIds.length > 0 || result.metadataFailures.length > 0;
    const restoreResult: RestoreRemoteSnapshotResult = {
      ok: restoreSucceeded,
      partial,
      restoredFiles: result.restoredFiles.length,
      skippedFiles: result.skippedFiles.length,
      failedFiles: result.failedFiles.length,
      metadataFailedPaths: result.metadataFailures.length,
      blockedFiles: plan.blocked.length,
      unresolvedRemoteEntryIds,
    };
    emitProgress("completed", plan.actions.length, applicableFileCount);
    return restoreResult;
  } finally {
    await NativeAddon.cleanupRestoreTempSnapshot(
      tempSnapshotId,
      SystemPath.getPath("temp")
    ).catch((error) =>
      logger.warn("Failed to clean cloud save restore temp files", error)
    );
  }
};
