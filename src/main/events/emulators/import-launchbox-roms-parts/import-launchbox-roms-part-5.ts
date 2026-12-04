import path from "node:path";
import { bandPercent } from "../import-progress-utils";
import { emulators, logger } from "@main/services";
import { fetchShopDetailsForSkus, type LaunchboxShopDetailsEntry } from "@main/services/emulators";
import type { EmulatorSystem } from "@types";
import { cancelledResult, ensureRomFolderRegistered, SCAN_BAND, EXTRACT_BAND, syncProfileBatch } from "./import-launchbox-roms-part-2";
import { scanFolders, resolveSkus, buildEnriched } from "./import-launchbox-roms-part-3";
import { aggregateMatches, rollupFolders, persistMatchedEntries, persistFolderRollups, reconcileDeletedGames } from "./import-launchbox-roms-part-4";
import type { FolderInput, CancelSignal } from "./import-launchbox-roms-part-1";
import type { ProgressFn, LaunchboxImportResult } from "./import-launchbox-roms-part-2";

export async function runLaunchboxImport(
  system: EmulatorSystem,
  folders: FolderInput[],
  language: string,
  signal: CancelSignal,
  onProgress?: ProgressFn
): Promise<LaunchboxImportResult> {
  const folderInputBy = new Map(folders.map((f) => [f.path, f]));

  // Register the folders up front with empty counts. A cancelled scan returns
  // before the rollup is persisted, and the user still expects the folder they
  // picked to be listed - just with no games detected yet.
  for (const folder of folders) {
    if (signal.cancelled) return cancelledResult();
    await ensureRomFolderRegistered(system, folder.path, folder.scanSubfolders);
  }

  const { collected, unsupportedPackages } = await scanFolders(
    system,
    folders,
    signal,
    (processed, total, currentFile, kept) =>
      onProgress?.({
        type: "progress",
        phase: "scanning",
        processed,
        total,
        percent: bandPercent(0, SCAN_BAND, processed, total),
        currentFile,
        status: null,
        discovered: kept,
        matched: 0,
        sizeBytes: 0,
      })
  );
  if (signal.cancelled) return cancelledResult();
  const totalGames = collected.length;

  const { gameSkus, ps3Exe, ps3ExtractedForYml } = await resolveSkus(
    system,
    collected,
    signal,
    (processed, total, currentFile) =>
      onProgress?.({
        type: "progress",
        phase: "matching",
        processed,
        total,
        percent: bandPercent(SCAN_BAND, EXTRACT_BAND, processed, total),
        currentFile,
        status: null,
        discovered: totalGames,
        matched: 0,
        sizeBytes: 0,
      })
  );
  if (signal.cancelled) return cancelledResult();

  const uniqueSkus = Array.from(
    new Set(
      gameSkus
        .map((g) => g.sku)
        .filter((s): s is string => s !== null && s.length > 0)
    )
  );
  const skuLookup = await fetchShopDetailsForSkus(
    uniqueSkus,
    language,
    signal.abortController?.signal
  );
  if (signal.cancelled) return cancelledResult();

  const { enriched, groupCanonical } = buildEnriched(
    system,
    gameSkus,
    skuLookup
  );

  const matchedEntries = new Map<string, LaunchboxShopDetailsEntry>();
  for (const entry of groupCanonical.values()) {
    matchedEntries.set(entry.objectId, entry);
  }
  const matched = matchedEntries.size;

  const { unmatched, unmatchedFiles, titleByFolder, discsByTitle } =
    aggregateMatches(
      enriched,
      groupCanonical,
      signal,
      (processed, total, currentFile, status, runningMatched, sizeBytes) =>
        onProgress?.({
          type: "progress",
          phase: "matching",
          processed,
          total,
          percent: bandPercent(
            SCAN_BAND + EXTRACT_BAND,
            100 - (SCAN_BAND + EXTRACT_BAND),
            processed,
            total
          ),
          currentFile,
          status,
          discovered: totalGames,
          matched: runningMatched,
          sizeBytes,
        })
    );

  const { folderRollup, totalFileCount, totalSizeBytes } = rollupFolders(
    folders,
    titleByFolder
  );

  if (signal.cancelled) {
    return cancelledResult(
      totalFileCount,
      totalSizeBytes,
      matched,
      unmatched,
      unmatchedFiles
    );
  }

  await persistMatchedEntries(
    matchedEntries,
    discsByTitle,
    titleByFolder,
    language,
    system,
    signal
  );
  if (signal.cancelled) {
    return cancelledResult(
      totalFileCount,
      totalSizeBytes,
      matched,
      unmatched,
      unmatchedFiles
    );
  }

  await persistFolderRollups(system, folderRollup, folderInputBy, signal);
  if (signal.cancelled) {
    return cancelledResult(
      totalFileCount,
      totalSizeBytes,
      matched,
      unmatched,
      unmatchedFiles
    );
  }

  await reconcileDeletedGames(system, folders, signal);
  if (signal.cancelled) {
    return cancelledResult(
      totalFileCount,
      totalSizeBytes,
      matched,
      unmatched,
      unmatchedFiles
    );
  }

  await syncProfileBatch(
    Array.from(matchedEntries.keys()),
    signal.abortController?.signal
  );

  if (system === "ps3" && !signal.cancelled && ps3ExtractedForYml.size > 0) {
    await emulators
      .mergeWriteGamesYml(ps3Exe, ps3ExtractedForYml)
      .catch((err) => logger.error("Could not merge-write games.yml", err));
  }

  return {
    fileCount: totalFileCount,
    sizeBytes: totalSizeBytes,
    matched,
    unmatched,
    unmatchedFiles: [
      ...unmatchedFiles,
      ...unsupportedPackages.map((packagePath) => ({
        name: path.basename(packagePath),
        reason: "unsupported_package" as const,
      })),
    ],
    unsupportedPackages: unsupportedPackages.length,
    cancelled: signal.cancelled,
  };
}

export const CLASSICS_IMPORT_PROGRESS_CHANNEL = "on-classics-import-progress";
