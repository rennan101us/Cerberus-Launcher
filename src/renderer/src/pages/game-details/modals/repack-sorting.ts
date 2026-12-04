import type { GameRepack } from "@types";

const VERSION_PATTERN =
  /\b(v\d+(?:\.\d+){1,3}[a-z0-9._-]*|build\s*\d{4,}|update\s*\d+(?:\.\d+)*|rev\.?\s*\d+)\b/i;

export function extractReleaseVersion(title?: string | null): string | null {
  if (!title) return null;
  const match = title.match(VERSION_PATTERN);
  return match ? match[1] : null;
}

export function parseVersionSegments(version: string | null): number[] {
  if (!version) return [];
  const matches = version.match(/\d+/g);
  if (!matches) return [];
  return matches.map((segment) => Number.parseInt(segment, 10));
}

function parseTimestamp(value?: string | Date | null): number {
  if (!value) return 0;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? 0 : ms;
}

function getRepackTimestamp(repack: GameRepack): number {
  const uploadMs = parseTimestamp(repack.uploadDate);
  if (uploadMs > 0) return uploadMs;
  return parseTimestamp(repack.createdAt);
}

export function compareVersionSegmentsDesc(a: number[], b: number[]): number {
  const aHasVersion = a.length > 0;
  const bHasVersion = b.length > 0;
  if (aHasVersion !== bHasVersion) {
    return aHasVersion ? -1 : 1;
  }

  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i += 1) {
    const segA = a[i] ?? 0;
    const segB = b[i] ?? 0;
    if (segA !== segB) {
      return segB - segA;
    }
  }
  return 0;
}

/**
 * Sorts user-added download sources (repacks) by:
 * 1. Highest detected version number (semantic/numeric descending)
 * 2. Latest upload/creation date (descending)
 */
export function sortUserRepacks(repacks: GameRepack[]): GameRepack[] {
  return [...repacks].sort((a, b) => {
    const versionA = parseVersionSegments(extractReleaseVersion(a.title));
    const versionB = parseVersionSegments(extractReleaseVersion(b.title));

    const versionCmp = compareVersionSegmentsDesc(versionA, versionB);
    if (versionCmp !== 0) return versionCmp;

    const dateA = getRepackTimestamp(a);
    const dateB = getRepackTimestamp(b);
    if (dateA !== dateB) return dateB - dateA;

    return 0;
  });
}
