import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import type { AchievementMetadataEntry, GameShop, SteamAchievement } from "@types";
import { achievementsLogger } from "../../../logger";
import { HydraApi } from "../../../hydra-api";
import { ACHIEVEMENTS_FILE_NAME, resolveContainedDirectory } from "../../game-directory.js";
import { ACHIEVEMENT_IMAGES_DIR_NAME, buildAchievementMetadata, getExistingEntryIconPaths, type AchievementIcon, type AchievementMetadata } from "../build-achievement-metadata";

export const METADATA_LANGUAGE = "en";

export const EXISTING_IMAGES_DIR_NAMES = [
  ACHIEVEMENT_IMAGES_DIR_NAME,
  "img",
  "achievement_images",
];

export interface AchievementMetadataExportTarget {
  steamSettingsDirectory: string;
  icons: AchievementIcon[];
}

export interface AchievementMetadataExportResult {
  containmentRoot: string;
  targets: AchievementMetadataExportTarget[];
}

export const fetchEnglishAchievements = (
  objectId: string,
  shop: GameShop,
  signal?: AbortSignal
) =>
  HydraApi.getResponse<SteamAchievement[]>(
    `/games/${shop}/${objectId}/achievements`,
    { language: METADATA_LANGUAGE },
    { signal, needsAuth: false }
  ).then((response) => response.data ?? []);

export const findExistingImagesDirName = async (steamSettingsDirectory: string) => {
  for (const imagesDirName of EXISTING_IMAGES_DIR_NAMES) {
    const entries = await fs.promises
      .readdir(path.join(steamSettingsDirectory, imagesDirName))
      .catch(() => []);

    if (entries.length) return imagesDirName;
  }

  return null;
};

export const readExistingEntries = async (steamSettingsDirectory: string) => {
  try {
    const contents = await fs.promises.readFile(
      path.join(steamSettingsDirectory, ACHIEVEMENTS_FILE_NAME),
      "utf-8"
    );

    const entries = JSON.parse(contents) as AchievementMetadataEntry[];

    return Array.isArray(entries) ? entries : null;
  } catch {
    return null;
  }
};

export const getReferencedIconPaths = (entries: AchievementMetadataEntry[]) =>
  entries.flatMap((entry) => {
    const { icon, icongray } = getExistingEntryIconPaths(entry);

    return [icon, icongray].filter((iconPath) => iconPath !== null);
  });

export const hasEveryReferencedIcon = async (
  steamSettingsDirectory: string,
  referencedIconPaths: string[]
) => {
  const fileNamesByDirectory = new Map<string, string[]>();

  for (const iconPath of referencedIconPaths) {
    const directory = path.posix.dirname(iconPath);
    const fileNames = fileNamesByDirectory.get(directory) ?? [];

    fileNames.push(path.posix.basename(iconPath));
    fileNamesByDirectory.set(directory, fileNames);
  }

  for (const [directory, fileNames] of fileNamesByDirectory) {
    const entries = await fs.promises
      .readdir(path.join(steamSettingsDirectory, directory))
      .catch(() => null);

    if (!entries) return false;

    const presentFileNames = new Set(entries);

    if (fileNames.some((fileName) => !presentFileNames.has(fileName))) {
      return false;
    }
  }

  return true;
};

export const hasCompleteImages = async (
  steamSettingsDirectory: string,
  existingEntries: AchievementMetadataEntry[] | null
) => {
  const referencedIconPaths = existingEntries
    ? getReferencedIconPaths(existingEntries)
    : [];

  if (referencedIconPaths.length) {
    return hasEveryReferencedIcon(steamSettingsDirectory, referencedIconPaths);
  }

  return (await findExistingImagesDirName(steamSettingsDirectory)) !== null;
};

export const writeAchievementsFile = async (
  containmentRoot: string,
  steamSettingsDirectory: string,
  contents: string
) => {
  const resolved = await resolveContainedDirectory(
    containmentRoot,
    steamSettingsDirectory
  );

  if (!resolved) {
    throw new Error(
      `Refusing to write ${ACHIEVEMENTS_FILE_NAME}: ${steamSettingsDirectory} is outside ${containmentRoot}`
    );
  }

  const filePath = path.join(resolved, ACHIEVEMENTS_FILE_NAME);
  const temporaryFilePath = `${filePath}.${randomUUID()}.tmp`;

  try {
    await fs.promises.writeFile(temporaryFilePath, contents, {
      encoding: "utf-8",
      flag: "wx",
    });

    await fs.promises.rename(temporaryFilePath, filePath);
  } catch (error) {
    await fs.promises.rm(temporaryFilePath, { force: true }).catch(() => {});

    throw error;
  }
};

export interface WriteGeneratedAchievementFilesOptions {
  containmentRoot: string;
  directories: string[];
  existingImagesDirNames: Map<string, string | null>;
  achievements: SteamAchievement[];
  defaultMetadata: AchievementMetadata;
  objectId: string;
  signal?: AbortSignal;
}

export const writeGeneratedAchievementFiles = async ({
  containmentRoot,
  directories,
  existingImagesDirNames,
  achievements,
  defaultMetadata,
  objectId,
  signal,
}: WriteGeneratedAchievementFilesOptions) => {
  const generatedIconsByDirectory = new Map<string, AchievementIcon[]>();

  for (const steamSettingsDirectory of directories) {
    if (signal?.aborted) return null;

    const imagesDirName = existingImagesDirNames.get(steamSettingsDirectory);

    const { entries, icons } = imagesDirName
      ? buildAchievementMetadata(achievements, imagesDirName)
      : defaultMetadata;

    generatedIconsByDirectory.set(steamSettingsDirectory, icons);

    try {
      await writeAchievementsFile(
        containmentRoot,
        steamSettingsDirectory,
        JSON.stringify(entries, null, 2)
      );

      achievementsLogger.log(
        `Generated ${ACHIEVEMENTS_FILE_NAME} for ${objectId} at ${steamSettingsDirectory}`
      );
    } catch (error) {
      achievementsLogger.error(
        `Failed to write ${ACHIEVEMENTS_FILE_NAME} at ${steamSettingsDirectory}`,
        error
      );
    }
  }

  return generatedIconsByDirectory;
};
