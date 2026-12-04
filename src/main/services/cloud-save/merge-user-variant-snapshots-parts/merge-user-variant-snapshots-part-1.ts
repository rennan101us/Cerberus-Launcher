import type { CloudSaveConflictResolution, CloudSaveSyncAnchor, LocalGameSnapshotContext, SnapshotFile, SnapshotVariant } from "@types";
import { cloudSaveFileKey } from "../cloud-save-contract.js";
import { parseRetroArchGameRawPath, parseRetroArchStateRelativePath, parseRpcs3GamedataRawPath, parseRpcs3SaveRawPath, parseShadps4SaveRawPath } from "../emulator-provider-identity.js";
import { isRetroArchBatteryRelativePath } from "../retroarch-snapshot-migration.js";
import { areSnapshotVariantsEqual } from "../snapshot-variant.js";
import type { SyncDirection } from "../sync-game/policy.js";

export interface MergeUserVariantSnapshotsInput {
  local: LocalGameSnapshotContext;
  remoteVariants: SnapshotVariant[];
  remoteFiles: SnapshotFile[];
  base: CloudSaveSyncAnchor | null;
  direction?: SyncDirection;
  resolutions?: ReadonlyMap<string, CloudSaveConflictResolution>;
  preserveLocalMissingRawPaths?: ReadonlySet<string>;
  preserveLocalMissingEntryIds?: ReadonlySet<string>;
  preserveCloudOnlyEntryIds?: ReadonlySet<string>;
  restorableEmulatorEntryIds?: ReadonlySet<string>;
  treatLocalAsNewRawPaths?: ReadonlySet<string>;
}

export const indexUnique = <T extends SnapshotFile>(files: T[]) => {
  const result = new Map<string, T>();
  for (const file of files) {
    const key = cloudSaveFileKey(file);
    if (result.has(key)) {
      throw new Error("Duplicate composite Cloud Save file identity");
    }
    result.set(key, file);
  }
  return result;
};

export const sameBytes = (
  left: Pick<SnapshotFile, "hash" | "sizeBytes"> | undefined,
  right: Pick<SnapshotFile, "hash" | "sizeBytes"> | undefined
) => {
  if (!left || !right) return false;
  return left.hash === right.hash && left.sizeBytes === right.sizeBytes;
};

export const emulatorSlotKey = (
  file: Pick<SnapshotFile, "variantId" | "rawPath" | "relativePath"> | undefined
) => {
  if (
    !file ||
    (!parseRpcs3SaveRawPath(file.rawPath) &&
      !parseRpcs3GamedataRawPath(file.rawPath) &&
      !parseShadps4SaveRawPath(file.rawPath))
  ) {
    return null;
  }
  const [slot, child] = file.relativePath.split("/");
  return slot && child
    ? JSON.stringify([file.variantId, file.rawPath, slot])
    : null;
};

export const retroArchGroupKey = (
  file: Pick<SnapshotFile, "variantId" | "rawPath" | "relativePath"> | undefined
) => {
  if (!file || !parseRetroArchGameRawPath(file.rawPath)) return null;
  const state = parseRetroArchStateRelativePath(file.relativePath);
  if (state) {
    return JSON.stringify([
      file.variantId,
      file.rawPath,
      "state",
      state.stateId,
    ]);
  }
  if (isRetroArchBatteryRelativePath(file.relativePath)) {
    return JSON.stringify([file.variantId, file.rawPath, "battery"]);
  }
  return null;
};

export const atomicGroupKey = (
  file: Pick<SnapshotFile, "variantId" | "rawPath" | "relativePath"> | undefined
) => emulatorSlotKey(file) ?? retroArchGroupKey(file);

export const mergeVariantMetadata = (
  local: SnapshotVariant[],
  remote: SnapshotVariant[],
  usedVariantIds: Set<string>
) => {
  const variants = new Map<string, SnapshotVariant>();
  for (const variant of [...local, ...remote]) {
    const current = variants.get(variant.variantId);
    if (current && !areSnapshotVariantsEqual(current, variant)) {
      throw new Error("Divergent Cloud Save metadata for the same variant");
    }
    variants.set(variant.variantId, variant);
  }
  return [...usedVariantIds]
    .sort((left, right) => left.localeCompare(right))
    .map((variantId) => {
      const variant = variants.get(variantId);
      if (!variant) throw new Error("Cloud Save file has no variant metadata");
      return variant;
    });
};
