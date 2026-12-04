import type { CloudSaveState, CloudSaveCustomPath, CloudSaveUnresolvedCustomPath, CloudSaveV2FileComparison, CloudSaveV2LocalFile, CloudSaveV2RemoteFile, GameShop, LocalGameSnapshotFile, LocalGameSnapshotSourceFile, RemoteSnapshotSummary, RestoreManifestFile, SnapshotVariant, UserLocationCoverage } from "@types";
import { cloudSaveFileKey } from "../cloud-save-contract.js";
import { areSnapshotVariantsEqual } from "../snapshot-variant.js";

export interface BuildCloudSaveV2FileDetailsInput {
  state: CloudSaveState;
  localVariants: SnapshotVariant[];
  localFiles: LocalGameSnapshotFile[];
  localSourceFiles: LocalGameSnapshotSourceFile[];
  localTotalSizeBytes: number;
  activeSnapshot: RemoteSnapshotSummary | null;
  remoteVariants: SnapshotVariant[];
  remoteFiles: RestoreManifestFile[];
  coverage?: UserLocationCoverage[];
  unresolvedRemoteEntryIds?: string[];
  conflictEntryIds?: string[];
  customPaths?: CloudSaveCustomPath[];
  unresolvedCustomPaths?: CloudSaveUnresolvedCustomPath[];
  describeUnregisteredCustomPath?: (
    rawPath: string
  ) => CloudSaveUnresolvedCustomPath;
}

export interface LoadCloudSaveV2FileDetailsInput
  extends Omit<
    BuildCloudSaveV2FileDetailsInput,
    "remoteVariants" | "remoteFiles"
  > {
  objectId: string;
  shop: GameShop;
}

export const indexFiles = <
  T extends { variantId: string; rawPath: string; relativePath: string },
>(
  files: T[]
) => {
  const indexed = new Map<string, T>();
  for (const file of files) {
    const key = cloudSaveFileKey(file);
    if (indexed.has(key)) {
      throw new Error("Duplicate composite cloud save file identity");
    }
    indexed.set(key, file);
  }
  return indexed;
};

export const indexVariants = (variants: SnapshotVariant[]) => {
  const result = new Map<string, SnapshotVariant>();
  for (const variant of variants) {
    const current = result.get(variant.variantId);
    if (current && !areSnapshotVariantsEqual(current, variant)) {
      throw new Error("Divergent Cloud Save variant metadata");
    }
    result.set(variant.variantId, variant);
  }
  return result;
};

export const userLabel = (variant: SnapshotVariant) => {
  if (variant.kind === "default") return "Default";
  const display =
    variant.kind === "steam-account"
      ? variant.steamId64
      : variant.concreteFolderId;
  return `${variant.kind === "steam-account" ? "Steam" : "Profile"} ••••${display.slice(-4)}`;
};

export const toLocalFiles = (
  files: LocalGameSnapshotFile[],
  sourceFiles: LocalGameSnapshotSourceFile[],
  variants: Map<string, SnapshotVariant>
): CloudSaveV2LocalFile[] => {
  const sourceByKey = indexFiles(sourceFiles);
  if (sourceFiles.length !== files.length) {
    throw new Error("Local cloud save file sources do not match the snapshot");
  }
  return files.map((file) => {
    const source = sourceByKey.get(cloudSaveFileKey(file));
    const variant = variants.get(file.variantId);
    if (
      !source ||
      !variant ||
      source.hash !== file.hash ||
      source.sizeBytes !== file.sizeBytes
    ) {
      throw new Error("Local cloud save source does not match its snapshot");
    }
    return {
      source: "local",
      variantId: file.variantId,
      rawPath: file.rawPath,
      relativePath: file.relativePath,
      absolutePath: source.absolutePath,
      sizeBytes: file.sizeBytes,
      lastModifiedAt: source.lastModifiedAt,
      userLabel: userLabel(variant),
    };
  });
};

export const toRemoteFiles = (
  files: RestoreManifestFile[],
  variants: Map<string, SnapshotVariant>
): CloudSaveV2RemoteFile[] =>
  files.map((file) => {
    const variant = variants.get(file.variantId);
    if (!variant) throw new Error("Remote Cloud Save variant is missing");
    return {
      source: "remote",
      variantId: file.variantId,
      rawPath: file.rawPath,
      relativePath: file.relativePath,
      sizeBytes: file.sizeBytes,
      lastModifiedAt: file.lastModifiedAt,
      userLabel: userLabel(variant),
    };
  });

export const buildComparisons = (
  localFiles: CloudSaveV2LocalFile[],
  localSnapshotFiles: LocalGameSnapshotFile[],
  remoteFiles: CloudSaveV2RemoteFile[],
  remoteManifestFiles: RestoreManifestFile[]
): CloudSaveV2FileComparison[] => {
  const localByKey = indexFiles(localFiles);
  const localSnapshotByKey = indexFiles(localSnapshotFiles);
  const remoteByKey = indexFiles(remoteFiles);
  const remoteManifestByKey = indexFiles(remoteManifestFiles);
  const ids = new Set([...localByKey.keys(), ...remoteByKey.keys()]);
  return [...ids]
    .sort((left, right) => left.localeCompare(right))
    .map((entryId) => {
      const local = localByKey.get(entryId) ?? null;
      const remote = remoteByKey.get(entryId) ?? null;
      const identity = local ?? remote!;
      let status: CloudSaveV2FileComparison["status"];
      if (!remote) status = "local-only";
      else if (!local) status = "remote-only";
      else {
        status =
          localSnapshotByKey.get(entryId)!.hash ===
          remoteManifestByKey.get(entryId)!.hash
            ? "unchanged"
            : "modified";
      }
      return {
        variantId: identity.variantId,
        rawPath: identity.rawPath,
        relativePath: identity.relativePath,
        status,
        local,
        remote,
      };
    });
};
