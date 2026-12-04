import type { Dirent } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseParamSfoValue } from "../../emulators/param-sfo.js";
import { rpcs3GamedataRawPath, rpcs3SavestateRawPath, safeRelativeSegments } from "../emulator-provider-identity.js";
import type { EmulatorProviderContext, EmulatorProviderDiscovery } from "../emulator-provider-types";
import { rpcs3GamedataFolderBelongsToTitle, rpcs3SavestateFileBelongsToTitle, rpcs3TitleIdsForGame } from "../rpcs3-save-layout.js";
import { normalizeRpcs3TitleId, rpcs3SavedataTitleIdsForGame } from "../rpcs3-title-ids.js";
import { coverage, unresolvedCoverage, missingCoverage, SAVESTATE_SUFFIX, RPCS3_SAVESTATE_SIZE_THRESHOLD_BYTES, hash, listSafeFiles } from "./rpcs3-save-scanner-part-1";

export const scanRpcs3Savestates = async (
  { game, environmentId, variantId }: EmulatorProviderContext,
  configRoot: string
): Promise<EmulatorProviderDiscovery> => {
  const result: EmulatorProviderDiscovery = {
    files: [],
    coverage: [],
    revision: "rpcs3-v2",
  };
  const titleIds = rpcs3TitleIdsForGame(game);
  if (!titleIds.length) {
    result.coverage.push(unresolvedCoverage("rpcs3-title-id-unresolved"));
    return result;
  }
  const statesRoot = path.join(configRoot, "savestates");
  const rootStat = await fs
    .lstat(statesRoot)
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    })
    .catch(() => undefined);

  for (const titleId of titleIds) {
    const rawPath = rpcs3SavestateRawPath(titleId);
    if (rootStat === null) {
      result.coverage.push(missingCoverage(rawPath, variantId));
      continue;
    }
    if (!rootStat?.isDirectory() || rootStat.isSymbolicLink()) {
      result.coverage.push(coverage(rawPath, variantId, false));
      continue;
    }
    const titleRoot = path.join(statesRoot, titleId);
    const titleStat = await fs
      .lstat(titleRoot)
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      })
      .catch(() => undefined);
    if (titleStat === null) {
      result.coverage.push(missingCoverage(rawPath, variantId));
      continue;
    }
    if (!titleStat?.isDirectory() || titleStat.isSymbolicLink()) {
      result.coverage.push(coverage(rawPath, variantId, false));
      continue;
    }
    const entries = await fs
      .readdir(titleRoot, { withFileTypes: true })
      .catch(() => null);
    if (!entries) {
      result.coverage.push(coverage(rawPath, variantId, false));
      continue;
    }
    let complete = true;
    for (const entry of entries) {
      // RPCS3's current naming includes a length prefix and numeric state ID.
      // Unknown matching names remain local; partial coverage prevents deletion.
      if (!entry.name.startsWith(`${titleId}_`)) continue;
      if (!SAVESTATE_SUFFIX.test(entry.name)) {
        complete = false;
        continue;
      }
      if (
        !rpcs3SavestateFileBelongsToTitle(entry.name, titleId) ||
        !entry.isFile() ||
        entry.isSymbolicLink()
      ) {
        complete = false;
        continue;
      }
      const absolutePath = path.join(titleRoot, entry.name);
      const stat = await fs.lstat(absolutePath).catch(() => null);
      if (
        !stat?.isFile() ||
        stat.isSymbolicLink() ||
        stat.size <= RPCS3_SAVESTATE_SIZE_THRESHOLD_BYTES
      ) {
        complete = false;
        continue;
      }
      result.files.push({
        variantId,
        ruleId: hash(JSON.stringify(["emulator", rawPath])),
        rawPath,
        absolutePath,
        relativePath: entry.name,
        localBindings: {
          environmentId,
          rootId: hash(JSON.stringify([environmentId, titleRoot])),
          concreteUserSegment: "__default__",
          concretePath: titleRoot,
        },
        confidence: "exact",
        provenance: ["emulator:rpcs3"],
      });
    }
    result.coverage.push(coverage(rawPath, variantId, complete));
  }
  return result;
};

export const lstatIfExists = (target: string) =>
  fs
    .lstat(target)
    .catch((error: NodeJS.ErrnoException) =>
      error.code === "ENOENT" ? null : undefined
    );

export const isRpcs3GamedataProfile = async (folderRoot: string, titleId: string) => {
  const sfoPath = path.join(folderRoot, "PARAM.SFO");
  const sfoStat = await lstatIfExists(sfoPath);
  if (!sfoStat?.isFile() || sfoStat.isSymbolicLink()) return false;
  const sfo = await fs.readFile(sfoPath).catch(() => null);
  if (!sfo) return false;
  return (
    parseParamSfoValue(sfo, "CATEGORY") === "GD" &&
    normalizeRpcs3TitleId(parseParamSfoValue(sfo, "TITLE_ID")) === titleId
  );
};

export const scanRpcs3GamedataFolder = async (
  gameRoot: string,
  folder: Dirent,
  titleId: string
) => {
  if (!folder.isDirectory() || folder.isSymbolicLink()) {
    return { relativePaths: [], complete: false };
  }
  const folderRoot = path.join(gameRoot, folder.name);
  if (!(await isRpcs3GamedataProfile(folderRoot, titleId))) {
    return { relativePaths: [], complete: false };
  }
  const scanned = await listSafeFiles(folderRoot);
  const relativePaths = scanned.files.map((absolutePath) =>
    path.relative(gameRoot, absolutePath).split(path.sep).join("/")
  );
  const safeRelativePaths = relativePaths.filter((relativePath) =>
    safeRelativeSegments(relativePath)
  );
  return {
    relativePaths: safeRelativePaths,
    complete:
      scanned.complete && safeRelativePaths.length === relativePaths.length,
  };
};

export const scanRpcs3Gamedata = async (
  { game, environmentId, variantId, savedataTitleIds }: EmulatorProviderContext,
  hdd0Root: string
): Promise<EmulatorProviderDiscovery> => {
  const result: EmulatorProviderDiscovery = {
    files: [],
    coverage: [],
    revision: "rpcs3-gamedata-v1",
  };
  const titleIds = rpcs3TitleIdsForGame(game).length
    ? (savedataTitleIds ?? rpcs3SavedataTitleIdsForGame(game))
    : [];
  if (!titleIds.length) {
    result.coverage.push(unresolvedCoverage("rpcs3-title-id-unresolved"));
    return result;
  }
  const gameRoot = path.join(hdd0Root, "game");
  const rootStat = await lstatIfExists(gameRoot);
  const entries =
    rootStat?.isDirectory() && !rootStat.isSymbolicLink()
      ? await fs.readdir(gameRoot, { withFileTypes: true }).catch(() => null)
      : null;
  const localBindings = {
    environmentId,
    rootId: hash(JSON.stringify([environmentId, gameRoot])),
    concreteUserSegment: "__default__",
    concretePath: gameRoot,
  };

  const titles = await Promise.all(
    titleIds.map(async (titleId) => {
      const folders = entries?.filter((entry) =>
        rpcs3GamedataFolderBelongsToTitle(entry.name, titleId)
      );
      const scanned =
        folders && folders.length > 0
          ? await Promise.all(
              folders.map((folder) =>
                scanRpcs3GamedataFolder(gameRoot, folder, titleId)
              )
            )
          : null;
      return { titleId, folders, scanned };
    })
  );

  for (const { titleId, folders, scanned } of titles) {
    const rawPath = rpcs3GamedataRawPath(titleId);
    if (rootStat === null || folders?.length === 0) {
      result.coverage.push(missingCoverage(rawPath, variantId));
      continue;
    }
    if (!scanned) {
      result.coverage.push(coverage(rawPath, variantId, false));
      continue;
    }
    for (const relativePath of scanned.flatMap(
      (folder) => folder.relativePaths
    )) {
      result.files.push({
        variantId,
        ruleId: hash(JSON.stringify(["emulator", rawPath])),
        rawPath,
        absolutePath: path.join(gameRoot, ...relativePath.split("/")),
        relativePath,
        localBindings: { ...localBindings },
        confidence: "exact",
        provenance: ["emulator:rpcs3"],
      });
    }
    result.coverage.push(
      coverage(
        rawPath,
        variantId,
        scanned.every((folder) => folder.complete)
      )
    );
  }
  return result;
};
