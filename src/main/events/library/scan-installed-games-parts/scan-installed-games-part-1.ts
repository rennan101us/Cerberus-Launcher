import path from "node:path";
import fs from "node:fs";
import { isRedistributableDirectory, isRedistributablePath } from "@main/helpers/game-executable-ranking";
import { GameExecutables, logger } from "@main/services";
import type { GameShop } from "@types";

export const DISCOVERED_GAMES_SHOP: GameShop = "steam";

export const DISCOVERED_GAMES_CHUNK_SIZE = 4;

export const UNNAMED_PATH_CANDIDATE_LIMIT = 40;

export const ASSET_LOOKUP_CONCURRENCY = 8;

export interface FoundGame {
  title: string;
  executablePath: string;
  iconUrl: string | null;
}

export interface CancelSignal {
  cancelled: boolean;
}

export const inflightScans = new Map<string, CancelSignal>();

export interface AmbiguousChoice {
  objectId: string;
  title: string;
  iconUrl: string | null;
}

export type ChoiceLookup =
  | { status: "found"; choice: AmbiguousChoice }
  | { status: "missing" }
  | { status: "failed" };

export interface AmbiguousMatch {
  executablePath: string;
  choices: AmbiguousChoice[];
}

export interface ScanResult {
  linkedGames: FoundGame[];
  addedGames: FoundGame[];
  ambiguousMatches: AmbiguousMatch[];
  total: number;
}

export interface ScannedDirectory {
  directory: string;
  relativeFilePaths: string[];
  pathsByFileName: Map<string, string[]>;
}

export const normalizePath = (value: string) =>
  value.replaceAll("\\", "/").toLowerCase();

export const getCatalogFileNames = () => {
  const fileNames = new Set<string>();

  for (const objectId of GameExecutables.getAllObjectIds()) {
    const executables = GameExecutables.getExecutablesForGame(objectId);
    if (!executables) continue;

    for (const executable of executables) {
      fileNames.add(executable.exe.toLowerCase());
    }
  }

  return fileNames;
};

export const listGameFiles = async (
  root: string,
  signal: CancelSignal
): Promise<string[]> => {
  const relativeFilePaths: string[] = [];

  const walk = async (current: string) => {
    if (signal.cancelled) return;

    const entries = await fs.promises
      .readdir(current, { withFileTypes: true })
      .catch((err) => {
        logger.error(
          `[ScanInstalledGames] Error reading folder ${current}:`,
          err
        );
        return [] as fs.Dirent[];
      });

    for (const entry of entries) {
      const entryPath = path.join(current, entry.name);

      if (entry.isDirectory()) {
        if (!isRedistributableDirectory(entry.name)) await walk(entryPath);
        continue;
      }

      if (!entry.isFile()) continue;

      const relativeFilePath = path.relative(root, entryPath);

      if (!isRedistributablePath(relativeFilePath)) {
        relativeFilePaths.push(relativeFilePath);
      }
    }
  };

  await walk(root);

  return relativeFilePaths;
};

export const scanDirectory = async (
  directory: string,
  catalogFileNames: Set<string>,
  signal: CancelSignal
): Promise<ScannedDirectory> => {
  const relativeFilePaths = await listGameFiles(directory, signal);
  const pathsByFileName = new Map<string, string[]>();

  for (const relativeFilePath of relativeFilePaths) {
    const fileName = path.basename(relativeFilePath).toLowerCase();
    if (!catalogFileNames.has(fileName)) continue;

    const paths = pathsByFileName.get(fileName);

    if (paths) {
      paths.push(relativeFilePath);
    } else {
      pathsByFileName.set(fileName, [relativeFilePath]);
    }
  }

  return { directory, relativeFilePaths, pathsByFileName };
};

export const isWithin = (child: string, parent: string) => {
  const relative = path.relative(parent, child);

  return (
    relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative)
  );
};
