import type { CloudSaveV2ActiveSnapshotFileSource, CloudSaveV2FileDetails, CloudSaveV2LocalFileSource, GameShop, RemoteSnapshotSummary, RestoreManifestResponse } from "@types";
import { cloudSaveFileKey } from "../cloud-save-contract.js";
import { CLOUD_SAVE_CUSTOM_PATH_PREFIX, getLegacyCloudSaveCustomPathPathHint } from "../custom-path.js";
import { indexVariants, indexFiles, toLocalFiles, toRemoteFiles, userLabel, buildComparisons } from "./cloud-save-v2-file-details-part-1";
import type { BuildCloudSaveV2FileDetailsInput, LoadCloudSaveV2FileDetailsInput } from "./cloud-save-v2-file-details-part-1";

export const buildCloudSaveV2FileDetails = ({
  state,
  localVariants,
  localFiles,
  localSourceFiles,
  localTotalSizeBytes,
  activeSnapshot,
  remoteVariants,
  remoteFiles,
  coverage = [],
  unresolvedRemoteEntryIds = [],
  conflictEntryIds = [],
  customPaths = [],
  unresolvedCustomPaths = [],
  describeUnregisteredCustomPath,
}: BuildCloudSaveV2FileDetailsInput): CloudSaveV2FileDetails => {
  const variantById = indexVariants([...localVariants, ...remoteVariants]);
  indexFiles(localFiles);
  indexFiles(remoteFiles);
  if (
    localFiles.reduce((total, file) => total + file.sizeBytes, 0) !==
    localTotalSizeBytes
  ) {
    throw new Error("Local cloud save snapshot size is inconsistent");
  }
  const localFileDetails = toLocalFiles(
    localFiles,
    localSourceFiles,
    variantById
  );
  const remoteFileDetails = toRemoteFiles(remoteFiles, variantById);
  const idsByVariant = new Map<string, Set<string>>();
  for (const file of [...localFileDetails, ...remoteFileDetails]) {
    const ids = idsByVariant.get(file.variantId) ?? new Set();
    ids.add(cloudSaveFileKey(file));
    idsByVariant.set(file.variantId, ids);
  }
  const variants: CloudSaveV2FileDetails["variants"] = [
    ...idsByVariant.entries(),
  ]
    .map(([variantId, ids]) => {
      const variant = variantById.get(variantId)!;
      const variantCoverage = coverage.filter(
        (item) => item.variantId === variantId
      );
      return {
        variantId,
        userLabel: userLabel(variant),
        fileCount: ids.size,
        conflictCount: conflictEntryIds.filter((entryId) => ids.has(entryId))
          .length,
        active: variantCoverage.some(
          (item) => item.authority === "authoritative"
        ),
        warningCodes: [
          ...new Set(variantCoverage.flatMap((item) => item.warningCodes)),
        ].sort((left, right) => left.localeCompare(right)),
      };
    })
    .sort((left, right) => left.variantId.localeCompare(right.variantId));

  const unresolvedRemoteVariantCount = new Set(
    remoteFiles
      .filter((file) =>
        unresolvedRemoteEntryIds.includes(cloudSaveFileKey(file))
      )
      .map((file) => file.variantId)
  ).size;
  const local: CloudSaveV2LocalFileSource = {
    kind: "local",
    fileCount: localFileDetails.length,
    totalSizeBytes: localTotalSizeBytes,
    files: localFileDetails,
  };

  let remote: CloudSaveV2ActiveSnapshotFileSource | null = null;
  if (activeSnapshot) {
    const totalSizeBytes = remoteFiles.reduce(
      (total, file) => total + file.sizeBytes,
      0
    );
    if (
      remoteFiles.length !== activeSnapshot.fileCount ||
      totalSizeBytes !== activeSnapshot.totalSizeBytes
    ) {
      throw new Error("Active snapshot manifest does not match its summary");
    }
    remote = {
      kind: "active-snapshot",
      snapshotId: activeSnapshot.id,
      version: activeSnapshot.version,
      updatedAt: activeSnapshot.updatedAt,
      fileCount: remoteFileDetails.length,
      totalSizeBytes,
      files: remoteFileDetails,
    };
  } else if (remoteFiles.length > 0) {
    throw new Error("Remote files require an active snapshot summary");
  }

  const readyCustomRawPaths = new Set(
    customPaths.map(({ rawPath }) => rawPath)
  );
  const unresolvedCustomPathByRawPath = new Map(
    unresolvedCustomPaths.map((customPath) => [customPath.rawPath, customPath])
  );
  for (const rawPath of new Set(
    remoteFiles
      .map((file) => file.rawPath)
      .filter((rawPath) => rawPath.startsWith(CLOUD_SAVE_CUSTOM_PATH_PREFIX))
  )) {
    if (
      readyCustomRawPaths.has(rawPath) ||
      unresolvedCustomPathByRawPath.has(rawPath)
    ) {
      continue;
    }
    const pathHint = getLegacyCloudSaveCustomPathPathHint(rawPath);
    unresolvedCustomPathByRawPath.set(
      rawPath,
      describeUnregisteredCustomPath?.(rawPath) ?? {
        rawPath,
        pathHint,
        state: "needs-confirmation",
        reason: pathHint ? "legacy" : "unregistered",
        registered: false,
      }
    );
  }

  return {
    state,
    local,
    activeSnapshot: remote,
    customPaths,
    unresolvedCustomPaths: [...unresolvedCustomPathByRawPath.values()].sort(
      (left, right) => left.rawPath.localeCompare(right.rawPath)
    ),
    comparisons:
      state === "conflict"
        ? buildComparisons(
            localFileDetails,
            localFiles,
            remoteFileDetails,
            remoteFiles
          )
        : [],
    variants,
    unresolvedRemoteVariantCount,
  };
};

export const validateManifestOwnership = (
  manifest: RestoreManifestResponse,
  snapshot: RemoteSnapshotSummary,
  objectId: string,
  shop: GameShop
) => {
  if (
    manifest.snapshot.id !== snapshot.id ||
    manifest.snapshot.version !== snapshot.version ||
    manifest.snapshot.objectId !== objectId ||
    manifest.snapshot.shop !== shop
  ) {
    throw new Error("Active snapshot manifest does not belong to the game");
  }
};

export const loadCloudSaveV2FileDetails = async (
  input: LoadCloudSaveV2FileDetailsInput,
  getActiveManifest: (
    snapshot: RemoteSnapshotSummary
  ) => Promise<RestoreManifestResponse>
): Promise<CloudSaveV2FileDetails> => {
  if (!input.activeSnapshot) {
    return buildCloudSaveV2FileDetails({
      ...input,
      remoteVariants: [],
      remoteFiles: [],
    });
  }
  const manifest = await getActiveManifest(input.activeSnapshot);
  validateManifestOwnership(
    manifest,
    input.activeSnapshot,
    input.objectId,
    input.shop
  );
  return buildCloudSaveV2FileDetails({
    ...input,
    remoteVariants: manifest.variants,
    remoteFiles: manifest.files,
  });
};
