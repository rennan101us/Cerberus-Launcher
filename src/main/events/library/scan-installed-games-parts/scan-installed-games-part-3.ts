import path from "node:path";
import { rankExecutableCandidates, type KnownGameExecutable } from "@main/helpers/game-executable-ranking";
import { GameExecutables, logger } from "@main/services";
import { collectCandidates } from "./scan-installed-games-part-2";
import { normalizePath, UNNAMED_PATH_CANDIDATE_LIMIT } from "./scan-installed-games-part-1";
import type { ScannedDirectory, CancelSignal } from "./scan-installed-games-part-1";

export const resolveWithinDirectory = (
  executables: KnownGameExecutable[],
  scanned: ScannedDirectory
): string | null => {
  const candidates = collectCandidates(executables, scanned.pathsByFileName);

  if (candidates.size === 0) return null;

  if (candidates.size === 1) {
    const [relativeFilePath] = candidates;
    return path.join(scanned.directory, relativeFilePath);
  }

  const match = rankExecutableCandidates(
    scanned.relativeFilePaths,
    executables,
    "library"
  );

  if (!match) {
    logger.info(
      `[ScanInstalledGames] No pick among ${[...candidates].join(", ")}`
    );
  }

  return match ? path.join(scanned.directory, match) : null;
};

export const resolveExecutablePath = (
  executables: KnownGameExecutable[],
  scannedDirectories: ScannedDirectory[]
): string | null => {
  for (const scanned of scannedDirectories) {
    const executablePath = resolveWithinDirectory(executables, scanned);
    if (executablePath) return executablePath;
  }

  return null;
};

export const toComparableSegments = (value: string) =>
  value
    .toLowerCase()
    .split(/[\\/]/)
    .map((segment) => segment.replaceAll(/[^a-z0-9]+/g, ""))
    .filter(Boolean);

export const endsWithKnownFolder = (filePath: string, executableName: string) => {
  const pathSegments = toComparableSegments(filePath);
  const nameSegments = toComparableSegments(executableName);

  if (nameSegments.length < 2 || nameSegments.length > pathSegments.length) {
    return false;
  }

  const offset = pathSegments.length - nameSegments.length;

  return nameSegments.every(
    (segment, index) => segment === pathSegments[offset + index]
  );
};

export const claimsKnownFolder = (objectId: string, executablePath: string) =>
  GameExecutables.getExecutablesForGame(objectId)?.some((executable) =>
    endsWithKnownFolder(executablePath, executable.name)
  ) ?? false;

export const resolveOwner = (executablePath: string, objectIds: Set<string>) => {
  const matchingFolder = [...objectIds].filter((objectId) =>
    claimsKnownFolder(objectId, executablePath)
  );

  return matchingFolder.length === 1 ? matchingFolder[0] : null;
};

export const groupObjectIdsByPath = (
  scannedDirectories: ScannedDirectory[],
  signal: CancelSignal
) => {
  const objectIdsByPath = new Map<string, Set<string>>();

  for (const objectId of GameExecutables.getAllObjectIds()) {
    if (signal.cancelled) break;

    const executables = GameExecutables.getExecutablesForGame(objectId);
    if (!executables) continue;

    const executablePath = resolveExecutablePath(
      executables,
      scannedDirectories
    );
    if (!executablePath) continue;

    const objectIds = objectIdsByPath.get(executablePath);

    if (objectIds) {
      objectIds.add(objectId);
    } else {
      objectIdsByPath.set(executablePath, new Set([objectId]));
    }
  }

  return objectIdsByPath;
};

export const partitionMatches = (
  scannedDirectories: ScannedDirectory[],
  libraryObjectIds: Set<string>,
  claimedPaths: Set<string>,
  signal: CancelSignal
) => {
  const pathByObjectId = new Map<string, string>();
  const undecided: { executablePath: string; objectIds: string[] }[] = [];

  for (const [executablePath, objectIds] of groupObjectIdsByPath(
    scannedDirectories,
    signal
  )) {
    if (claimedPaths.has(normalizePath(executablePath))) {
      logger.info(
        `[ScanInstalledGames] Skipping ${executablePath}, another game already uses it`
      );
      continue;
    }

    const objectId =
      objectIds.size === 1
        ? [...objectIds][0]
        : resolveOwner(executablePath, objectIds);

    if (objectId) {
      if (libraryObjectIds.has(objectId)) {
        logger.info(
          `[ScanInstalledGames] Skipping ${executablePath}, ${objectId} is already in the library`
        );
        continue;
      }

      pathByObjectId.set(objectId, executablePath);
      continue;
    }

    const candidates = [...objectIds].sort((a, b) => Number(a) - Number(b));

    if (candidates.length > 0) {
      undecided.push({ executablePath, objectIds: candidates });
    }
  }

  return { pathByObjectId, undecided };
};

export const getObjectIdsByFileName = () => {
  const objectIdsByFileName = new Map<string, string[]>();

  for (const objectId of GameExecutables.getAllObjectIds()) {
    const executables = GameExecutables.getExecutablesForGame(objectId);
    if (!executables) continue;

    for (const exe of new Set(
      executables.map((executable) => executable.exe.toLowerCase())
    )) {
      const owners = objectIdsByFileName.get(exe);

      if (owners) {
        owners.push(objectId);
      } else {
        objectIdsByFileName.set(exe, [objectId]);
      }
    }
  }

  return objectIdsByFileName;
};

export const toComparableName = (value: string) =>
  value.toLowerCase().replaceAll(/[^a-z0-9]+/g, "");

export const namesTheFolder = (executablePath: string, title: string) => {
  const wanted = toComparableName(title);

  return (
    !!wanted &&
    toComparableSegments(executablePath).slice(0, -1).includes(wanted)
  );
};

export const installationFolderOf = (normalized: string, roots: string[]) => {
  for (const root of roots) {
    if (!normalized.startsWith(`${root}/`)) continue;

    const [folder] = normalized.slice(root.length + 1).split("/");
    return folder ? `${root}/${folder}` : null;
  }

  return null;
};

export const unnamedPathsIn = (
  scanned: ScannedDirectory,
  objectIdsByFileName: Map<string, string[]>,
  libraryObjectIds: Set<string>,
  claimedPaths: Set<string>
) => {
  const unnamed: { executablePath: string; objectIds: string[] }[] = [];
  const skipped: string[] = [];

  for (const [fileName, relativeFilePaths] of scanned.pathsByFileName) {
    const objectIds = (objectIdsByFileName.get(fileName) ?? []).filter(
      (objectId) => !libraryObjectIds.has(objectId)
    );

    if (objectIds.length === 0) continue;

    if (objectIds.length > UNNAMED_PATH_CANDIDATE_LIMIT) {
      skipped.push(fileName);
      continue;
    }

    for (const relativeFilePath of relativeFilePaths) {
      const executablePath = path.join(scanned.directory, relativeFilePath);

      if (!claimedPaths.has(normalizePath(executablePath))) {
        unnamed.push({ executablePath, objectIds });
      }
    }
  }

  return { unnamed, skipped };
};
