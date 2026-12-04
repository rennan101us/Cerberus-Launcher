import type { Game } from "@types";
import { achievementsLogger } from "../../../logger";
import { resolveGameExecutablePath } from "../../resolve-game-executable-path";
import { STEAM_SETTINGS_DIR_NAME, resolveContainmentRoot } from "../../game-directory.js";
import { buildAchievementMetadata, buildIconsForExistingMetadata } from "../build-achievement-metadata";
import { findSteamSettingsDirectories } from "../find-steam-settings-directories";
import { readExistingEntries, findExistingImagesDirName, hasCompleteImages, fetchEnglishAchievements, writeGeneratedAchievementFiles } from "./generate-achievement-metadata-part-1";
import type { AchievementMetadataExportResult } from "./generate-achievement-metadata-part-1";

export const generateAchievementMetadata = async (
  game: Game,
  signal?: AbortSignal
): Promise<AchievementMetadataExportResult | null> => {
  if (game.shop !== "steam") return null;

  const executablePath = resolveGameExecutablePath(game);

  if (!executablePath) return null;

  const containmentRoot = await resolveContainmentRoot(executablePath);

  if (!containmentRoot) return null;

  const steamSettingsDirectories =
    await findSteamSettingsDirectories(executablePath);

  if (signal?.aborted) return null;

  if (!steamSettingsDirectories.length) {
    achievementsLogger.log(
      `No ${STEAM_SETTINGS_DIR_NAME} directory found for ${game.objectId} from ${executablePath}`
    );
    return null;
  }

  const existingEntriesByDirectory = new Map(
    await Promise.all(
      steamSettingsDirectories.map(
        async (directory) =>
          [directory, await readExistingEntries(directory)] as const
      )
    )
  );

  const directoriesMissingAchievements = steamSettingsDirectories.filter(
    (directory) => !existingEntriesByDirectory.get(directory)
  );

  const existingImagesDirNames = new Map(
    await Promise.all(
      steamSettingsDirectories.map(
        async (directory) =>
          [directory, await findExistingImagesDirName(directory)] as const
      )
    )
  );

  const directoriesMissingImages = (
    await Promise.all(
      steamSettingsDirectories.map(async (directory) =>
        (await hasCompleteImages(
          directory,
          existingEntriesByDirectory.get(directory) ?? null
        ))
          ? null
          : directory
      )
    )
  ).filter((directory) => directory !== null);

  if (
    !directoriesMissingAchievements.length &&
    !directoriesMissingImages.length
  ) {
    achievementsLogger.log(
      `Achievement metadata for ${game.objectId} is already present, nothing to generate`
    );
    return null;
  }

  const achievements = await fetchEnglishAchievements(
    game.objectId,
    game.shop,
    signal
  ).catch((error) => {
    if (!signal?.aborted) {
      achievementsLogger.error(
        `Failed to fetch achievement data for ${game.objectId}`,
        error
      );
    }

    return [];
  });

  if (signal?.aborted) return null;

  const defaultMetadata = buildAchievementMetadata(achievements);

  if (!defaultMetadata.entries.length) {
    achievementsLogger.log(
      `The catalogue returned no achievements for ${game.objectId}, nothing to generate`
    );
    return null;
  }

  const generatedIconsByDirectory = await writeGeneratedAchievementFiles({
    containmentRoot,
    directories: directoriesMissingAchievements,
    existingImagesDirNames,
    achievements,
    defaultMetadata,
    objectId: game.objectId,
    signal,
  });

  if (!generatedIconsByDirectory) return null;

  const targets = directoriesMissingImages
    .map((steamSettingsDirectory) => {
      const existingEntries = existingEntriesByDirectory.get(
        steamSettingsDirectory
      );

      const icons = existingEntries
        ? buildIconsForExistingMetadata(achievements, existingEntries)
        : (generatedIconsByDirectory.get(steamSettingsDirectory) ??
          defaultMetadata.icons);

      return {
        steamSettingsDirectory,
        icons: icons.filter(({ url }) => url?.startsWith("http")),
      };
    })
    .filter(({ icons }) => icons.length);

  return { containmentRoot, targets };
};
