import type { EpicSnapshotDlc } from "../../../../types/epic-integration.types";
import { isRecord } from "../auth-protocol.js";
import { EPIC_ID_MAX_LENGTH, EPIC_GAME_NAME_MAX_LENGTH, EPIC_MAX_DLCS_PER_GAME } from "../constants.js";

export const excludedCategories = new Set([
  "addons",
  "addons/launchable",
  "mods",
  "software",
]);

export const compareEpicStrings = (left: string, right: string): number => {
  const comparison = left.localeCompare(right, "en");
  if (comparison !== 0 || left === right) return comparison;
  // Distinct Unicode representations can compare equally under collation.
  return left < right ? -1 : 1;
};

export const validId = (value: unknown, max = EPIC_ID_MAX_LENGTH): value is string =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= max &&
  !Array.from(value).some(
    (character) =>
      character.charCodeAt(0) < 32 ||
      (character.charCodeAt(0) >= 127 && character.charCodeAt(0) <= 159)
  );

export const isEpicObjectId = (value: unknown): value is string =>
  validId(value) &&
  value.split(":").length === 2 &&
  value.split(":").every((part) => validId(part));

export function classifyEpicItem(
  metadata: unknown
): "include" | "exclude" | "unknown" {
  if (!isRecord(metadata)) return "unknown";
  if (
    metadata.namespace === "ue" ||
    Object.hasOwn(metadata, "mainGameItem") ||
    (Array.isArray(metadata.mainGameItemList) &&
      metadata.mainGameItemList.length > 0)
  )
    return "exclude";
  if (!Array.isArray(metadata.categories) || !metadata.categories.length)
    return "unknown";
  const categories = metadata.categories.map((row) =>
    isRecord(row) ? row.path : undefined
  );
  if (categories.some((value) => typeof value !== "string" || !value))
    return "unknown";
  if (categories.some((value) => excludedCategories.has(value as string)))
    return "exclude";
  // Extra store labels do not invalidate an explicitly classified game.
  return categories.includes("games") ? "include" : "exclude";
}

export type EpicDlcOwner = {
  namespace: string;
  catalogItemId: string;
  artifactIds: string[];
};

export function parseEpicSnapshotDlcs(
  value: unknown,
  game: EpicDlcOwner
): EpicSnapshotDlc[] {
  if (!Array.isArray(value)) return [];
  const dlcs: EpicSnapshotDlc[] = [];
  for (const row of value) {
    if (!isRecord(row)) continue;
    const { artifactId, namespace, catalogItemId } = row;
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (
      !validId(namespace) ||
      namespace.includes(":") ||
      !validId(catalogItemId) ||
      catalogItemId.includes(":") ||
      !validId(artifactId) ||
      !validId(name, EPIC_GAME_NAME_MAX_LENGTH) ||
      game.artifactIds.includes(artifactId) ||
      (namespace === game.namespace && catalogItemId === game.catalogItemId)
    )
      continue;
    dlcs.push({ artifactId, namespace, catalogItemId, name });
  }
  return mergeEpicDlcs([], dlcs);
}

export function normalizeEpicDlcs(
  value: unknown,
  game: EpicDlcOwner
): EpicSnapshotDlc[] {
  if (!Array.isArray(value)) return [];
  return parseEpicSnapshotDlcs(
    value.flatMap((row) => {
      if (!isRecord(row) || !isRecord(row.metadata)) return [];
      const windows = isRecord(row.asset_infos)
        ? row.asset_infos.Windows
        : undefined;
      if (
        !isRecord(windows) ||
        windows.app_name !== row.app_name ||
        classifyEpicItem(row.metadata) !== "exclude"
      )
        return [];
      return [
        {
          artifactId: row.app_name,
          namespace: row.metadata.namespace,
          catalogItemId: row.metadata.id,
          name: row.app_title,
        },
      ];
    }),
    game
  );
}

export const mergeEpicDlcs = (
  current: EpicSnapshotDlc[],
  added: EpicSnapshotDlc[]
): EpicSnapshotDlc[] =>
  [
    ...new Map(
      [...current, ...added].map((dlc) => [dlc.artifactId, dlc])
    ).values(),
  ]
    .sort((a, b) => compareEpicStrings(a.artifactId, b.artifactId))
    .slice(0, EPIC_MAX_DLCS_PER_GAME);

export interface EpicLibraryDiagnostic {
  reason: string;
  platformIndex: number;
  entryIndex?: number;
  artifactId?: string;
  name?: string;
  namespace?: string;
  catalogItemId?: string;
}
