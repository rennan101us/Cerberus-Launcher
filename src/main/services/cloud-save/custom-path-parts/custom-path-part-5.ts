import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { CloudSaveCustomPath } from "@types";
import { getCurrentCloudSaveCustomPathContext, normalizeAbsolutePath, currentPlatform } from "./custom-path-part-1";
import { findExistingCustomPathAncestor, getCanonicalAllowedWineRoots, bindCloudSaveCustomPathToLocalPath, encodeCloudSaveCustomPath, decodeCloudSaveCustomPath } from "./custom-path-part-4";
import { pathKey, isSameOrChildPath } from "./custom-path-part-2";
import { portableWindowsPathFromWineAbsolute } from "./custom-path-part-3";

export const assertNoSymlinkAncestor = async (
  customPath: CloudSaveCustomPath,
  context = getCurrentCloudSaveCustomPathContext()
) => {
  const filesystemPlatform = context.platform;
  const existing = await findExistingCustomPathAncestor(
    customPath.path,
    filesystemPlatform
  );

  const canonicalExisting = normalizeAbsolutePath(
    await fs.realpath(existing),
    filesystemPlatform
  );
  if (
    pathKey(canonicalExisting, filesystemPlatform) !==
    pathKey(existing, filesystemPlatform)
  ) {
    const canonicalAllowedRoots = await getCanonicalAllowedWineRoots(
      customPath,
      context
    );
    if (
      !canonicalAllowedRoots.some((root) =>
        isSameOrChildPath(canonicalExisting, root, "linux")
      )
    ) {
      throw new Error("cloud_save_custom_path_symlink_ancestor");
    }
  }
  await fs.access(existing, fsConstants.W_OK);
};

export const validateBoundCloudSaveCustomPathForRestore = async (
  rawPath: string,
  localPath: string,
  context = getCurrentCloudSaveCustomPathContext()
) => {
  const customPath = bindCloudSaveCustomPathToLocalPath(
    rawPath,
    localPath,
    context
  );
  await assertNoSymlinkAncestor(customPath, context);
  return customPath;
};

export const canonicalizeSelectedCloudSaveCustomPath = async (
  selectedPath: string,
  context = getCurrentCloudSaveCustomPathContext(),
  kind: "file" | "dir" = "dir"
) => {
  const stats = await fs.stat(selectedPath);
  if (kind === "dir" ? !stats.isDirectory() : !stats.isFile()) {
    throw new Error(
      kind === "dir"
        ? "cloud_save_custom_path_not_directory"
        : "cloud_save_custom_path_not_file"
    );
  }

  const normalizedSelectedPath = normalizeAbsolutePath(
    path.resolve(selectedPath),
    context.platform
  );
  const sourcePath = portableWindowsPathFromWineAbsolute(
    normalizedSelectedPath,
    context
  )
    ? normalizedSelectedPath
    : await fs.realpath(selectedPath);
  const customPath = encodeCloudSaveCustomPath(sourcePath, context);
  await assertNoSymlinkAncestor(customPath, context);
  return { ...customPath, kind };
};

export const validateCloudSaveCustomPathForRestore = async (
  rawPath: string,
  platform = currentPlatform(),
  context = getCurrentCloudSaveCustomPathContext()
) => {
  if (context.platform !== platform) {
    throw new Error("cloud_save_custom_path_invalid_context");
  }
  let customPath: CloudSaveCustomPath;
  try {
    customPath = decodeCloudSaveCustomPath(rawPath, context);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "cloud_save_custom_path_foreign_platform"
    ) {
      return null;
    }
    throw error;
  }
  await assertNoSymlinkAncestor(customPath, context);
  return customPath;
};
