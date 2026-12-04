import type { GameShop, RemoteSnapshotSummary, RestoreManifestResponse } from "@types";
import { toRecompilationCloudSaveObjectId } from "../../../../shared/recompilations.js";
import { hasOnlyKeys, isNonEmptyString, CLOUD_SAVE_HASH_PATTERN, validateSnapshotVariants, validateSnapshotFiles, validateCustomPathRawPaths } from "./cloud-save-contract-part-1";

export const validateRemoteSnapshotSummary = (
  value: unknown
): RemoteSnapshotSummary => {
  if (!value || typeof value !== "object") {
    throw new Error("Invalid Cloud Save snapshot summary");
  }
  const snapshot = value as Record<string, unknown>;
  if (
    !hasOnlyKeys(snapshot, [
      "id",
      "version",
      "createdAt",
      "updatedAt",
      "fileCount",
      "totalSizeBytes",
      "aggregateHash",
    ]) ||
    !isNonEmptyString(snapshot.id) ||
    typeof snapshot.version !== "number" ||
    !Number.isSafeInteger(snapshot.version) ||
    snapshot.version < 1 ||
    !isNonEmptyString(snapshot.createdAt) ||
    !Number.isFinite(Date.parse(snapshot.createdAt)) ||
    !isNonEmptyString(snapshot.updatedAt) ||
    !Number.isFinite(Date.parse(snapshot.updatedAt)) ||
    typeof snapshot.fileCount !== "number" ||
    !Number.isSafeInteger(snapshot.fileCount) ||
    snapshot.fileCount < 0 ||
    typeof snapshot.totalSizeBytes !== "number" ||
    !Number.isSafeInteger(snapshot.totalSizeBytes) ||
    snapshot.totalSizeBytes < 0 ||
    !isNonEmptyString(snapshot.aggregateHash) ||
    !CLOUD_SAVE_HASH_PATTERN.test(snapshot.aggregateHash)
  ) {
    throw new Error("Invalid Cloud Save snapshot summary");
  }
  return value as RemoteSnapshotSummary;
};

export const validateRestoreManifest = (
  value: unknown
): RestoreManifestResponse => {
  if (!value || typeof value !== "object") {
    throw new Error("Invalid restore manifest response");
  }
  const response = value as Record<string, unknown>;
  if (
    Object.keys(response).some(
      (key) =>
        !["snapshot", "customPathRawPaths", "variants", "files"].includes(key)
    ) ||
    !["snapshot", "variants", "files"].every((key) => key in response)
  ) {
    throw new Error("Invalid restore manifest response");
  }
  const snapshot = response.snapshot as Record<string, unknown> | undefined;
  if (
    !snapshot ||
    !hasOnlyKeys(
      snapshot,
      "recompilationSlug" in snapshot
        ? ["id", "version", "shop", "objectId", "recompilationSlug"]
        : ["id", "version", "shop", "objectId"]
    ) ||
    !isNonEmptyString(snapshot.id) ||
    typeof snapshot.version !== "number" ||
    !Number.isSafeInteger(snapshot.version) ||
    snapshot.version < 1 ||
    (snapshot.shop !== "steam" &&
      snapshot.shop !== "epic" &&
      snapshot.shop !== "launchbox") ||
    !isNonEmptyString(snapshot.objectId) ||
    (snapshot.recompilationSlug != null &&
      (snapshot.shop !== "launchbox" ||
        !isNonEmptyString(snapshot.recompilationSlug)))
  ) {
    throw new Error("Invalid restore manifest snapshot");
  }
  const shop = snapshot.shop as GameShop;
  const objectId = isNonEmptyString(snapshot.recompilationSlug)
    ? toRecompilationCloudSaveObjectId(
        snapshot.objectId,
        snapshot.recompilationSlug
      )
    : snapshot.objectId;
  const variants = validateSnapshotVariants(response.variants, shop);
  const files = validateSnapshotFiles(response.files, variants);
  const customPathRawPaths = validateCustomPathRawPaths(
    response.customPathRawPaths ?? [
      ...new Set(
        files.flatMap((file) =>
          file.rawPath.startsWith("<custom>") ? [file.rawPath] : []
        )
      ),
    ]
  );
  const activeCustomPaths = new Set(customPathRawPaths);
  if (
    files.some(
      (file) =>
        file.rawPath.startsWith("<custom>") &&
        !activeCustomPaths.has(file.rawPath)
    )
  ) {
    throw new Error("Cloud Save custom file references an inactive path");
  }
  return {
    snapshot: {
      id: snapshot.id,
      version: snapshot.version,
      shop,
      objectId,
    },
    customPathRawPaths,
    variants,
    files,
  };
};
