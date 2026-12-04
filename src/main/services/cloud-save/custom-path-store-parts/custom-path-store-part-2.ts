import { createHash } from "node:crypto";
import type { CloudSaveCustomPath, CloudSaveRule, GameShop } from "@types";
import { getCurrentCloudSaveCustomPathContext } from "../custom-path";
import { confirmStoredCloudSaveCustomPaths, removeStoredCloudSaveCustomPath } from "../custom-path-binding-state";
import { getStoredEntries, mutateStoredEntries, getCloudSaveCustomPathBindings } from "./custom-path-store-part-1";

export const isCloudSaveCustomPathRegistered = async (
  shop: GameShop,
  objectId: string,
  rawPath: string
) =>
  (await getStoredEntries(shop, objectId)).some(
    (entry) => entry.rawPath === rawPath
  );

export const removeCloudSaveCustomPathBinding = async (
  shop: GameShop,
  objectId: string,
  rawPath: string
) => {
  await mutateStoredEntries(shop, objectId, (entries) =>
    removeStoredCloudSaveCustomPath(entries, rawPath)
  );
};

export const confirmCloudSaveCustomPaths = async (
  shop: GameShop,
  objectId: string,
  remoteRawPaths: string[]
) => {
  const remote = new Set(remoteRawPaths);
  await mutateStoredEntries(shop, objectId, (entries) =>
    confirmStoredCloudSaveCustomPaths(entries, remote)
  );
};

export const customPathToCloudSaveRule = (
  customPath: CloudSaveCustomPath
): CloudSaveRule => ({
  ruleId: `custom-${createHash("sha256")
    .update(customPath.rawPath)
    .digest("hex")}`,
  kind: customPath.kind ?? "dir",
  rawPath: customPath.rawPath,
  source: "custom",
  tags: ["save"],
  when: [{ os: customPath.platform }],
  preferredPath: customPath.path,
});

export const getCloudSaveCustomPathRules = async (
  shop: GameShop,
  objectId: string,
  context = getCurrentCloudSaveCustomPathContext()
) =>
  (await getCloudSaveCustomPathBindings(shop, objectId, context)).ready.map(
    customPathToCloudSaveRule
  );
