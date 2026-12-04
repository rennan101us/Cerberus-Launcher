import { emulators, logger } from "@main/services";
import { normalizeSku, type LaunchboxShopDetailsEntry } from "@main/services/emulators";
import type { EmulatorSystem } from "@types";
import { lookupYmlSku, ymlValueForGame, stripDiscMarker } from "./import-launchbox-roms-part-1";
import { entryMatchesSystemPlatform } from "./import-launchbox-roms-part-2";
import type { FolderInput, CancelSignal } from "./import-launchbox-roms-part-1";
import type { ScanReporter, ScannedGameInfo, GameSku, SkuLookup, EnrichedGame, UnmatchedReason } from "./import-launchbox-roms-part-2";

export const scanFolders = async (
  system: EmulatorSystem,
  folders: FolderInput[],
  signal: CancelSignal,
  onScan?: ScanReporter
): Promise<{ collected: ScannedGameInfo[]; unsupportedPackages: string[] }> => {
  const binary = emulators.KNOWN_BINARIES[system];

  const folderTotals: number[] = [];
  let scanTotal = 0;
  const hasMultipleFolders = folders.length > 1;
  if (hasMultipleFolders) {
    for (const folder of folders) {
      if (signal.cancelled) break;
      const count = await emulators.countRomGroups(
        folder.path,
        binary,
        folder.scanSubfolders,
        signal
      );
      folderTotals.push(count);
      scanTotal += count;
    }
  }

  let scanBase = 0;
  let keptTotal = 0;
  const unsupportedPackages: string[] = [];
  const collected: ScannedGameInfo[] = [];

  for (let fi = 0; fi < folders.length; fi++) {
    if (signal.cancelled) break;
    const folder = folders[fi];

    const partial = await emulators.scanRomFolder(
      folder.path,
      binary,
      folder.scanSubfolders,
      {
        signal,
        onProgress: (p) => {
          onScan?.(
            scanBase + p.processed,
            hasMultipleFolders ? scanTotal : p.total,
            p.currentFile,
            keptTotal + p.kept
          );
        },
      }
    );

    scanBase += folderTotals[fi] ?? partial.games.length;
    keptTotal += partial.games.length;
    unsupportedPackages.push(...partial.unsupportedPackages);
    for (const game of partial.games) {
      collected.push({ folderPath: folder.path, ...game });
    }
  }

  return { collected, unsupportedPackages };
};

export const resolveSkus = async (
  system: EmulatorSystem,
  collected: ScannedGameInfo[],
  signal: CancelSignal,
  onExtract?: (processed: number, total: number, currentFile: string) => void
): Promise<{
  gameSkus: GameSku[];
  ps3Exe: string | null;
  ps3ExtractedForYml: Map<string, string>;
}> => {
  const gameSkus: GameSku[] = [];
  const ps3ExtractedForYml = new Map<string, string>();
  let ps3Exe: string | null = null;
  let ps3PathIndex: Map<string, string> | null = null;

  if (system === "ps3") {
    const cfg = await emulators.getEmulatorConfig("ps3");
    ps3Exe = cfg.executablePath;
    ps3PathIndex = emulators.buildPathToTitleIdIndex(
      await emulators.readGamesYml(ps3Exe)
    );
  }

  for (let i = 0; i < collected.length; i++) {
    if (signal.cancelled) break;
    const game = collected[i];

    let sku: string | null = null;
    if (!game.wrongPlatform) {
      sku = ps3PathIndex ? lookupYmlSku(ps3PathIndex, game.primaryPath) : null;
      const fromYml = sku !== null;
      if (!sku) {
        sku = await emulators.extractDiscSku(game.primaryPath, system);
        if (system === "ps3" && sku) {
          ps3ExtractedForYml.set(
            normalizeSku(sku),
            ymlValueForGame(game.primaryPath)
          );
        }
      }

      logger.log("[launchbox-import] SKU extract", {
        system,
        file: game.primaryPath,
        sku,
        source: fromYml ? "games.yml" : "disc",
      });
    }
    gameSkus.push({ game, sku });
    onExtract?.(i + 1, collected.length, game.name);
  }

  return { gameSkus, ps3Exe, ps3ExtractedForYml };
};

export const buildEnriched = (
  system: EmulatorSystem,
  gameSkus: GameSku[],
  skuLookup: SkuLookup
): {
  enriched: EnrichedGame[];
  groupCanonical: Map<string, LaunchboxShopDetailsEntry>;
} => {
  const enriched: EnrichedGame[] = gameSkus.map(({ game, sku }) => {
    const groupKey =
      system === "ps3" || system === "ps4"
        ? game.primaryPath
        : `${game.folderPath}::${stripDiscMarker(game.name)}`;

    if (game.wrongPlatform) {
      logger.log("[launchbox-import] match", {
        file: game.primaryPath,
        sku,
        matched: false,
        reason: "wrong_platform",
        source: "sniff",
        groupKey,
      });
      return { game, sku, entry: null, groupKey, reason: "wrong_platform" };
    }

    const entry = sku ? (skuLookup.get(normalizeSku(sku)) ?? null) : null;
    const platformOk = entry
      ? entryMatchesSystemPlatform(entry, system)
      : false;
    const hasEntry = Boolean(entry?.objectId && entry?.data);
    const success = hasEntry && platformOk;
    const reason: "matched" | UnmatchedReason = success
      ? "matched"
      : hasEntry
        ? "wrong_platform"
        : "unmatched";
    logger.log("[launchbox-import] match", {
      file: game.primaryPath,
      sku,
      normalizedSku: sku ? normalizeSku(sku) : null,
      matched: success,
      reason,
      platform: entry?.platform ?? entry?.data?.platform ?? null,
      platformOk,
      objectId: success ? entry?.objectId : null,
      title: success ? entry?.data?.title : null,
      groupKey,
    });
    return { game, sku, entry: success ? entry : null, groupKey, reason };
  });

  const groupCanonical = new Map<string, LaunchboxShopDetailsEntry>();
  for (const { entry, groupKey } of enriched) {
    if (entry && !groupCanonical.has(groupKey)) {
      groupCanonical.set(groupKey, entry);
    }
  }

  return { enriched, groupCanonical };
};
