import { existsSync } from "node:fs";
import { isWithin } from "../rom-path-utils";
import { emulators, logger } from "@main/services";
import { platformToSystem } from "@main/helpers";
import { type LaunchboxShopDetailsEntry } from "@main/services/emulators";
import { gamesSublevel } from "@main/level";
import type { EmulatorSystem } from "@types";
import { buildDiscList, persistEntryLocally, SYSTEM_DEFAULT_PLATFORM } from "./import-launchbox-roms-part-1";
import { persistRomFolder } from "./import-launchbox-roms-part-2";
import type { EnrichedGame, UnmatchedReason, UnmatchedFile, TitleByFolder, DiscsByTitle } from "./import-launchbox-roms-part-2";
import type { CancelSignal, FolderInput } from "./import-launchbox-roms-part-1";

export const aggregateMatches = (
  enriched: EnrichedGame[],
  groupCanonical: Map<string, LaunchboxShopDetailsEntry>,
  signal: CancelSignal,
  onMatch?: (
    processed: number,
    total: number,
    currentFile: string,
    status: "matched" | UnmatchedReason,
    matched: number,
    sizeBytes: number
  ) => void
): {
  unmatched: number;
  unmatchedFiles: UnmatchedFile[];
  titleByFolder: TitleByFolder;
  discsByTitle: DiscsByTitle;
} => {
  let unmatched = 0;
  const unmatchedFiles: UnmatchedFile[] = [];
  const seenUnmatchedGroups = new Set<string>();
  const titleByFolder: TitleByFolder = new Map();
  const discsByTitle: DiscsByTitle = new Map();
  let matchedSizeBytes = 0;

  for (let i = 0; i < enriched.length; i++) {
    if (signal.cancelled) break;
    const { game, sku, groupKey, reason } = enriched[i];
    const canonical = groupCanonical.get(groupKey);

    if (canonical) {
      const titleKey = canonical.objectId;
      const existing = titleByFolder.get(titleKey);
      if (existing) {
        existing.sizeBytes += game.sizeBytes;
      } else {
        titleByFolder.set(titleKey, {
          folderPath: game.folderPath,
          sizeBytes: game.sizeBytes,
        });
      }
      matchedSizeBytes += game.sizeBytes;

      const discsForTitle = discsByTitle.get(titleKey) ?? [];
      if (!discsForTitle.some((d) => d.primaryPath === game.primaryPath)) {
        discsForTitle.push({
          primaryPath: game.primaryPath,
          name: game.name,
          sku,
        });
      }
      discsByTitle.set(titleKey, discsForTitle);
    } else if (!seenUnmatchedGroups.has(groupKey)) {
      seenUnmatchedGroups.add(groupKey);
      unmatched += 1;
      unmatchedFiles.push({
        name: game.name,
        reason: reason === "matched" ? "unmatched" : reason,
      });
    }

    onMatch?.(
      i + 1,
      enriched.length,
      game.name,
      canonical ? "matched" : reason,
      titleByFolder.size,
      matchedSizeBytes
    );
  }

  return { unmatched, unmatchedFiles, titleByFolder, discsByTitle };
};

export const rollupFolders = (
  folders: FolderInput[],
  titleByFolder: TitleByFolder
): {
  folderRollup: Map<string, { fileCount: number; sizeBytes: number }>;
  totalFileCount: number;
  totalSizeBytes: number;
} => {
  const folderRollup = new Map<
    string,
    { fileCount: number; sizeBytes: number }
  >();
  for (const folder of folders) {
    folderRollup.set(folder.path, { fileCount: 0, sizeBytes: 0 });
  }
  for (const { folderPath, sizeBytes } of titleByFolder.values()) {
    const bucket = folderRollup.get(folderPath);
    if (bucket) {
      bucket.fileCount += 1;
      bucket.sizeBytes += sizeBytes;
    }
  }

  let totalFileCount = 0;
  let totalSizeBytes = 0;
  for (const bucket of folderRollup.values()) {
    totalFileCount += bucket.fileCount;
    totalSizeBytes += bucket.sizeBytes;
  }

  return { folderRollup, totalFileCount, totalSizeBytes };
};

export const persistMatchedEntries = async (
  matchedEntries: Map<string, LaunchboxShopDetailsEntry>,
  discsByTitle: DiscsByTitle,
  titleByFolder: TitleByFolder,
  language: string,
  system: EmulatorSystem,
  signal: CancelSignal
) => {
  for (const entry of matchedEntries.values()) {
    if (signal.cancelled) break;
    const discs = await emulators.attachDiscRegions(
      buildDiscList(discsByTitle.get(entry.objectId) ?? []),
      system
    );
    const romSizeBytes = titleByFolder.get(entry.objectId)?.sizeBytes ?? null;
    await persistEntryLocally(
      entry,
      language,
      discs,
      SYSTEM_DEFAULT_PLATFORM[system],
      romSizeBytes
    ).catch((err) => {
      logger.error("Failed to persist launchbox entry locally", err);
    });
  }
};

export const persistFolderRollups = async (
  system: EmulatorSystem,
  folderRollup: Map<string, { fileCount: number; sizeBytes: number }>,
  folderInputBy: Map<string, FolderInput>,
  signal: CancelSignal
) => {
  for (const [folderPath, rollup] of folderRollup) {
    if (signal.cancelled) break;
    const input = folderInputBy.get(folderPath);
    if (!input) continue;
    await persistRomFolder(
      system,
      input.path,
      input.scanSubfolders,
      rollup.fileCount,
      rollup.sizeBytes
    ).catch((err) => {
      logger.error("Could not persist rom folder", err);
    });
  }
};

export const reconcileDeletedGames = async (
  system: EmulatorSystem,
  folders: FolderInput[],
  signal: CancelSignal
) => {
  for await (const [key, game] of gamesSublevel.iterator()) {
    if (signal.cancelled) break;
    if (game.isDeleted) continue;
    if (game.shop !== "launchbox") continue;
    if (platformToSystem(game.platform) !== system) continue;

    const discs = game.discs ?? [];
    const inScannedFolders = discs.some((disc) =>
      folders.some((folder) => isWithin(disc.path, folder.path))
    );
    if (!inScannedFolders) continue;

    const stillOnDisk = discs.some((disc) => existsSync(disc.path));
    if (stillOnDisk) continue;

    game.isDeleted = true;
    await gamesSublevel.put(key, game).catch((err) => {
      logger.error("Could not mark stale launchbox game as deleted", err);
    });
  }
};
