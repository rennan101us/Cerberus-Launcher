import type { DownloadDirectoryPreference, UserPreferences } from "@types";

export const MAX_DOWNLOAD_DIRECTORIES = 5;

export const MAX_OPTIONAL_DOWNLOAD_DIRECTORIES = MAX_DOWNLOAD_DIRECTORIES - 1;

export interface ResolvedDownloadDirectories {
  persistedDefaultPath: string | null;
  defaultPath: string;
  directories: DownloadDirectoryPreference[];
  savedPaths: string[];
  optionalPaths: string[];
  allPaths: string[];
}

export type PreparedDefaultDownloadPathSync =
  | { type: "noop" }
  | {
      type: "set-existing";
      nextPreferences: DownloadDirectoryPreferences;
      nextDefaultPath: string;
    }
  | {
      type: "add-and-set";
      nextPreferences: DownloadDirectoryPreferences;
      nextDefaultPath: string;
    }
  | {
      type: "replace-required";
      nextPath: string;
      nextDefaultPath: string;
      replaceableDirectories: DownloadDirectoryPreference[];
      recommendedReplacementPath: string;
    };

export type DownloadDirectoryPreferences = Pick<
  UserPreferences,
  "downloadsPath" | "downloadDirectories" | "optionalDownloadsPaths"
>;

export interface DownloadDirectoryRecordWithTimestamp
  extends DownloadDirectoryPreference {
  timestamp: number;
  originalIndex: number;
}

export const SYNTHETIC_CREATED_AT_STEP_MS = 1000;

export const sanitizePath = (value: string | null | undefined) => {
  if (!value) return null;

  const trimmedValue = value.trim();
  return trimmedValue.length > 0 ? trimmedValue : null;
};

export const dedupePaths = (paths: Array<string | null | undefined>) => {
  const seen = new Set<string>();

  return paths.reduce<string[]>((result, path) => {
    const sanitizedPath = sanitizePath(path);

    if (!sanitizedPath || seen.has(sanitizedPath)) {
      return result;
    }

    seen.add(sanitizedPath);
    result.push(sanitizedPath);
    return result;
  }, []);
};

export const sanitizeCreatedAt = (value: string | null | undefined) => {
  const timestamp = new Date(value ?? "").getTime();

  if (!Number.isFinite(timestamp)) {
    return new Date(0).toISOString();
  }

  return new Date(timestamp).toISOString();
};

export const sanitizeDirectorySource = (
  value: DownloadDirectoryPreference["source"] | null | undefined
): DownloadDirectoryPreference["source"] => {
  return value === "auto" ? "auto" : "manual";
};

export const createDownloadDirectoryRecord = (
  path: string,
  createdAt: string,
  source: DownloadDirectoryPreference["source"]
): DownloadDirectoryPreference => ({
  path,
  createdAt,
  source,
});

export const normalizeDownloadDirectoryRecords = (
  records: Array<DownloadDirectoryPreference | null | undefined>,
  fixedPath: string,
  preservedPath?: string | null
) => {
  const normalizedRecords = records.reduce<
    DownloadDirectoryRecordWithTimestamp[]
  >((result, record, originalIndex) => {
    const sanitizedPath = sanitizePath(record?.path);

    if (!sanitizedPath || sanitizedPath === fixedPath) {
      return result;
    }

    const createdAt = sanitizeCreatedAt(record?.createdAt);
    const source = sanitizeDirectorySource(record?.source);

    result.push({
      path: sanitizedPath,
      createdAt,
      source,
      timestamp: new Date(createdAt).getTime(),
      originalIndex,
    });

    return result;
  }, []);

  normalizedRecords.sort((firstRecord, secondRecord) => {
    if (firstRecord.timestamp === secondRecord.timestamp) {
      return firstRecord.originalIndex - secondRecord.originalIndex;
    }

    return secondRecord.timestamp - firstRecord.timestamp;
  });

  const seenPaths = new Set<string>();

  const uniqueRecords = normalizedRecords.filter((record) => {
    if (seenPaths.has(record.path)) {
      return false;
    }

    seenPaths.add(record.path);
    return true;
  });

  const normalizedPreservedPath =
    sanitizePath(preservedPath) !== fixedPath
      ? sanitizePath(preservedPath)
      : null;

  const preservedRecordIndex = normalizedPreservedPath
    ? uniqueRecords.findIndex(
        (record) => record.path === normalizedPreservedPath
      )
    : -1;

  const limitedRecords =
    preservedRecordIndex >= MAX_OPTIONAL_DOWNLOAD_DIRECTORIES
      ? [
          ...uniqueRecords.slice(0, MAX_OPTIONAL_DOWNLOAD_DIRECTORIES - 1),
          uniqueRecords[preservedRecordIndex],
        ]
      : uniqueRecords.slice(0, MAX_OPTIONAL_DOWNLOAD_DIRECTORIES);

  return limitedRecords.map<DownloadDirectoryPreference>(
    ({ path, createdAt, source }) =>
      createDownloadDirectoryRecord(path, createdAt, source)
  );
};

export const buildLegacyDownloadDirectoryRecords = (
  preferences: DownloadDirectoryPreferences | null | undefined,
  fallbackDefaultPath: string
) => {
  const persistedDefaultPath = sanitizePath(preferences?.downloadsPath);
  const normalizedPersistedDefaultPath =
    persistedDefaultPath && persistedDefaultPath !== fallbackDefaultPath
      ? persistedDefaultPath
      : null;
  const orderedPaths = dedupePaths(preferences?.optionalDownloadsPaths ?? []);

  if (
    normalizedPersistedDefaultPath &&
    !orderedPaths.includes(normalizedPersistedDefaultPath)
  ) {
    orderedPaths.unshift(normalizedPersistedDefaultPath);
  }

  const syntheticBaseTimestamp = Date.now();

  return orderedPaths
    .filter((path) => path !== fallbackDefaultPath)
    .map<DownloadDirectoryPreference>((path, index) =>
      createDownloadDirectoryRecord(
        path,
        new Date(
          syntheticBaseTimestamp - index * SYNTHETIC_CREATED_AT_STEP_MS
        ).toISOString(),
        "manual"
      )
    );
};

export function resolveDownloadDirectories(
  preferences: DownloadDirectoryPreferences | null | undefined,
  fallbackDefaultPath: string
): ResolvedDownloadDirectories {
  const sanitizedFallbackDefaultPath = sanitizePath(fallbackDefaultPath);

  if (!sanitizedFallbackDefaultPath) {
    throw new Error("A fallback downloads path is required.");
  }

  const rawPersistedDefaultPath = sanitizePath(preferences?.downloadsPath);
  const preservedDefaultPath =
    rawPersistedDefaultPath &&
    rawPersistedDefaultPath !== sanitizedFallbackDefaultPath
      ? rawPersistedDefaultPath
      : null;
  const directories = Array.isArray(preferences?.downloadDirectories)
    ? normalizeDownloadDirectoryRecords(
        preferences?.downloadDirectories,
        sanitizedFallbackDefaultPath,
        preservedDefaultPath
      )
    : normalizeDownloadDirectoryRecords(
        buildLegacyDownloadDirectoryRecords(
          preferences,
          sanitizedFallbackDefaultPath
        ),
        sanitizedFallbackDefaultPath,
        preservedDefaultPath
      );

  const savedPaths = directories.map((directory) => directory.path);
  const persistedDefaultPath =
    rawPersistedDefaultPath &&
    rawPersistedDefaultPath !== sanitizedFallbackDefaultPath &&
    savedPaths.includes(rawPersistedDefaultPath)
      ? rawPersistedDefaultPath
      : null;
  const defaultPath = persistedDefaultPath ?? sanitizedFallbackDefaultPath;
  const allPaths = [...savedPaths, sanitizedFallbackDefaultPath];
  const optionalPaths = [...savedPaths];

  return {
    persistedDefaultPath,
    defaultPath,
    directories,
    savedPaths,
    optionalPaths,
    allPaths,
  };
}
