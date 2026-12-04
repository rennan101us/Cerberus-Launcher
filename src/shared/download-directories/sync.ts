import { resolveDownloadDirectories, sanitizePath, createDownloadDirectoryRecord, MAX_OPTIONAL_DOWNLOAD_DIRECTORIES } from "./records.js";
import type { DownloadDirectoryPreferences, PreparedDefaultDownloadPathSync } from "./records.js";
import { getDownloadDirectoryPreferences } from "./mutations.js";

export function prepareDefaultDownloadPathSync(
  preferences: DownloadDirectoryPreferences | null | undefined,
  nextPath: string,
  fallbackDefaultPath: string
): PreparedDefaultDownloadPathSync {
  const resolvedDirectories = resolveDownloadDirectories(
    preferences,
    fallbackDefaultPath
  );
  const sanitizedNextPath = sanitizePath(nextPath);
  const sanitizedFallbackDefaultPath = sanitizePath(fallbackDefaultPath);
  const rawPersistedDefaultPath = sanitizePath(preferences?.downloadsPath);
  const currentDefaultPath =
    rawPersistedDefaultPath ?? sanitizedFallbackDefaultPath ?? "";

  if (!sanitizedNextPath || sanitizedNextPath === currentDefaultPath) {
    return { type: "noop" };
  }

  if (sanitizedNextPath === sanitizedFallbackDefaultPath) {
    return {
      type: "set-existing",
      nextPreferences: getDownloadDirectoryPreferences(
        {
          downloadsPath: null,
          downloadDirectories: resolvedDirectories.directories,
        },
        fallbackDefaultPath
      ),
      nextDefaultPath: sanitizedFallbackDefaultPath ?? "",
    };
  }

  if (resolvedDirectories.savedPaths.includes(sanitizedNextPath)) {
    return {
      type: "set-existing",
      nextPreferences: getDownloadDirectoryPreferences(
        {
          downloadsPath: sanitizedNextPath,
          downloadDirectories: resolvedDirectories.directories,
        },
        fallbackDefaultPath
      ),
      nextDefaultPath: sanitizedNextPath,
    };
  }

  const mostRecentSavedDirectory = resolvedDirectories.directories[0];

  if (mostRecentSavedDirectory?.source === "auto") {
    return {
      type: "add-and-set",
      nextPreferences: getDownloadDirectoryPreferences(
        {
          downloadsPath: sanitizedNextPath,
          downloadDirectories: [
            createDownloadDirectoryRecord(
              sanitizedNextPath,
              new Date().toISOString(),
              "auto"
            ),
            ...resolvedDirectories.directories.filter(
              (directory) =>
                directory.path !== mostRecentSavedDirectory.path &&
                directory.path !== sanitizedNextPath
            ),
          ],
        },
        fallbackDefaultPath
      ),
      nextDefaultPath: sanitizedNextPath,
    };
  }

  if (
    resolvedDirectories.savedPaths.length < MAX_OPTIONAL_DOWNLOAD_DIRECTORIES
  ) {
    return {
      type: "add-and-set",
      nextPreferences: getDownloadDirectoryPreferences(
        {
          downloadsPath: sanitizedNextPath,
          downloadDirectories: [
            createDownloadDirectoryRecord(
              sanitizedNextPath,
              new Date().toISOString(),
              "auto"
            ),
            ...resolvedDirectories.directories,
          ],
        },
        fallbackDefaultPath
      ),
      nextDefaultPath: sanitizedNextPath,
    };
  }

  const currentSavedDefaultPath =
    rawPersistedDefaultPath &&
    resolvedDirectories.savedPaths.includes(rawPersistedDefaultPath)
      ? rawPersistedDefaultPath
      : null;
  const recommendedReplacementPath =
    currentSavedDefaultPath ??
    resolvedDirectories.directories.at(-1)?.path ??
    resolvedDirectories.directories[0]?.path ??
    sanitizedNextPath;

  return {
    type: "replace-required",
    nextPath: sanitizedNextPath,
    nextDefaultPath: sanitizedNextPath,
    replaceableDirectories: resolvedDirectories.directories,
    recommendedReplacementPath,
  };
}
